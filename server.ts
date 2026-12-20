import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { connectDatabase, disconnectDatabase, getDatabaseStatus } from './server/db.ts';
import {
  BlockModel,
  ChatRoomModel,
  FriendMessageModel,
  FriendRequestModel,
  MessageModel,
  ReportModel,
  SessionModel,
} from './server/models.ts';
import {
  MESSAGE_TTL_SECONDS,
  SessionSpamGuard,
  USERNAME_MAX_LEN,
  generateUsernameCandidates,
  findBestMatch,
  getFriendPairKey,
  getFriendRoomId,
  validateChatAttachment,
  validateChatMessage,
  validateProfileInput,
  validateReportInput,
  type QueuedSeeker,
} from './src/shared/chatLogic.ts';

interface ActiveRoomState {
  roomId: string;
  userA: {
    sessionId: string;
    friendId: string;
    socketId: string;
    username: string;
    age: number | null;
    gender: SocketSessionInfo['gender'];
    interests: string[];
  };
  userB: {
    sessionId: string;
    friendId: string;
    socketId: string;
    username: string;
    age: number | null;
    gender: SocketSessionInfo['gender'];
    interests: string[];
  };
  sharedInterests: string[];
  incognito: boolean;
  incognitoChangedBy: string | null;
  retentionEpoch: number;
  viewedMessageIds: Set<string>;
  viewOnceSenderIds: Map<string, string>;
  reconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
  messages: Array<{
    messageId: string;
    roomId: string;
    senderSessionId: string;
    senderName: string;
    content: string;
    type: 'text' | 'image' | 'audio';
    viewOnce: boolean;
    mediaExpired: boolean;
    createdAt: string;
  }>;
  cachedMessageCharacters: number;
  createdAt: number;
}

interface SocketSessionInfo {
  sessionId: string;
  friendId: string;
  username: string;
  age: number | null;
  gender: 'unspecified' | 'male' | 'female' | 'non-binary';
  interests: string[];
}

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const RECONNECT_GRACE_MS = 60_000;
const MAX_RESUMED_MESSAGES = 100;
const MAX_RESUMED_MESSAGE_CHARACTERS = 2_000_000;
const FRIEND_ID_PATTERN = /^[a-zA-Z0-9-]{12,64}$/;

async function migrateLegacyFriendMessages(roomId?: string) {
  const filter = roomId ? { roomId } : { roomId: /^friend::/ };
  const cursor = MessageModel.find(filter).lean().cursor();
  const batch: Array<{
    messageId: string;
    roomId: string;
    senderSessionId: string;
    senderName: string;
    content: string;
    type: 'text' | 'image' | 'audio';
    viewOnce: boolean;
    createdAt: Date;
  }> = [];
  let migratedCount = 0;

  const flushBatch = async () => {
    if (batch.length === 0) return;
    await FriendMessageModel.bulkWrite(
      batch.map((doc) => ({
        updateOne: {
          filter: { messageId: doc.messageId },
          update: {
            $setOnInsert: {
              messageId: doc.messageId,
              roomId: doc.roomId,
              senderSessionId: doc.senderSessionId,
              senderName: doc.senderName,
              content: doc.content,
              type: doc.type,
              viewOnce: doc.viewOnce,
              createdAt: doc.createdAt,
            },
          },
          upsert: true,
        },
      }))
    );
    await MessageModel.deleteMany({ messageId: { $in: batch.map((doc) => doc.messageId) } });
    migratedCount += batch.length;
    batch.length = 0;
  };

  for await (const doc of cursor) {
    batch.push(doc);
    if (batch.length >= 250) await flushBatch();
  }
  await flushBatch();

  if (migratedCount > 0) {
    console.info(`[database] migrated ${migratedCount} legacy friend messages`);
  }
}

interface FriendsState {
  friends: Array<{
    friendId: string;
    username: string;
    online: boolean;
    lastSeenAt: string | null;
  }>;
  incomingRequests: Array<{ requestId: string; friendId: string; username: string }>;
  outgoingRequests: Array<{ requestId: string; friendId: string; username: string }>;
}

interface PartnerFriendship {
  status: 'none' | 'incoming' | 'outgoing' | 'accepted';
  requestId: string | null;
}

async function bootstrap() {
  await connectDatabase();
  await migrateLegacyFriendMessages();

  const app = express();
  const httpServer = http.createServer(app);

  // Trust proxy for accurate rate limiting behind Cloud Run / reverse proxies
  app.set('trust proxy', 1);

  // Security headers compatible with iframe preview
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(express.json({ limit: '16kb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 90,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' },
  });

  const reportLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    limit: 12,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Report rate limit reached. Please wait a few minutes.' },
  });

  app.use('/api', apiLimiter);

  // Runtime state for fast real-time matching & Socket.IO presence
  const socketSessions = new Map<string, SocketSessionInfo>(); // socketId -> profile
  const socketClientSessionIds = new Map<string, string>(); // socketId -> client sessionId
  const sessionToSocket = new Map<string, string>(); // sessionId -> socketId
  const usernameClaims = new Map<string, string>(); // normalized username -> socketId
  const socketFriendIds = new Map<string, string>();
  const friendIdToSockets = new Map<string, Set<string>>();
  const friendUsernames = new Map<string, string>();
  const waitingQueue: QueuedSeeker[] = [];
  const activeRooms = new Map<string, ActiveRoomState>(); // roomId -> ActiveRoomState
  const socketToRoom = new Map<string, string>(); // socketId -> roomId
  const friendIncognitoRooms = new Map<string, string>(); // roomId -> friendId that enabled it
  const friendIncognitoImages = new Map<
    string,
    Map<string, { senderFriendId: string; viewed: boolean }>
  >();
  const inMemoryBlocks = new Set<string>(); // `${blocker}::${blocked}`
  const spamGuard = new SessionSpamGuard();

  function bindFriendSocket(socketId: string, friendId: string): void {
    const previousFriendId = socketFriendIds.get(socketId);
    if (previousFriendId && previousFriendId !== friendId) {
      const prevSet = friendIdToSockets.get(previousFriendId);
      prevSet?.delete(socketId);
      if (prevSet && prevSet.size === 0) {
        friendIdToSockets.delete(previousFriendId);
      }
    }
    socketFriendIds.set(socketId, friendId);
    let sockets = friendIdToSockets.get(friendId);
    if (!sockets) {
      sockets = new Set<string>();
      friendIdToSockets.set(friendId, sockets);
    }
    sockets.add(socketId);
  }

  function resolveUniqueFriendId(
    socketId: string,
    requestedFriendId: string,
    clientSessionId?: string
  ): string {
    const existingBound = socketFriendIds.get(socketId);
    const activeSet = friendIdToSockets.get(requestedFriendId);
    if (!activeSet || activeSet.size === 0) {
      return requestedFriendId;
    }

    const collidesWithAnotherClient = [...activeSet].some((otherSocketId) => {
      if (otherSocketId === socketId || !io.sockets.sockets.has(otherSocketId)) {
        return false;
      }
      const otherSessionId =
        socketSessions.get(otherSocketId)?.sessionId ||
        socketClientSessionIds.get(otherSocketId);
      if (clientSessionId && otherSessionId && otherSessionId === clientSessionId) {
        return false;
      }
      return true;
    });

    if (!collidesWithAnotherClient) {
      return requestedFriendId;
    }

    if (existingBound && existingBound !== requestedFriendId) {
      return existingBound;
    }

    return crypto.randomUUID();
  }

  function isFriendOnline(friendId: string): boolean {
    const sockets = friendIdToSockets.get(friendId);
    if (!sockets || sockets.size === 0) return false;
    for (const socketId of sockets) {
      if (io.sockets.sockets.has(socketId)) return true;
    }
    return false;
  }

  function unbindFriendSocket(socketId: string): string | undefined {
    const friendId = socketFriendIds.get(socketId);
    if (friendId) {
      const sockets = friendIdToSockets.get(friendId);
      sockets?.delete(socketId);
      if (sockets && sockets.size === 0) {
        friendIdToSockets.delete(friendId);
      }
    }
    socketFriendIds.delete(socketId);
    socketClientSessionIds.delete(socketId);
    return friendId;
  }

  function emitToFriend(
    friendId: string,
    event: string,
    payload: unknown,
    extraSocketIds: string[] = []
  ): void {
    const targets = new Set<string>(friendIdToSockets.get(friendId) ?? []);
    for (const socketId of extraSocketIds) {
      if (socketId) targets.add(socketId);
    }
    for (const socketId of targets) {
      io.to(socketId).emit(event, payload);
    }
  }

  function emitFriendsState(
    friendId: string,
    state: FriendsState,
    extraSocketIds: string[] = []
  ): void {
    emitToFriend(friendId, 'friends:state', state, extraSocketIds);
  }

  async function notifyFriendsPresence(friendId: string): Promise<void> {
    const accepted = await FriendRequestModel.find({
      status: 'accepted',
      $or: [{ requesterFriendId: friendId }, { recipientFriendId: friendId }],
    }).lean();
    await Promise.all(
      accepted.map(async (reqDoc) => {
        const peerId =
          reqDoc.requesterFriendId === friendId
            ? reqDoc.recipientFriendId
            : reqDoc.requesterFriendId;
        if (!isFriendOnline(peerId)) return;
        emitFriendsState(peerId, await getFriendsState(peerId));
      })
    );
  }

  function validateOutboundPayload(
    rec: Record<string, unknown>
  ):
    | { ok: true; type: 'text' | 'image' | 'audio'; content: string }
    | { ok: false; error: string; emitChatError?: boolean } {
    if (
      rec.type !== undefined &&
      rec.type !== 'text' &&
      rec.type !== 'image' &&
      rec.type !== 'audio'
    ) {
      return { ok: false, error: 'Unsupported message type.' };
    }
    const type: 'text' | 'image' | 'audio' =
      rec.type === 'image' || rec.type === 'audio' ? rec.type : 'text';
    if (type === 'text') {
      const validatedMsg = validateChatMessage(rec.content);
      if (!validatedMsg.ok) {
        return { ok: false, error: validatedMsg.error, emitChatError: true };
      }
      return { ok: true, type, content: validatedMsg.content };
    }
    const validatedAttachment = validateChatAttachment(type, rec.content);
    if (!validatedAttachment.ok || (type === 'image' && rec.viewOnce !== true)) {
      return {
        ok: false,
        error: validatedAttachment.ok
          ? 'Images must be sent as view-once attachments.'
          : validatedAttachment.error,
      };
    }
    return { ok: true, type, content: validatedAttachment.content };
  }

  function normalizeUsername(username: string): string {
    return username.trim().toLowerCase();
  }

  function releaseUsernameClaim(socketId: string, username: string): void {
    const key = normalizeUsername(username);
    if (usernameClaims.get(key) === socketId) {
      usernameClaims.delete(key);
    }
  }

  async function isUsernameUnavailable(
    username: string,
    sessionId?: string,
    socketId?: string
  ): Promise<boolean> {
    const key = normalizeUsername(username);
    const claimOwner = usernameClaims.get(key);
    if (claimOwner && claimOwner !== socketId) {
      const ownerSessionId = socketSessions.get(claimOwner)?.sessionId;
      if (!sessionId || ownerSessionId !== sessionId) return true;
    }

    for (const [otherSocketId, otherSession] of socketSessions) {
      if (
        otherSocketId !== socketId &&
        otherSession.sessionId !== sessionId &&
        normalizeUsername(otherSession.username) === key
      ) {
        return true;
      }
    }

    const escapedName = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await SessionModel.findOne(
      {
        username: { $regex: `^${escapedName}$`, $options: 'i' },
        lastActiveAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        ...(sessionId ? { sessionId: { $ne: sessionId } } : {}),
      },
      { sessionId: 1 }
    )
      .lean();
    return Boolean(existing);
  }

  async function suggestAvailableUsernames(
    username: string,
    sessionId: string,
    socketId: string
  ): Promise<string[]> {
    const candidates = generateUsernameCandidates(username, 40);
    if (candidates.length === 0) return [];

    const existingSessions = await SessionModel.find(
      {
        username: { $in: candidates },
        lastActiveAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        ...(sessionId ? { sessionId: { $ne: sessionId } } : {}),
      },
      { username: 1 }
    )
      .collation({ locale: 'en', strength: 2 })
      .lean();
    const unavailableNames = new Set(
      existingSessions.map((session) => normalizeUsername(session.username))
    );

    for (const [otherSocketId, otherSession] of socketSessions) {
      if (otherSocketId !== socketId && otherSession.sessionId !== sessionId) {
        unavailableNames.add(normalizeUsername(otherSession.username));
      }
    }
    for (const [claimedName, ownerSocketId] of usernameClaims) {
      const ownerSessionId =
        socketSessions.get(ownerSocketId)?.sessionId ||
        socketClientSessionIds.get(ownerSocketId);
      if (
        ownerSocketId !== socketId &&
        (!sessionId || ownerSessionId !== sessionId)
      ) {
        unavailableNames.add(claimedName);
      }
    }

    return candidates
      .filter((candidate) => !unavailableNames.has(normalizeUsername(candidate)))
      .slice(0, 5);
  }

  async function getFriendsState(friendId: string): Promise<FriendsState> {
    const requests = await FriendRequestModel.find({
      $or: [{ requesterFriendId: friendId }, { recipientFriendId: friendId }],
    })
      .sort({ updatedAt: -1 })
      .lean();
    const acceptedRequests = requests.filter((request) => request.status === 'accepted');
    const peerFriendIds = acceptedRequests.map((request) =>
      request.requesterFriendId === friendId
        ? request.recipientFriendId
        : request.requesterFriendId
    );
    const activeSessions =
      peerFriendIds.length > 0
        ? await SessionModel.find(
            { friendId: { $in: peerFriendIds } },
            { friendId: 1, lastActiveAt: 1 }
          )
            .sort({ lastActiveAt: -1 })
            .lean()
        : [];
    const lastSeenByFriendId = new Map<string, string>();
    for (const session of activeSessions) {
      if (session.friendId && !lastSeenByFriendId.has(session.friendId)) {
        lastSeenByFriendId.set(session.friendId, session.lastActiveAt.toISOString());
      }
    }

    return {
      friends: acceptedRequests.map((request) => {
        const peerFriendId =
          request.requesterFriendId === friendId
            ? request.recipientFriendId
            : request.requesterFriendId;
        const storedName =
          request.requesterFriendId === friendId
            ? request.recipientName
            : request.requesterName;
        return {
          friendId: peerFriendId,
          username: friendUsernames.get(peerFriendId) || storedName,
          online: isFriendOnline(peerFriendId),
          lastSeenAt: lastSeenByFriendId.get(peerFriendId) || null,
        };
      }),
      incomingRequests: requests
        .filter(
          (request) =>
            request.status === 'pending' && request.recipientFriendId === friendId
        )
        .map((request) => ({
          requestId: request.requestId,
          friendId: request.requesterFriendId,
          username: request.requesterName,
        })),
      outgoingRequests: requests
        .filter(
          (request) =>
            request.status === 'pending' && request.requesterFriendId === friendId
        )
        .map((request) => ({
          requestId: request.requestId,
          friendId: request.recipientFriendId,
          username: request.recipientName,
        })),
    };
  }

  async function getPartnerFriendship(
    viewerFriendId: string,
    partnerFriendId: string
  ): Promise<PartnerFriendship> {
    const pairKey = [viewerFriendId, partnerFriendId].sort().join('::');
    const request = await FriendRequestModel.findOne({ pairKey }).lean();
    if (!request || request.status === 'declined') {
      return { status: 'none', requestId: null };
    }
    if (request.status === 'accepted') {
      return { status: 'accepted', requestId: null };
    }
    return {
      status: request.requesterFriendId === viewerFriendId ? 'outgoing' : 'incoming',
      requestId: request.requesterFriendId === viewerFriendId ? null : request.requestId,
    };
  }

  async function notifyActiveFriendship(
    firstFriendId: string,
    secondFriendId: string
  ): Promise<void> {
    const room = [...activeRooms.values()].find(
      (candidate) =>
        (candidate.userA.friendId === firstFriendId &&
          candidate.userB.friendId === secondFriendId) ||
        (candidate.userA.friendId === secondFriendId &&
          candidate.userB.friendId === firstFriendId)
    );
    if (!room) return;

    const [userAStatus, userBStatus] = await Promise.all([
      getPartnerFriendship(room.userA.friendId, room.userB.friendId),
      getPartnerFriendship(room.userB.friendId, room.userA.friendId),
    ]);
    io.to(room.userA.socketId).emit('friend:relationship', {
      roomId: room.roomId,
      ...userAStatus,
    });
    io.to(room.userB.socketId).emit('friend:relationship', {
      roomId: room.roomId,
      ...userBStatus,
    });
  }

  // Hydrate existing blocks from MongoDB on startup
  const existingBlocks = await BlockModel.find({}, { blockerSessionId: 1, blockedSessionId: 1 }).lean();
  for (const b of existingBlocks) {
    inMemoryBlocks.add(`${b.blockerSessionId}::${b.blockedSessionId}`);
  }

  const acceptedFriendPairs = new Set<string>();
  const existingFriendships = await FriendRequestModel.find(
    { status: 'accepted' },
    { pairKey: 1 }
  ).lean();
  for (const friendship of existingFriendships) {
    acceptedFriendPairs.add(friendship.pairKey);
  }

  function isBlockedPair(sessionA: string, sessionB: string): boolean {
    return (
      inMemoryBlocks.has(`${sessionA}::${sessionB}`) ||
      inMemoryBlocks.has(`${sessionB}::${sessionA}`)
    );
  }

  function isFriendPair(friendA: string, friendB: string): boolean {
    return acceptedFriendPairs.has(getFriendPairKey(friendA, friendB));
  }

  async function addBlock(blockerSessionId: string, blockedSessionId: string): Promise<void> {
    if (!blockerSessionId || !blockedSessionId || blockerSessionId === blockedSessionId) {
      return;
    }
    inMemoryBlocks.add(`${blockerSessionId}::${blockedSessionId}`);
    await BlockModel.updateOne(
      { blockerSessionId, blockedSessionId },
      { $setOnInsert: { blockerSessionId, blockedSessionId } },
      { upsert: true }
    );
  }

  async function getBlockedUsers(blockerSessionId: string) {
    const blocks = await BlockModel.find(
      { blockerSessionId },
      { blockedSessionId: 1 }
    ).lean();
    const sessions = await SessionModel.find(
      { sessionId: { $in: blocks.map((block) => block.blockedSessionId) } },
      { sessionId: 1, username: 1 }
    ).lean();
    const usernames = new Map(sessions.map((session) => [session.sessionId, session.username]));
    return blocks.map((block) => ({
      sessionId: block.blockedSessionId,
      username: usernames.get(block.blockedSessionId) || 'Former stranger',
    }));
  }

  const frontendOrigins = (process.env.FRONTEND_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: frontendOrigins.length > 0 ? frontendOrigins : true,
      methods: ['GET', 'POST'],
    },
    maxHttpBufferSize: 2.5 * 1024 * 1024,
  });

  function broadcastLiveStats() {
    io.emit('stats:online', {
      onlineCount: io.sockets.sockets.size,
      searchingCount: waitingQueue.length,
      activeRoomsCount: activeRooms.size,
    });
  }

  function removeFromQueue(socketId: string, sessionId?: string) {
    for (let i = waitingQueue.length - 1; i >= 0; i--) {
      const entry = waitingQueue[i];
      if (entry.socketId === socketId || (sessionId && entry.sessionId === sessionId)) {
        waitingQueue.splice(i, 1);
      }
    }
  }

  async function endRoomById(
    roomId: string,
    reason: 'ended' | 'next' | 'disconnect' | 'reported',
    selfSessionId: string
  ): Promise<void> {
    const room = activeRooms.get(roomId);
    if (!room) return;
    activeRooms.delete(roomId);
    for (const timer of room.reconnectTimers.values()) {
      clearTimeout(timer);
    }
    room.reconnectTimers.clear();
    socketToRoom.delete(room.userA.socketId);
    socketToRoom.delete(room.userB.socketId);
    if (room.incognito) {
      room.messages = [];
      room.cachedMessageCharacters = 0;
      room.viewOnceSenderIds.clear();
      room.viewedMessageIds.clear();
      io.to(roomId).emit('chat:incognito', {
        roomId,
        enabled: false,
        clearMessages: true,
      });
    }

    const self = room.userA.sessionId === selfSessionId ? room.userA : room.userB;
    const partner = room.userA.sessionId === selfSessionId ? room.userB : room.userA;
    const partnerSocket = io.sockets.sockets.get(partner.socketId);
    if (partnerSocket) {
      partnerSocket.leave(roomId);
      partnerSocket.emit('chat:partner_left', { roomId, reason });
    }

    const selfSocket = io.sockets.sockets.get(self.socketId);
    if (selfSocket) selfSocket.leave(roomId);

    await Promise.all([
      ChatRoomModel.updateOne(
        { roomId },
        { $set: { status: 'ended', endedReason: reason, endedAt: new Date() } }
      ),
      SessionModel.updateMany(
        { sessionId: { $in: [self.sessionId, partner.sessionId] } },
        { $set: { status: 'idle', lastActiveAt: new Date() } }
      ),
    ]);
  }

  async function endRoomForSocket(
    socketId: string,
    reason: 'ended' | 'next' | 'disconnect' | 'reported'
  ): Promise<void> {
    const roomId = socketToRoom.get(socketId);
    const room = roomId ? activeRooms.get(roomId) : null;
    if (!roomId || !room) return;
    const selfSessionId =
      room.userA.socketId === socketId ? room.userA.sessionId : room.userB.sessionId;
    await endRoomById(roomId, reason, selfSessionId);
  }

  async function attemptMatch(seekerSocket: Socket, seeker: QueuedSeeker): Promise<boolean> {
    // Filter out disconnected sockets from queue before matching
    for (let i = waitingQueue.length - 1; i >= 0; i--) {
      if (!io.sockets.sockets.has(waitingQueue[i].socketId)) {
        waitingQueue.splice(i, 1);
      }
    }

    const match = findBestMatch(seeker, waitingQueue, isBlockedPair, Date.now(), isFriendPair);
    if (!match) {
      return false;
    }

    const partner = match.candidate;
    const partnerSocket = io.sockets.sockets.get(partner.socketId);
    if (!partnerSocket) {
      removeFromQueue(partner.socketId, partner.sessionId);
      return false;
    }

    // Remove matched partner & seeker from queue
    removeFromQueue(partner.socketId, partner.sessionId);
    removeFromQueue(seeker.socketId, seeker.sessionId);

    const roomId = crypto.randomUUID();
    const matchedAt = Date.now();

    const roomState: ActiveRoomState = {
      roomId,
      userA: {
        sessionId: seeker.sessionId,
        friendId: seeker.friendId || seeker.sessionId,
        socketId: seeker.socketId,
        username: seeker.username,
        age: seeker.age ?? null,
        gender: seeker.gender,
        interests: seeker.interests,
      },
      userB: {
        sessionId: partner.sessionId,
        friendId: partner.friendId || partner.sessionId,
        socketId: partner.socketId,
        username: partner.username,
        age: partner.age ?? null,
        gender: partner.gender,
        interests: partner.interests,
      },
      sharedInterests: match.sharedInterests,
      incognito: false,
      incognitoChangedBy: null,
      retentionEpoch: 0,
      viewedMessageIds: new Set(),
      viewOnceSenderIds: new Map(),
      reconnectTimers: new Map(),
      messages: [],
      cachedMessageCharacters: 0,
      createdAt: matchedAt,
    };

    activeRooms.set(roomId, roomState);
    socketToRoom.set(seeker.socketId, roomId);
    socketToRoom.set(partner.socketId, roomId);

    seekerSocket.join(roomId);
    partnerSocket.join(roomId);

    await Promise.all([
      ChatRoomModel.create({
        roomId,
        participants: [
          {
            sessionId: seeker.sessionId,
            username: seeker.username,
            age: seeker.age ?? null,
            gender: seeker.gender,
            interests: seeker.interests,
          },
          {
            sessionId: partner.sessionId,
            username: partner.username,
            age: partner.age ?? null,
            gender: partner.gender,
            interests: partner.interests,
          },
        ],
        sharedInterests: match.sharedInterests,
        status: 'active',
      }),
      SessionModel.updateMany(
        { sessionId: { $in: [seeker.sessionId, partner.sessionId] } },
        { $set: { status: 'chatting', lastActiveAt: new Date() } }
      ),
    ]);

    seekerSocket.emit('chat:matched', {
      roomId,
      partner: {
        sessionId: partner.sessionId,
        username: partner.username,
        age: partner.age ?? null,
        gender: partner.gender,
        interests: partner.interests,
        online: true,
      },
      sharedInterests: match.sharedInterests,
      matchedAt,
    });

    partnerSocket.emit('chat:matched', {
      roomId,
      partner: {
        sessionId: seeker.sessionId,
        username: seeker.username,
        age: seeker.age ?? null,
        gender: seeker.gender,
        interests: seeker.interests,
        online: true,
      },
      sharedInterests: match.sharedInterests,
      matchedAt,
    });

    void notifyActiveFriendship(
      seeker.friendId || seeker.sessionId,
      partner.friendId || partner.sessionId
    ).catch((err) => console.error('[socket] friend relationship status error:', err));

    broadcastLiveStats();
    return true;
  }

  io.on('connection', (socket) => {
    broadcastLiveStats();

    socket.on(
      'username:suggestions',
      async (payload: unknown, ack?: (res: unknown) => void) => {
        const rec =
          payload && typeof payload === 'object'
            ? (payload as Record<string, unknown>)
            : {};
        const username = typeof rec.username === 'string' ? rec.username.trim() : '';
        if (
          username.length < 2 ||
          username.length > USERNAME_MAX_LEN ||
          !/^[a-zA-Z0-9 _-]+$/.test(username)
        ) {
          ack?.({ ok: true, suggestions: [] });
          return;
        }

        try {
          const sessionId =
            socketSessions.get(socket.id)?.sessionId ||
            (typeof rec.sessionId === 'string' &&
            /^[a-zA-Z0-9-]{12,64}$/.test(rec.sessionId)
              ? rec.sessionId
              : '');
          const suggestions = await suggestAvailableUsernames(
            username,
            sessionId,
            socket.id
          );
          ack?.({ ok: true, suggestions });
        } catch (err) {
          console.error('[socket] username:suggestions error:', err);
          ack?.({ ok: false, error: 'Could not check username suggestions.' });
        }
      }
    );

    socket.on('session:register', async (payload: unknown, ack?: (res: unknown) => void) => {
      let previousSession: SocketSessionInfo | undefined;
      let claimedUsername = '';
      try {
        previousSession = socketSessions.get(socket.id);
        const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
        const validated = validateProfileInput(rec);
        if (!validated.ok) {
          ack?.({ ok: false, error: validated.error });
          return;
        }

        const requestedSessionId =
          typeof rec.sessionId === 'string' && /^[a-zA-Z0-9-]{12,64}$/.test(rec.sessionId)
            ? rec.sessionId
            : crypto.randomUUID();
        const requestedFriendId =
          typeof rec.friendId === 'string' && FRIEND_ID_PATTERN.test(rec.friendId)
            ? rec.friendId
            : crypto.randomUUID();
        const friendId = resolveUniqueFriendId(
          socket.id,
          requestedFriendId,
          requestedSessionId
        );
        const username = validated.data.username;
        const usernameKey = normalizeUsername(username);
        const claimOwner = usernameClaims.get(usernameKey);
        const claimOwnerSessionId = claimOwner
          ? socketSessions.get(claimOwner)?.sessionId
          : undefined;
        if (
          claimOwner &&
          claimOwner !== socket.id &&
          claimOwnerSessionId !== requestedSessionId
        ) {
          ack?.({
            ok: false,
            error: 'That name is not available. Please try a different name.',
            suggestions: await suggestAvailableUsernames(
              username,
              requestedSessionId,
              socket.id
            ),
          });
          return;
        }
        usernameClaims.set(usernameKey, socket.id);
        claimedUsername = usernameKey;
        if (
          await isUsernameUnavailable(
            username,
            requestedSessionId,
            socket.id
          )
        ) {
          if (previousSession && normalizeUsername(previousSession.username) === usernameKey) {
            claimedUsername = '';
          } else {
            releaseUsernameClaim(socket.id, username);
            claimedUsername = '';
          }
          ack?.({
            ok: false,
            error: 'That name is not available. Please try a different name.',
            suggestions: await suggestAvailableUsernames(
              username,
              requestedSessionId,
              socket.id
            ),
          });
          return;
        }

        const sessionInfo: SocketSessionInfo = {
          sessionId: requestedSessionId,
          friendId,
          ...validated.data,
        };

        socketSessions.set(socket.id, sessionInfo);
        sessionToSocket.set(sessionInfo.sessionId, socket.id);
        bindFriendSocket(socket.id, friendId);
        friendUsernames.set(friendId, sessionInfo.username);

        await SessionModel.updateOne(
          { sessionId: sessionInfo.sessionId },
          {
            $set: {
              friendId: sessionInfo.friendId,
              username: sessionInfo.username,
              age: sessionInfo.age,
              gender: sessionInfo.gender,
              interests: sessionInfo.interests,
              online: true,
              lastActiveAt: new Date(),
              status: 'idle',
            },
            $setOnInsert: {
              sessionId: sessionInfo.sessionId,
            },
          },
          { upsert: true }
        );
        if (
          previousSession &&
          normalizeUsername(previousSession.username) !== usernameKey
        ) {
          releaseUsernameClaim(socket.id, previousSession.username);
        }

        const blockedDocs = await BlockModel.find(
          { blockerSessionId: sessionInfo.sessionId },
          { blockedSessionId: 1 }
        ).lean();

        ack?.({
          ok: true,
          session: sessionInfo,
          blockedCount: blockedDocs.length,
        });
      } catch (err) {
        if (
          claimedUsername &&
          (!previousSession ||
            normalizeUsername(previousSession.username) !== claimedUsername)
        ) {
          releaseUsernameClaim(socket.id, claimedUsername);
        }
        if (previousSession) {
          socketSessions.set(socket.id, previousSession);
        } else {
          socketSessions.delete(socket.id);
        }
        console.error('[socket] session:register error:', err);
        ack?.({ ok: false, error: 'Failed to register anonymous session.' });
      }
    });

    socket.on(
      'session:update_profile',
      async (payload: unknown, ack?: (res: unknown) => void) => {
        let currentSession: SocketSessionInfo | undefined;
        let claimedUsername = '';
        try {
          const current = socketSessions.get(socket.id);
          currentSession = current;
          if (!current) {
            ack?.({ ok: false, error: 'Active session required.' });
            return;
          }

          const validated = validateProfileInput(payload);
          if (!validated.ok) {
            ack?.({ ok: false, error: validated.error });
            return;
          }

          const updatedProfile = validated.data;
          const usernameKey = normalizeUsername(updatedProfile.username);
          const currentUsernameKey = normalizeUsername(current.username);
          if (usernameKey !== currentUsernameKey) {
            const claimOwner = usernameClaims.get(usernameKey);
            const claimOwnerSessionId = claimOwner
              ? socketSessions.get(claimOwner)?.sessionId
              : undefined;
            if (
              claimOwner &&
              claimOwner !== socket.id &&
              claimOwnerSessionId !== current.sessionId
            ) {
              ack?.({
                ok: false,
                error: 'That name is not available. Please try a different name.',
                suggestions: await suggestAvailableUsernames(
                  updatedProfile.username,
                  current.sessionId,
                  socket.id
                ),
              });
              return;
            }
            usernameClaims.set(usernameKey, socket.id);
            claimedUsername = usernameKey;
            if (
              await isUsernameUnavailable(
                updatedProfile.username,
                current.sessionId,
                socket.id
              )
            ) {
              releaseUsernameClaim(socket.id, updatedProfile.username);
              claimedUsername = '';
              ack?.({
                ok: false,
                error: 'That name is not available. Please try a different name.',
                suggestions: await suggestAvailableUsernames(
                  updatedProfile.username,
                  current.sessionId,
                  socket.id
                ),
              });
              return;
            }
          }

          await SessionModel.updateOne(
            { sessionId: current.sessionId },
            { $set: { ...updatedProfile, lastActiveAt: new Date() } }
          );

          const updatedSession = { ...current, ...updatedProfile };
          socketSessions.set(socket.id, updatedSession);
          friendUsernames.set(updatedSession.friendId, updatedSession.username);
          if (usernameKey !== currentUsernameKey) {
            releaseUsernameClaim(socket.id, current.username);
            claimedUsername = '';
          }

          const queuedSeeker = waitingQueue.find(
            (seeker) => seeker.sessionId === updatedSession.sessionId
          );
          if (queuedSeeker) Object.assign(queuedSeeker, updatedProfile);

          const roomId = socketToRoom.get(socket.id);
          const room = roomId ? activeRooms.get(roomId) : null;
          const participant =
            room?.userA.socketId === socket.id
              ? room.userA
              : room?.userB.socketId === socket.id
                ? room.userB
                : null;
          if (participant) Object.assign(participant, updatedProfile);

          ack?.({ ok: true });
        } catch (err) {
          if (
            claimedUsername &&
            (!currentSession ||
              normalizeUsername(currentSession.username) !== claimedUsername)
          ) {
            releaseUsernameClaim(socket.id, claimedUsername);
          }
          console.error('[socket] session:update_profile error:', err);
          ack?.({ ok: false, error: 'Could not save your profile.' });
        }
      }
    );

    socket.on('session:resume', async (payload: unknown, ack?: (res: unknown) => void) => {
      try {
        const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
        const sessionId =
          typeof rec.sessionId === 'string' &&
          /^[a-zA-Z0-9-]{12,64}$/.test(rec.sessionId)
            ? rec.sessionId
            : '';
        const room = [...activeRooms.values()].find(
          (candidate) =>
            candidate.userA.sessionId === sessionId || candidate.userB.sessionId === sessionId
        );
        if (!sessionId || !room) {
          ack?.({ ok: false, error: 'There is no active conversation to resume.' });
          return;
        }

        const participant =
          room.userA.sessionId === sessionId ? room.userA : room.userB;
        const partner =
          room.userA.sessionId === sessionId ? room.userB : room.userA;
        const reconnectTimer = room.reconnectTimers.get(sessionId);

        if (reconnectTimer) clearTimeout(reconnectTimer);
        room.reconnectTimers.delete(sessionId);
        const previousSocketId = participant.socketId;
        const previousSocket = io.sockets.sockets.get(previousSocketId);
        socketToRoom.delete(previousSocketId);
        participant.socketId = socket.id;
        socketToRoom.set(socket.id, room.roomId);
        sessionToSocket.set(sessionId, socket.id);
        socketSessions.set(socket.id, {
          sessionId,
          friendId: participant.friendId,
          username: participant.username,
          age: participant.age ?? null,
          gender: participant.gender,
          interests: participant.interests,
        });
        bindFriendSocket(socket.id, participant.friendId);
        socket.join(room.roomId);
        if (previousSocket && previousSocket.id !== socket.id) {
          previousSocket.disconnect(true);
        }

        const partnerOnline = io.sockets.sockets.has(partner.socketId);
        const resumedMessages = room.messages.map((message) => ({ ...message }));
        let partnerFriendship: PartnerFriendship = {
          status: 'none',
          requestId: null,
        };
        try {
          partnerFriendship = await getPartnerFriendship(
            participant.friendId,
            partner.friendId
          );
        } catch (err) {
          console.error('[socket] session:resume friend status error:', err);
        }
        const roomSnapshot = {
          roomId: room.roomId,
          blockedUsers: await getBlockedUsers(sessionId),
          partner: {
            sessionId: partner.sessionId,
            username: partner.username,
            age: partner.age ?? null,
            gender: partner.gender,
            interests: partner.interests,
            online: partnerOnline,
          },
          sharedInterests: room.sharedInterests,
          incognito: room.incognito,
          incognitoChangedBy: room.incognitoChangedBy,
          partnerFriendStatus: partnerFriendship.status,
          partnerFriendRequestId: partnerFriendship.requestId,
          matchedAt: room.createdAt,
          profile: {
            username: participant.username,
            age: participant.age ?? null,
            gender: participant.gender,
            interests: participant.interests,
          },
          messages: resumedMessages,
        };

        void SessionModel.updateOne(
          { sessionId },
          {
            $set: {
              friendId: participant.friendId,
              online: true,
              status: 'chatting',
              lastActiveAt: new Date(),
            },
          }
        ).catch((err) => console.error('[socket] session:resume update error:', err));

        if (partnerOnline) {
          io.to(partner.socketId).emit('chat:partner_status', {
            roomId: room.roomId,
            online: true,
          });
        }
        ack?.({ ok: true, room: roomSnapshot });
        broadcastLiveStats();
      } catch (err) {
        console.error('[socket] session:resume error:', err);
        ack?.({ ok: false, error: 'Could not resume the conversation.' });
      }
    });

    socket.on('friends:list', async (payload: unknown, ack?: (res: unknown) => void) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const requestedFriendId =
        typeof rec.friendId === 'string' && FRIEND_ID_PATTERN.test(rec.friendId)
          ? rec.friendId
          : '';
      const clientSessionId =
        typeof rec.sessionId === 'string' && /^[a-zA-Z0-9-]{12,64}$/.test(rec.sessionId)
          ? rec.sessionId
          : undefined;
      if (!requestedFriendId) {
        ack?.({ ok: false, error: 'Friend identity is invalid.' });
        return;
      }

      try {
        if (clientSessionId) {
          socketClientSessionIds.set(socket.id, clientSessionId);
        }
        const friendId = resolveUniqueFriendId(
          socket.id,
          requestedFriendId,
          clientSessionId
        );
        if (typeof rec.username === 'string' && rec.username.trim().length >= 2) {
          friendUsernames.set(friendId, rec.username.trim().slice(0, 24));
        }
        bindFriendSocket(socket.id, friendId);
        if (clientSessionId) {
          const savedSession = await SessionModel.findOneAndUpdate(
            { sessionId: clientSessionId },
            { $set: { friendId, lastActiveAt: new Date(), online: true } },
            { new: true }
          ).lean();
          if (savedSession) {
            socketSessions.set(socket.id, {
              sessionId: clientSessionId,
              friendId,
              username: savedSession.username,
              age: savedSession.age ?? null,
              gender: savedSession.gender,
              interests: savedSession.interests,
            });
            sessionToSocket.set(clientSessionId, socket.id);
            friendUsernames.set(friendId, savedSession.username);
          }
        }
        ack?.({ ok: true, friendId, state: await getFriendsState(friendId) });
        void notifyFriendsPresence(friendId).catch((err) =>
          console.error('[socket] friends presence notify error:', err)
        );
      } catch (err) {
        console.error('[socket] friends:list error:', err);
        ack?.({ ok: false, error: 'Could not load friends.' });
      }
    });

    socket.on('friends:lookup', async (payload: unknown, ack?: (res: unknown) => void) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const targetFriendId =
        typeof rec.targetFriendId === 'string' && FRIEND_ID_PATTERN.test(rec.targetFriendId)
          ? rec.targetFriendId
          : '';
      const targetUsername =
        typeof rec.targetUsername === 'string' ? rec.targetUsername.trim() : '';
      const canSearchUsername =
        targetUsername.length >= 2 &&
        targetUsername.length <= USERNAME_MAX_LEN &&
        /^[a-zA-Z0-9 _-]+$/.test(targetUsername);
      const requesterFriendId = socketFriendIds.get(socket.id);
      if (!requesterFriendId || !socketSessions.has(socket.id)) {
        ack?.({ ok: false, error: 'Save your profile before searching for friends.' });
        return;
      }
      if (
        !targetFriendId &&
        !canSearchUsername
      ) {
        ack?.({ ok: false, error: 'Enter a valid username or friend ID.' });
        return;
      }
      if (targetFriendId === requesterFriendId) {
        ack?.({ ok: false, error: 'That is your own account.' });
        return;
      }

      try {
        const activeSince = new Date(Date.now() - 24 * 60 * 60 * 1000);
        let target = targetFriendId
          ? await SessionModel.findOne(
              { friendId: targetFriendId, lastActiveAt: { $gte: activeSince } },
              { friendId: 1, username: 1, lastActiveAt: 1 }
            )
              .sort({ lastActiveAt: -1 })
              .lean()
          : null;
        if (!target && canSearchUsername) {
          target = await SessionModel.findOne(
            { username: targetUsername, lastActiveAt: { $gte: activeSince } },
            { friendId: 1, username: 1, lastActiveAt: 1 }
          )
            .collation({ locale: 'en', strength: 2 })
            .sort({ lastActiveAt: -1 })
            .lean();
        }
        if (!target?.friendId) {
          ack?.({ ok: false, error: 'No active user was found with that username or ID.' });
          return;
        }
        if (target.friendId === requesterFriendId) {
          ack?.({ ok: false, error: 'That is your own account.' });
          return;
        }

        const pairKey = [requesterFriendId, target.friendId].sort().join('::');
        const request = await FriendRequestModel.findOne({ pairKey }).lean();
        const status =
          request?.status === 'accepted'
            ? 'accepted'
            : request?.status === 'pending'
              ? request.requesterFriendId === requesterFriendId
                ? 'outgoing'
                : 'incoming'
              : 'none';
        ack?.({
          ok: true,
          result: {
            friend: {
              friendId: target.friendId,
              username: target.username,
              online: isFriendOnline(target.friendId),
            },
            status,
          },
        });
      } catch (err) {
        console.error('[socket] friends:lookup error:', err);
        ack?.({
          ok: false,
          error: 'Could not search by username or ID.',
        });
      }
    });

    socket.on('friend:request', async (payload: unknown, ack?: (res: unknown) => void) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const targetFriendId =
        typeof rec.targetFriendId === 'string' && FRIEND_ID_PATTERN.test(rec.targetFriendId)
          ? rec.targetFriendId
          : '';
      if (rec.targetFriendId !== undefined && !targetFriendId) {
        ack?.({ ok: false, error: 'Enter a valid friend ID.' });
        return;
      }

      const info = socketSessions.get(socket.id);
      const requesterFriendId = socketFriendIds.get(socket.id);
      if (!info || !requesterFriendId || requesterFriendId !== info.friendId) {
        ack?.({ ok: false, error: 'Save your profile before sending a friend request.' });
        return;
      }

      try {
        let requester: { friendId: string; username: string; socketId: string };
        let recipient: { friendId: string; username: string; socketId: string };
        if (targetFriendId) {
          if (targetFriendId === requesterFriendId) {
            ack?.({ ok: false, error: 'You cannot add yourself as a friend.' });
            return;
          }
          const activeSince = new Date(Date.now() - 24 * 60 * 60 * 1000);
          const target = await SessionModel.findOne(
            { friendId: targetFriendId, lastActiveAt: { $gte: activeSince } },
            { friendId: 1, username: 1, lastActiveAt: 1 }
          )
            .sort({ lastActiveAt: -1 })
            .lean();
          if (!target?.friendId) {
            ack?.({ ok: false, error: 'No active user was found with that ID.' });
            return;
          }
          requester = {
            friendId: requesterFriendId,
            username: info.username,
            socketId: socket.id,
          };
          recipient = {
            friendId: target.friendId,
            username: target.username,
            socketId: '',
          };
        } else {
          const roomId = socketToRoom.get(socket.id);
          const room = roomId ? activeRooms.get(roomId) : null;
          if (!room || !roomId) {
            ack?.({ ok: false, error: 'Connect with someone or search for their friend ID.' });
            return;
          }
          const currentRequester =
            room.userA.socketId === socket.id ? room.userA : room.userB;
          const currentRecipient =
            room.userA.socketId === socket.id ? room.userB : room.userA;
          if (
            currentRequester.friendId !== info.friendId ||
            currentRequester.friendId === currentRecipient.friendId
          ) {
            console.warn('[socket] friend:request rejected:', {
              socketId: socket.id,
              infoFriendId: info.friendId,
              requesterFriendId: currentRequester.friendId,
              recipientFriendId: currentRecipient.friendId,
            });
            ack?.({ ok: false, error: 'This friend request cannot be sent.' });
            return;
          }
          requester = currentRequester;
          recipient = currentRecipient;
        }

        const pairKey = [requester.friendId, recipient.friendId].sort().join('::');
        bindFriendSocket(socket.id, requester.friendId);
        if (recipient.socketId) bindFriendSocket(recipient.socketId, recipient.friendId);
        const recipientSocketIds = recipient.socketId ? [recipient.socketId] : [];
        const existing = await FriendRequestModel.findOne({ pairKey });
        if (existing?.status === 'accepted') {
          emitFriendsState(requester.friendId, await getFriendsState(requester.friendId), [
            socket.id,
          ]);
          await notifyActiveFriendship(requester.friendId, recipient.friendId);
          ack?.({ ok: true, status: 'accepted' });
          return;
        }
        if (existing?.status === 'pending') {
          const [requesterState, recipientState] = await Promise.all([
            getFriendsState(requester.friendId),
            getFriendsState(recipient.friendId),
          ]);
          emitFriendsState(requester.friendId, requesterState, [socket.id]);
          emitFriendsState(recipient.friendId, recipientState, recipientSocketIds);
          await notifyActiveFriendship(requester.friendId, recipient.friendId);
          ack?.({
            ok: true,
            status:
              existing.requesterFriendId === requester.friendId ? 'outgoing' : 'incoming',
          });
          return;
        }

        const requestId = crypto.randomUUID();
        await FriendRequestModel.findOneAndUpdate(
          { pairKey },
          {
            $set: {
              requestId,
              requesterFriendId: requester.friendId,
              recipientFriendId: recipient.friendId,
              requesterName: requester.username,
              recipientName: recipient.username,
              status: 'pending',
              respondedAt: null,
            },
          },
          { upsert: true, setDefaultsOnInsert: true }
        );

        const [requesterState, recipientState] = await Promise.all([
          getFriendsState(requester.friendId),
          getFriendsState(recipient.friendId),
        ]);
        emitFriendsState(requester.friendId, requesterState, [socket.id]);
        emitFriendsState(recipient.friendId, recipientState, recipientSocketIds);
        await notifyActiveFriendship(requester.friendId, recipient.friendId);
        ack?.({ ok: true, status: 'outgoing' });
      } catch (err) {
        console.error('[socket] friend:request error:', err);
        ack?.({ ok: false, error: 'Could not send friend request.' });
      }
    });

    socket.on('friend:respond', async (payload: unknown, ack?: (res: unknown) => void) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const friendId = socketFriendIds.get(socket.id);
      const requestId = typeof rec.requestId === 'string' ? rec.requestId : '';
      if (!friendId || !requestId || typeof rec.accept !== 'boolean') {
        ack?.({ ok: false, error: 'Friend request details are invalid.' });
        return;
      }

      try {
        const request = await FriendRequestModel.findOne({
          requestId,
          recipientFriendId: friendId,
          status: 'pending',
        });
        if (!request) {
          ack?.({ ok: false, error: 'This friend request is no longer available.' });
          return;
        }

        request.status = rec.accept ? 'accepted' : 'declined';
        request.respondedAt = new Date();
        await request.save();
        if (rec.accept) {
          acceptedFriendPairs.add(request.pairKey);
        } else {
          acceptedFriendPairs.delete(request.pairKey);
        }

        const [recipientState, requesterState] = await Promise.all([
          getFriendsState(friendId),
          getFriendsState(request.requesterFriendId),
        ]);
        emitFriendsState(friendId, recipientState, [socket.id]);
        emitFriendsState(request.requesterFriendId, requesterState);
        await notifyActiveFriendship(
          request.requesterFriendId,
          request.recipientFriendId
        );
        ack?.({ ok: true, accepted: rec.accept });
      } catch (err) {
        console.error('[socket] friend:respond error:', err);
        ack?.({ ok: false, error: 'Could not update friend request.' });
      }
    });

    socket.on('friend:chat_open', async (payload: unknown, ack?: (res: unknown) => void) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const viewerFriendId = socketFriendIds.get(socket.id);
      const targetFriendId =
        typeof rec.targetFriendId === 'string' && FRIEND_ID_PATTERN.test(rec.targetFriendId)
          ? rec.targetFriendId
          : '';
      if (!viewerFriendId || !targetFriendId || viewerFriendId === targetFriendId) {
        ack?.({ ok: false, error: 'Invalid friend conversation.' });
        return;
      }

      try {
        const pairKey = getFriendPairKey(viewerFriendId, targetFriendId);
        const friendship = await FriendRequestModel.findOne({
          pairKey,
          status: 'accepted',
        }).lean();
        if (!friendship) {
          ack?.({ ok: false, error: 'You can only message accepted friends.' });
          return;
        }

        const dmRoomId = getFriendRoomId(viewerFriendId, targetFriendId);
        await migrateLegacyFriendMessages(dmRoomId);

        const docs = await FriendMessageModel.find({ roomId: dmRoomId })
          .sort({ createdAt: 1 })
          .limit(MAX_RESUMED_MESSAGES)
          .lean();

        const storedPeerName =
          friendship.requesterFriendId === viewerFriendId
            ? friendship.recipientName
            : friendship.requesterName;

        ack?.({
          ok: true,
          roomId: dmRoomId,
          friend: {
            friendId: targetFriendId,
            username: friendUsernames.get(targetFriendId) || storedPeerName,
            online: isFriendOnline(targetFriendId),
          },
          incognito: friendIncognitoRooms.has(dmRoomId),
          messages: docs.map((doc) => ({
            messageId: doc.messageId,
            roomId: doc.roomId,
            senderSessionId: doc.senderSessionId,
            senderName: doc.senderName,
            content: doc.content,
            type: doc.type,
            viewOnce: Boolean(doc.viewOnce),
            mediaExpired: doc.type === 'image' && doc.content.length === 0,
            createdAt: doc.createdAt.toISOString(),
          })),
        });
      } catch (err) {
        console.error('[socket] friend:chat_open error:', err);
        ack?.({ ok: false, error: 'Could not open friend chat.' });
      }
    });

    socket.on('friend:message', async (payload: unknown, ack?: (res: unknown) => void) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const viewerFriendId = socketFriendIds.get(socket.id);
      const targetFriendId =
        typeof rec.targetFriendId === 'string' && FRIEND_ID_PATTERN.test(rec.targetFriendId)
          ? rec.targetFriendId
          : '';
      if (!viewerFriendId || !targetFriendId || viewerFriendId === targetFriendId) {
        ack?.({ ok: false, error: 'Select a friend before sending a message.' });
        return;
      }

      const validatedPayload = validateOutboundPayload(rec);
      if (!validatedPayload.ok) {
        ack?.({ ok: false, error: validatedPayload.error });
        return;
      }

      const rateDecision = spamGuard.checkMessage(
        viewerFriendId,
        validatedPayload.type === 'text'
          ? validatedPayload.content
          : `shared ${validatedPayload.type} ${crypto.randomUUID()}`
      );
      if (!rateDecision.allowed) {
        socket.emit('chat:rate_limited', {
          message: rateDecision.message,
          retryAfterMs: rateDecision.retryAfterMs,
        });
        ack?.({ ok: false, error: rateDecision.message });
        return;
      }

      try {
        const pairKey = getFriendPairKey(viewerFriendId, targetFriendId);
        const friendship = await FriendRequestModel.findOne({
          pairKey,
          status: 'accepted',
        }).lean();
        if (!friendship) {
          ack?.({ ok: false, error: 'You are no longer friends with this user.' });
          return;
        }

        const senderName =
          socketSessions.get(socket.id)?.username ||
          friendUsernames.get(viewerFriendId) ||
          (friendship.requesterFriendId === viewerFriendId
            ? friendship.requesterName
            : friendship.recipientName);
        const dmRoomId = getFriendRoomId(viewerFriendId, targetFriendId);
        const messageId = crypto.randomUUID();
        const createdAt = new Date();
        const temporary = friendIncognitoRooms.has(dmRoomId);

        if (temporary) {
          if (validatedPayload.type === 'image') {
            let images = friendIncognitoImages.get(dmRoomId);
            if (!images) {
              images = new Map();
              friendIncognitoImages.set(dmRoomId, images);
            }
            images.set(messageId, { senderFriendId: viewerFriendId, viewed: false });
          }
        } else {
          await FriendMessageModel.create({
            messageId,
            roomId: dmRoomId,
            senderSessionId: viewerFriendId,
            senderName,
            content: validatedPayload.content,
            type: validatedPayload.type,
            viewOnce: validatedPayload.type === 'image',
            createdAt,
          });
        }

        const outbound = {
          messageId,
          roomId: dmRoomId,
          senderFriendId: viewerFriendId,
          recipientFriendId: targetFriendId,
          senderSessionId: viewerFriendId,
          senderName,
          content: validatedPayload.content,
          type: validatedPayload.type,
          viewOnce: validatedPayload.type === 'image',
          temporary,
          createdAt: createdAt.toISOString(),
        };

        emitToFriend(viewerFriendId, 'friend:message', outbound, [socket.id]);
        emitToFriend(targetFriendId, 'friend:message', outbound);
        ack?.({ ok: true, message: outbound });
      } catch (err) {
        console.error('[socket] friend:message error:', err);
        ack?.({ ok: false, error: 'Could not send message to friend.' });
      }
    });

    socket.on('friend:incognito', async (payload: unknown, ack?: (res: unknown) => void) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const viewerFriendId = socketFriendIds.get(socket.id);
      const targetFriendId =
        typeof rec.targetFriendId === 'string' && FRIEND_ID_PATTERN.test(rec.targetFriendId)
          ? rec.targetFriendId
          : '';
      if (!viewerFriendId || !targetFriendId || viewerFriendId === targetFriendId ||
          typeof rec.enabled !== 'boolean') {
        ack?.({ ok: false, error: 'Select a friend conversation to change Incognito mode.' });
        return;
      }

      try {
        const pairKey = getFriendPairKey(viewerFriendId, targetFriendId);
        const friendship = await FriendRequestModel.findOne({
          pairKey,
          status: 'accepted',
        }).lean();
        if (!friendship) {
          ack?.({ ok: false, error: 'You are no longer friends with this user.' });
          return;
        }

        const roomId = getFriendRoomId(viewerFriendId, targetFriendId);
        if (rec.enabled) {
          friendIncognitoRooms.set(roomId, viewerFriendId);
        } else {
          friendIncognitoRooms.delete(roomId);
          friendIncognitoImages.delete(roomId);
        }

        const eventPayload = {
          roomId,
          enabled: rec.enabled,
          changedByFriendId: viewerFriendId,
        };
        emitToFriend(viewerFriendId, 'friend:incognito', eventPayload, [socket.id]);
        emitToFriend(targetFriendId, 'friend:incognito', eventPayload);
        ack?.({ ok: true });
      } catch (err) {
        console.error('[socket] friend:incognito error:', err);
        ack?.({ ok: false, error: 'Could not change Incognito mode.' });
      }
    });

    socket.on('friend:typing', (payload: unknown) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const viewerFriendId = socketFriendIds.get(socket.id);
      const targetFriendId =
        typeof rec.targetFriendId === 'string' && FRIEND_ID_PATTERN.test(rec.targetFriendId)
          ? rec.targetFriendId
          : '';
      if (!viewerFriendId || !targetFriendId) return;
      emitToFriend(targetFriendId, 'friend:typing', {
        friendId: viewerFriendId,
        roomId: getFriendRoomId(viewerFriendId, targetFriendId),
        isTyping: Boolean(rec.isTyping),
      });
    });

    socket.on('friend:image_viewed', async (payload: unknown, ack?: (res: unknown) => void) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const viewerFriendId = socketFriendIds.get(socket.id);
      const targetFriendId =
        typeof rec.targetFriendId === 'string' && FRIEND_ID_PATTERN.test(rec.targetFriendId)
          ? rec.targetFriendId
          : '';
      const messageId = typeof rec.messageId === 'string' ? rec.messageId : '';
      if (!viewerFriendId || !targetFriendId || !messageId) {
        ack?.({ ok: false, error: 'This image is no longer available.' });
        return;
      }

      try {
        const dmRoomId = getFriendRoomId(viewerFriendId, targetFriendId);
        const ephemeralImage = friendIncognitoImages.get(dmRoomId)?.get(messageId);
        if (ephemeralImage) {
          if (ephemeralImage.senderFriendId === viewerFriendId || ephemeralImage.viewed) {
            ack?.({ ok: false, error: 'This image is no longer available.' });
            return;
          }
          ephemeralImage.viewed = true;
          const eventPayload = {
            roomId: dmRoomId,
            messageId,
            viewerSessionId: viewerFriendId,
          };
          emitToFriend(viewerFriendId, 'friend:image_viewed', eventPayload, [socket.id]);
          emitToFriend(targetFriendId, 'friend:image_viewed', eventPayload);
          ack?.({ ok: true });
          return;
        }

        const updated = await FriendMessageModel.findOneAndUpdate(
          {
            messageId,
            roomId: dmRoomId,
            type: 'image',
            senderSessionId: { $ne: viewerFriendId },
            content: { $ne: '' },
          },
          { $set: { content: '' } }
        ).lean();
        if (!updated) {
          ack?.({ ok: false, error: 'This image is no longer available.' });
          return;
        }
        const eventPayload = {
          roomId: dmRoomId,
          messageId,
          viewerSessionId: viewerFriendId,
        };
        emitToFriend(viewerFriendId, 'friend:image_viewed', eventPayload, [socket.id]);
        emitToFriend(targetFriendId, 'friend:image_viewed', eventPayload);
        ack?.({ ok: true });
      } catch (err) {
        console.error('[socket] friend:image_viewed error:', err);
        ack?.({ ok: false, error: 'Could not open this image.' });
      }
    });

    socket.on('friend:remove', async (payload: unknown, ack?: (res: unknown) => void) => {
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const viewerFriendId = socketFriendIds.get(socket.id);
      const targetFriendId =
        typeof rec.targetFriendId === 'string' && FRIEND_ID_PATTERN.test(rec.targetFriendId)
          ? rec.targetFriendId
          : '';
      if (!viewerFriendId || !targetFriendId) {
        ack?.({ ok: false, error: 'Friend could not be removed.' });
        return;
      }

      try {
        const pairKey = getFriendPairKey(viewerFriendId, targetFriendId);
        const dmRoomId = getFriendRoomId(viewerFriendId, targetFriendId);
        await FriendRequestModel.deleteOne({ pairKey });
        acceptedFriendPairs.delete(pairKey);
        friendIncognitoRooms.delete(dmRoomId);
        friendIncognitoImages.delete(dmRoomId);
        const [viewerState, targetState] = await Promise.all([
          getFriendsState(viewerFriendId),
          getFriendsState(targetFriendId),
        ]);
        emitFriendsState(viewerFriendId, viewerState, [socket.id]);
        emitFriendsState(targetFriendId, targetState);
        emitToFriend(viewerFriendId, 'friend:removed', { friendId: targetFriendId }, [socket.id]);
        emitToFriend(targetFriendId, 'friend:removed', { friendId: viewerFriendId });
        await notifyActiveFriendship(viewerFriendId, targetFriendId);
        ack?.({ ok: true });
      } catch (err) {
        console.error('[socket] friend:remove error:', err);
        ack?.({ ok: false, error: 'Could not remove friend.' });
      }
    });

    socket.on('queue:join', async (payload: unknown, ack?: (res: unknown) => void) => {
      try {
        const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
        const validated = validateProfileInput(rec);
        if (!validated.ok) {
          ack?.({ ok: false, error: validated.error });
          socket.emit('chat:error', { message: validated.error });
          return;
        }

        const existing = socketSessions.get(socket.id);
        const sessionId =
          existing?.sessionId ||
          (typeof rec.sessionId === 'string' && /^[a-zA-Z0-9-]{12,64}$/.test(rec.sessionId)
            ? rec.sessionId
            : crypto.randomUUID());
        socketClientSessionIds.set(socket.id, sessionId);
        const requestedFriendId =
          existing?.friendId ||
          (typeof rec.friendId === 'string' && FRIEND_ID_PATTERN.test(rec.friendId)
            ? rec.friendId
            : crypto.randomUUID());
        const friendId = resolveUniqueFriendId(socket.id, requestedFriendId, sessionId);
        const username = validated.data.username;
        const usernameKey = normalizeUsername(username);
        const claimOwner = usernameClaims.get(usernameKey);
        const claimOwnerSessionId = claimOwner
          ? socketSessions.get(claimOwner)?.sessionId
          : undefined;
        if (
          claimOwner &&
          claimOwner !== socket.id &&
          claimOwnerSessionId !== sessionId
        ) {
          const suggestions = await suggestAvailableUsernames(username, sessionId, socket.id);
          ack?.({
            ok: false,
            error: 'That name is not available. Please try a different name.',
            suggestions,
          });
          socket.emit('chat:error', {
            message: 'That name is not available. Please try a different name.',
          });
          return;
        }
        usernameClaims.set(usernameKey, socket.id);
        if (await isUsernameUnavailable(username, sessionId, socket.id)) {
          if (!existing || normalizeUsername(existing.username) !== usernameKey) {
            releaseUsernameClaim(socket.id, username);
          }
          const suggestions = await suggestAvailableUsernames(username, sessionId, socket.id);
          ack?.({
            ok: false,
            error: 'That name is not available. Please try a different name.',
            suggestions,
          });
          socket.emit('chat:error', {
            message: 'That name is not available. Please try a different name.',
          });
          return;
        }

        // End any lingering room first
        if (socketToRoom.has(socket.id)) {
          await endRoomForSocket(socket.id, 'next');
        }

        const sessionInfo: SocketSessionInfo = {
          sessionId,
          friendId,
          ...validated.data,
        };
        socketSessions.set(socket.id, sessionInfo);
        sessionToSocket.set(sessionId, socket.id);
        friendUsernames.set(friendId, sessionInfo.username);
        bindFriendSocket(socket.id, friendId);

        await SessionModel.updateOne(
          { sessionId },
          {
            $set: {
              friendId: sessionInfo.friendId,
              username: sessionInfo.username,
              age: sessionInfo.age,
              gender: sessionInfo.gender,
              interests: sessionInfo.interests,
              status: 'searching',
              online: true,
              lastActiveAt: new Date(),
            },
          },
          { upsert: true }
        );
        if (
          existing &&
          normalizeUsername(existing.username) !== usernameKey
        ) {
          releaseUsernameClaim(socket.id, existing.username);
        }

        removeFromQueue(socket.id, sessionId);

        const seeker: QueuedSeeker = {
          sessionId,
          friendId,
          socketId: socket.id,
          username: sessionInfo.username,
          age: sessionInfo.age,
          gender: sessionInfo.gender,
          interests: sessionInfo.interests,
          queuedAt: Date.now(),
        };

        const blockedUsers = await getBlockedUsers(sessionId);
        const matched = await attemptMatch(socket, seeker);
        if (!matched) {
          waitingQueue.push(seeker);
          socket.emit('queue:searching', {
            position: waitingQueue.length,
            queuedAt: seeker.queuedAt,
          });
          broadcastLiveStats();
        }

        ack?.({ ok: true, session: sessionInfo, matched, blockedUsers });
      } catch (err) {
        console.error('[socket] queue:join error:', err);
        ack?.({ ok: false, error: 'Unable to enter matchmaking queue.' });
      }
    });

    socket.on('queue:leave', async () => {
      removeFromQueue(socket.id);
      const info = socketSessions.get(socket.id);
      if (info) {
        await SessionModel.updateOne(
          { sessionId: info.sessionId },
          { $set: { status: 'idle', lastActiveAt: new Date() } }
        );
      }
      broadcastLiveStats();
    });

    socket.on('chat:message', async (payload: unknown, ack?: (res: unknown) => void) => {
      try {
        const info = socketSessions.get(socket.id);
        const currentRoomId = socketToRoom.get(socket.id);
        if (!info || !currentRoomId) {
          ack?.({ ok: false, error: 'You are not in an active chat.' });
          return;
        }

        const room = activeRooms.get(currentRoomId);
        if (!room) {
          ack?.({ ok: false, error: 'Chat room is no longer active.' });
          return;
        }

        const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
        if (typeof rec.roomId !== 'string' || rec.roomId !== currentRoomId) {
          ack?.({ ok: false, error: 'Room mismatch.' });
          return;
        }

        const validatedPayload = validateOutboundPayload(rec);
        if (!validatedPayload.ok) {
          ack?.({ ok: false, error: validatedPayload.error });
          if (validatedPayload.emitChatError) {
            socket.emit('chat:error', { message: validatedPayload.error });
          }
          return;
        }
        const { type, content } = validatedPayload;

        const rateDecision = spamGuard.checkMessage(
          info.sessionId,
          type === 'text' ? content : `shared ${type} ${crypto.randomUUID()}`
        );
        if (!rateDecision.allowed) {
          socket.emit('chat:rate_limited', {
            message: rateDecision.message,
            retryAfterMs: rateDecision.retryAfterMs,
          });
          ack?.({ ok: false, error: rateDecision.message });
          return;
        }

        const messageId = crypto.randomUUID();
        const clientMsgId =
          typeof rec.clientMsgId === 'string' ? rec.clientMsgId.slice(0, 64) : undefined;
        const createdAt = new Date();

        const retentionEpoch = room.retentionEpoch;
        if (!room.incognito) {
          await MessageModel.create({
            messageId,
            roomId: currentRoomId,
            senderSessionId: info.sessionId,
            senderName: info.username,
            content,
            type,
            viewOnce: type === 'image',
            createdAt,
          });
          if (room.incognito || room.retentionEpoch !== retentionEpoch) {
            await MessageModel.deleteOne({ messageId });
          }
        }
        if (type === 'image') {
          room.viewOnceSenderIds.set(messageId, info.sessionId);
        }

        await SessionModel.updateOne(
          { sessionId: info.sessionId },
          { $set: { lastActiveAt: createdAt } }
        );

        const outbound = {
          messageId,
          clientMsgId,
          roomId: currentRoomId,
          senderSessionId: info.sessionId,
          senderName: info.username,
          content,
          type,
          viewOnce: type === 'image',
          createdAt: createdAt.toISOString(),
        };

        room.messages.push({ ...outbound, mediaExpired: false });
        room.cachedMessageCharacters += content.length;
        while (
          room.messages.length > MAX_RESUMED_MESSAGES ||
          room.cachedMessageCharacters > MAX_RESUMED_MESSAGE_CHARACTERS
        ) {
          const removed = room.messages.shift();
          if (removed) room.cachedMessageCharacters -= removed.content.length;
        }

        io.to(currentRoomId).emit('chat:message', outbound);
        ack?.({ ok: true, message: outbound });
      } catch (err) {
        console.error('[socket] chat:message error:', err);
        ack?.({ ok: false, error: 'Failed to send message.' });
      }
    });

    socket.on('chat:incognito', (payload: unknown, ack?: (res: unknown) => void) => {
      const currentRoomId = socketToRoom.get(socket.id);
      const room = currentRoomId ? activeRooms.get(currentRoomId) : null;
      const info = socketSessions.get(socket.id);
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      if (!room || !info || typeof rec.enabled !== 'boolean') {
        ack?.({ ok: false, error: 'No active conversation.' });
        return;
      }

      const previous = room.incognito;
      if (previous !== rec.enabled) {
        room.incognito = rec.enabled;
        room.incognitoChangedBy = rec.enabled ? info.sessionId : null;
        room.retentionEpoch += 1;
      }
      const clearMessages = previous && !room.incognito;
      if (clearMessages) {
        room.messages = [];
        room.cachedMessageCharacters = 0;
        room.viewOnceSenderIds.clear();
        room.viewedMessageIds.clear();
      }
      const retentionEpoch = room.retentionEpoch;
      io.to(currentRoomId!).emit('chat:incognito', {
        roomId: currentRoomId,
        enabled: room.incognito,
        changedBy: info.sessionId,
        clearMessages,
      });
      ack?.({ ok: true });

      if (room.incognito) {
        void Promise.all([
          MessageModel.deleteMany({ roomId: currentRoomId }),
          ChatRoomModel.deleteOne({ roomId: currentRoomId }),
        ]).catch((err) => {
          console.error('[socket] chat:incognito error:', err);
          if (room.incognito && room.retentionEpoch === retentionEpoch) {
            room.incognito = previous;
            room.incognitoChangedBy = null;
            room.retentionEpoch += 1;
            io.to(currentRoomId!).emit('chat:incognito', {
              roomId: currentRoomId,
              enabled: false,
              changedBy: info.sessionId,
              clearMessages: false,
            });
            io.to(currentRoomId!).emit('chat:error', {
              message: 'Incognito data cleanup failed. The conversation remains in standard mode.',
            });
          }
        });
      }
    });

    socket.on('chat:image_viewed', async (payload: unknown, ack?: (res: unknown) => void) => {
      const info = socketSessions.get(socket.id);
      const currentRoomId = socketToRoom.get(socket.id);
      const room = currentRoomId ? activeRooms.get(currentRoomId) : null;
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      const messageId = typeof rec.messageId === 'string' ? rec.messageId : '';
      const senderSessionId = room?.viewOnceSenderIds.get(messageId);

      if (
        !info ||
        !room ||
        !senderSessionId ||
        senderSessionId === info.sessionId ||
        room.viewedMessageIds.has(messageId)
      ) {
        ack?.({ ok: false, error: 'This image is no longer available.' });
        return;
      }

      room.viewedMessageIds.add(messageId);
      room.viewOnceSenderIds.delete(messageId);
      try {
        if (!room.incognito) {
          await MessageModel.updateOne(
            { messageId, roomId: currentRoomId },
            { $set: { content: '' } }
          );
        }
        const cachedMessage = room.messages.find((message) => message.messageId === messageId);
        if (cachedMessage) {
          room.cachedMessageCharacters -= cachedMessage.content.length;
          cachedMessage.content = '';
          cachedMessage.mediaExpired = true;
        }
        io.to(currentRoomId!).emit('chat:image_viewed', {
          messageId,
          viewerSessionId: info.sessionId,
        });
        ack?.({ ok: true });
      } catch (err) {
        room.viewedMessageIds.delete(messageId);
        room.viewOnceSenderIds.set(messageId, senderSessionId);
        console.error('[socket] chat:image_viewed error:', err);
        ack?.({ ok: false, error: 'Could not open this image.' });
      }
    });

    socket.on('chat:typing', (payload: unknown) => {
      const currentRoomId = socketToRoom.get(socket.id);
      if (!currentRoomId) return;
      const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
      if (rec.roomId !== currentRoomId) return;

      socket.to(currentRoomId).emit('chat:typing', {
        roomId: currentRoomId,
        isTyping: Boolean(rec.isTyping),
      });
    });

    socket.on('chat:next', async (ack?: (res: unknown) => void) => {
      try {
        const info = socketSessions.get(socket.id);
        if (!info) {
          ack?.({ ok: false, error: 'Session not found.' });
          return;
        }

        const skipDecision = spamGuard.checkSkip(info.sessionId);
        if (!skipDecision.allowed) {
          socket.emit('chat:rate_limited', {
            message: skipDecision.message,
            retryAfterMs: skipDecision.retryAfterMs,
          });
          ack?.({ ok: false, error: skipDecision.message });
          return;
        }

        await endRoomForSocket(socket.id, 'next');
        removeFromQueue(socket.id, info.sessionId);

        const seeker: QueuedSeeker = {
          sessionId: info.sessionId,
          friendId: info.friendId,
          socketId: socket.id,
          username: info.username,
          age: info.age,
          gender: info.gender,
          interests: info.interests,
          queuedAt: Date.now(),
        };

        await SessionModel.updateOne(
          { sessionId: info.sessionId },
          { $set: { status: 'searching', lastActiveAt: new Date() } }
        );

        const matched = await attemptMatch(socket, seeker);
        if (!matched) {
          waitingQueue.push(seeker);
          socket.emit('queue:searching', {
            position: waitingQueue.length,
            queuedAt: seeker.queuedAt,
          });
        }
        broadcastLiveStats();
        ack?.({ ok: true, matched });
      } catch (err) {
        console.error('[socket] chat:next error:', err);
        ack?.({ ok: false, error: 'Could not switch to next stranger.' });
      }
    });

    socket.on('chat:end', async (ack?: (res: unknown) => void) => {
      try {
        removeFromQueue(socket.id);
        await endRoomForSocket(socket.id, 'ended');
        broadcastLiveStats();
        ack?.({ ok: true });
      } catch (err) {
        console.error('[socket] chat:end error:', err);
        ack?.({ ok: false, error: 'Failed to end chat.' });
      }
    });

    socket.on('chat:report_block', async (payload: unknown, ack?: (res: unknown) => void) => {
      try {
        const info = socketSessions.get(socket.id);
        if (!info) {
          ack?.({ ok: false, error: 'Active session required.' });
          return;
        }

        const validated = validateReportInput(payload);
        if (!validated.ok) {
          ack?.({ ok: false, error: validated.error });
          return;
        }

        const { reportedSessionId, roomId, reason, details, blockUser } = validated.data;
        if (reportedSessionId === info.sessionId) {
          ack?.({ ok: false, error: 'Cannot report yourself.' });
          return;
        }

        const reportId = crypto.randomUUID();
        await ReportModel.create({
          reportId,
          roomId,
          reporterSessionId: info.sessionId,
          reportedSessionId,
          reason,
          details,
        });

        if (blockUser) {
          await addBlock(info.sessionId, reportedSessionId);
        }

        // If currently in this room, end it cleanly
        if (socketToRoom.get(socket.id) === roomId) {
          await endRoomForSocket(socket.id, 'reported');
          broadcastLiveStats();
        }

        ack?.({ ok: true, reportId, blocked: blockUser });
      } catch (err) {
        console.error('[socket] chat:report_block error:', err);
        ack?.({ ok: false, error: 'Failed to submit report.' });
      }
    });

    socket.on('chat:unblock', async (payload: unknown, ack?: (res: unknown) => void) => {
      try {
        const info = socketSessions.get(socket.id);
        const rec =
          payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
        const blockedSessionId =
          typeof rec.sessionId === 'string' ? rec.sessionId.trim() : '';
        if (!info || blockedSessionId.length < 6 || blockedSessionId === info.sessionId) {
          ack?.({ ok: false, error: 'Invalid blocked user.' });
          return;
        }

        await BlockModel.deleteOne({
          blockerSessionId: info.sessionId,
          blockedSessionId,
        });
        inMemoryBlocks.delete(`${info.sessionId}::${blockedSessionId}`);
        ack?.({ ok: true });
      } catch (err) {
        console.error('[socket] chat:unblock error:', err);
        ack?.({ ok: false, error: 'Failed to unblock user.' });
      }
    });

    socket.on('disconnect', async () => {
      const info = socketSessions.get(socket.id);
      const unboundFriendId = unbindFriendSocket(socket.id);
      const shouldNotifyFriends = unboundFriendId
        ? !isFriendOnline(unboundFriendId)
        : false;
      if (
        info &&
        sessionToSocket.has(info.sessionId) &&
        sessionToSocket.get(info.sessionId) !== socket.id
      ) {
        socketToRoom.delete(socket.id);
        if (info) releaseUsernameClaim(socket.id, info.username);
        socketSessions.delete(socket.id);
        return;
      }

      removeFromQueue(socket.id, info?.sessionId);

      const roomId = socketToRoom.get(socket.id);
      if (roomId) {
        const room = activeRooms.get(roomId);
        const participant =
          room?.userA.socketId === socket.id
            ? room.userA
            : room?.userB.socketId === socket.id
              ? room.userB
              : null;
        if (room && participant && info) {
          socketToRoom.delete(socket.id);
          const previousTimer = room.reconnectTimers.get(info.sessionId);
          if (previousTimer) clearTimeout(previousTimer);
          const timer = setTimeout(
            () => void endRoomById(roomId, 'disconnect', info.sessionId),
            RECONNECT_GRACE_MS
          );
          room.reconnectTimers.set(info.sessionId, timer);
          const partnerSocketId =
            participant.sessionId === room.userA.sessionId
              ? room.userB.socketId
              : room.userA.socketId;
          io.to(partnerSocketId).emit('chat:partner_status', { roomId, online: false });
        } else {
          await endRoomForSocket(socket.id, 'disconnect');
        }
      }

      if (info) {
        if (sessionToSocket.get(info.sessionId) === socket.id) {
          sessionToSocket.delete(info.sessionId);
        }
        await SessionModel.updateOne(
          { sessionId: info.sessionId },
          {
            $set: {
              online: false,
              status: roomId ? 'chatting' : 'idle',
              lastActiveAt: new Date(),
            },
          }
        );
      }

      if (info) releaseUsernameClaim(socket.id, info.username);
      socketSessions.delete(socket.id);
      broadcastLiveStats();
      if (shouldNotifyFriends && unboundFriendId) {
        void notifyFriendsPresence(unboundFriendId).catch((err) =>
          console.error('[socket] friends disconnect presence error:', err)
        );
      }
    });
  });

  // REST API Routes
  app.get('/api/health', (_req, res) => {
    const db = getDatabaseStatus();
    res.json({
      ok: db.connected,
      database: db,
      messageTtlSeconds: MESSAGE_TTL_SECONDS,
      onlineCount: io.sockets.sockets.size,
      searchingCount: waitingQueue.length,
      activeRoomsCount: activeRooms.size,
    });
  });

  app.get('/api/stats', async (_req, res) => {
    try {
      const [storedMessages, storedReports] = await Promise.all([
        MessageModel.countDocuments(),
        ReportModel.countDocuments(),
      ]);
      res.json({
        onlineCount: io.sockets.sockets.size,
        searchingCount: waitingQueue.length,
        activeRoomsCount: activeRooms.size,
        ephemeralMessagesCount: storedMessages,
        reportsCount: storedReports,
        messageTtlSeconds: MESSAGE_TTL_SECONDS,
      });
    } catch (err) {
      console.error('[api] /api/stats error:', err);
      res.status(500).json({ error: 'Unable to fetch platform statistics.' });
    }
  });

  app.post('/api/block', async (req, res) => {
    try {
      const blockerSessionId =
        typeof req.body?.blockerSessionId === 'string' ? req.body.blockerSessionId.trim() : '';
      const blockedSessionId =
        typeof req.body?.blockedSessionId === 'string' ? req.body.blockedSessionId.trim() : '';

      if (
        blockerSessionId.length < 6 ||
        blockedSessionId.length < 6 ||
        blockerSessionId === blockedSessionId
      ) {
        res.status(400).json({ error: 'Invalid session identifiers.' });
        return;
      }

      await addBlock(blockerSessionId, blockedSessionId);
      res.json({ ok: true });
    } catch (err) {
      console.error('[api] /api/block error:', err);
      res.status(500).json({ error: 'Failed to block user.' });
    }
  });

  app.post('/api/report', reportLimiter, async (req, res) => {
    try {
      const reporterSessionId =
        typeof req.body?.reporterSessionId === 'string' ? req.body.reporterSessionId.trim() : '';
      if (reporterSessionId.length < 6) {
        res.status(400).json({ error: 'Valid reporter session is required.' });
        return;
      }

      const validated = validateReportInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const { reportedSessionId, roomId, reason, details, blockUser } = validated.data;
      if (reportedSessionId === reporterSessionId) {
        res.status(400).json({ error: 'Cannot report yourself.' });
        return;
      }

      const reportId = crypto.randomUUID();
      await ReportModel.create({
        reportId,
        roomId,
        reporterSessionId,
        reportedSessionId,
        reason,
        details,
      });

      if (blockUser) {
        await addBlock(reporterSessionId, reportedSessionId);
      }

      res.json({ ok: true, reportId, blocked: blockUser });
    } catch (err) {
      console.error('[api] /api/report error:', err);
      res.status(500).json({ error: 'Failed to submit report.' });
    }
  });

  // Frontend serving (Vite dev middleware in development, static dist/ in production)
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[server] elevn11 chat running on http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    console.log('[server] Shutting down gracefully...');
    io.close();
    httpServer.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
