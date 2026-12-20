import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { isValidFriendId, resolveTabFriendId } from '../shared/chatLogic';
import type {
  BlockedUser,
  ChatMessageItem,
  ChatPhase,
  FriendContact,
  FriendLookupResult,
  FriendLookupStatus,
  FriendsState,
  FriendThreadState,
  LiveStats,
  PartnerInfo,
  PartnerFriendStatus,
  ReportPayload,
  UserSessionProfile,
} from '../types/chat';

const SESSION_ID_KEY = 'drift99_session_id';
const FRIEND_ID_KEY = 'drift99_friend_id';
const FRIEND_LEASE_KEY = 'drift99_friend_id_lease';
const FRIEND_TAB_ID_KEY = 'drift99_friend_tab_id';
const EMPTY_FRIENDS_STATE: FriendsState = {
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
};

interface ResumedRoomSnapshot {
  roomId: string;
  blockedUsers: BlockedUser[];
  partner: PartnerInfo;
  sharedInterests: string[];
  incognito: boolean;
  incognitoChangedBy: string | null;
  partnerFriendStatus: PartnerFriendStatus;
  partnerFriendRequestId: string | null;
  matchedAt: number;
  profile: {
    username: string;
    age: number | null;
    gender: UserSessionProfile['gender'];
    interests: string[];
  };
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
}

function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return 'session-default-0001';
  try {
    const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (existing && existing.length >= 12) {
      return existing;
    }
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_ID_KEY, created);
    return created;
  } catch {
    return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function getOrCreateFriendIdentity(): {
  friendId: string;
  tabId: string;
  ownsPrimaryLease: boolean;
} {
  const createId = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `friend-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  if (typeof window === 'undefined') {
    return {
      friendId: 'friend-session-default',
      tabId: 'friend-tab-default',
      ownsPrimaryLease: false,
    };
  }

  const readStorage = (getter: () => Storage) => {
    try {
      return getter();
    } catch {
      return null;
    }
  };

  return resolveTabFriendId({
    localStorage: readStorage(() => window.localStorage),
    sessionStorage: readStorage(() => window.sessionStorage),
    generateId: createId,
    friendIdKey: FRIEND_ID_KEY,
    leaseKey: FRIEND_LEASE_KEY,
    tabIdKey: FRIEND_TAB_ID_KEY,
  });
}

export function useSocketChat() {
  const socketRef = useRef<Socket | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());

  const [sessionId] = useState<string>(getOrCreateSessionId);
  const [friendIdentity] = useState(getOrCreateFriendIdentity);
  const { friendId: initialFriendId, tabId: friendTabId, ownsPrimaryLease } = friendIdentity;
  const friendIdRef = useRef(initialFriendId);
  const [friendId, setFriendId] = useState(initialFriendId);
  const [connected, setConnected] = useState<boolean>(false);
  const [phase, setPhase] = useState<ChatPhase>('idle');
  const [profile, setProfile] = useState<UserSessionProfile | null>(null);
  const [stats, setStats] = useState<LiveStats>({
    onlineCount: 1,
    searchingCount: 0,
    activeRoomsCount: 0,
  });
  const [roomId, setRoomId] = useState<string | null>(null);
  const [partner, setPartner] = useState<PartnerInfo | null>(null);
  const [sharedInterests, setSharedInterests] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [partnerTyping, setPartnerTyping] = useState<boolean>(false);
  const [incognito, setIncognito] = useState(false);
  const [incognitoChangedByPartner, setIncognitoChangedByPartner] = useState(false);
  const [queuedAt, setQueuedAt] = useState<number | null>(null);
  const [endedNotice, setEndedNotice] = useState<string | null>(null);
  const [rateLimitNotice, setRateLimitNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [friendsState, setFriendsState] = useState<FriendsState>(EMPTY_FRIENDS_STATE);
  const [friendsStateLoaded, setFriendsStateLoaded] = useState(false);
  const [partnerFriendStatus, setPartnerFriendStatus] =
    useState<PartnerFriendStatus>('none');
  const [partnerFriendRequestId, setPartnerFriendRequestId] = useState<string | null>(null);
  const [activeFriendChat, setActiveFriendChat] = useState<FriendThreadState | null>(null);
  const [unreadFriendCounts, setUnreadFriendCounts] = useState<Record<string, number>>({});

  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;
  const activeRoomRef = useRef(false);
  const activeRoomIdRef = useRef<string | null>(null);
  const activeFriendIdRef = useRef<string | null>(null);
  const friendTypingTimeoutRef = useRef<number | null>(null);
  const seenFriendMsgIdsRef = useRef<Set<string>>(new Set());

  const applyResumedRoom = useCallback((room: ResumedRoomSnapshot) => {
    activeRoomRef.current = true;
    activeRoomIdRef.current = room.roomId;
    seenMessageIdsRef.current.clear();
    const restoredMessages: ChatMessageItem[] = [
      {
        id: `sys-match-${room.roomId}`,
        roomId: room.roomId,
        senderSessionId: 'system',
        senderName: 'System',
        content:
          room.sharedInterests.length > 0
            ? `Reconnected with ${room.partner.username}. Shared interests: ${room.sharedInterests.join(', ')}.`
            : `Reconnected with ${room.partner.username}.`,
        createdAt: new Date(room.matchedAt).toISOString(),
        isSelf: false,
        kind: 'system',
      },
      ...room.messages.map((message) => {
        seenMessageIdsRef.current.add(message.messageId);
        const kind: ChatMessageItem['kind'] =
          message.type === 'text' ? 'message' : message.type;
        return {
          id: message.messageId,
          roomId: message.roomId,
          senderSessionId: message.senderSessionId,
          senderName: message.senderName,
          content: message.content,
          createdAt: message.createdAt,
          isSelf: message.senderSessionId === sessionIdRef.current,
          kind,
          viewOnce: message.viewOnce,
          mediaExpired: message.mediaExpired,
        };
      }),
    ];

    setProfile({ sessionId: sessionIdRef.current, ...room.profile });
    setPhase('matched');
    setRoomId(room.roomId);
    setPartner({ ...room.partner, online: room.partner.online });
    setSharedInterests(room.sharedInterests);
    setMessages(restoredMessages);
    setPartnerTyping(false);
    setEndedNotice(null);
    setRateLimitNotice(null);
    setQueuedAt(null);
    setIncognito(room.incognito);
    setIncognitoChangedByPartner(
      room.incognito &&
        Boolean(room.incognitoChangedBy) &&
        room.incognitoChangedBy !== sessionIdRef.current
    );
    setPartnerFriendStatus(room.partnerFriendStatus);
    setPartnerFriendRequestId(room.partnerFriendRequestId);
    setBlockedUsers(room.blockedUsers);
  }, []);

  useEffect(() => {
    const chatServerUrl = import.meta.env.VITE_CHAT_SERVER_URL?.trim();
    const socket = io(chatServerUrl || undefined, {
      transports: ['polling', 'websocket'],
      autoConnect: true,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setErrorNotice(null);
      socket.timeout(8000).emit(
        'friends:list',
        { friendId: friendIdRef.current, sessionId: sessionIdRef.current },
        (
          timeoutError: Error | null,
          ack: { ok?: boolean; friendId?: string; state?: FriendsState; error?: string }
        ) => {
          if (!timeoutError && ack?.ok && ack.state) {
            if (ack.friendId && ack.friendId !== friendIdRef.current) {
              friendIdRef.current = ack.friendId;
              setFriendId(ack.friendId);
              try {
                window.sessionStorage.setItem(FRIEND_ID_KEY, ack.friendId);
              } catch {
                // Ignore storage write errors
              }
            }
            setFriendsState(ack.state);
            setFriendsStateLoaded(true);
          } else {
            setErrorNotice(
              timeoutError
                ? 'Could not load your friends. Please reconnect to try again.'
                : ack?.error || 'Could not load your friends.'
            );
          }
        }
      );
      if (activeRoomRef.current) {
        socket.timeout(5000).emit(
          'session:resume',
          { sessionId: sessionIdRef.current },
          (timeoutError: Error | null, ack: { ok?: boolean; room?: ResumedRoomSnapshot }) => {
            if (!timeoutError && ack?.ok && ack.room) {
              applyResumedRoom(ack.room);
            } else {
              activeRoomRef.current = false;
              activeRoomIdRef.current = null;
              setPhase('ended');
              setRoomId(null);
              setPartner(null);
              setPartnerFriendStatus('none');
              setPartnerFriendRequestId(null);
              setPartnerTyping(false);
              setEndedNotice('Could not reconnect to this conversation. Search again to continue.');
            }
          }
        );
      }
    });

    socket.on(
      'friend:relationship',
      (payload: {
        roomId: string;
        status: PartnerFriendStatus;
        requestId: string | null;
      }) => {
        if (payload.roomId !== activeRoomIdRef.current) return;
        setPartnerFriendStatus(payload.status);
        setPartnerFriendRequestId(payload.requestId);
      }
    );

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('connect_error', () => {
      setConnected(false);
      setErrorNotice(
        chatServerUrl
          ? 'Unable to reach the chat server. Check that it is online and allows this website origin.'
          : 'No chat server is configured for this website. Deploy the server or set VITE_CHAT_SERVER_URL to its HTTPS address and rebuild.'
      );
    });

    socket.on('stats:online', (payload: LiveStats) => {
      if (payload && typeof payload.onlineCount === 'number') {
        setStats(payload);
      }
    });

    socket.on('friends:state', (payload: FriendsState) => {
      if (
        payload &&
        Array.isArray(payload.friends) &&
        Array.isArray(payload.incomingRequests) &&
        Array.isArray(payload.outgoingRequests)
      ) {
        setFriendsState(payload);
        setFriendsStateLoaded(true);
        if (activeFriendIdRef.current) {
          const updatedFriend = payload.friends.find(
            (friend) => friend.friendId === activeFriendIdRef.current
          );
          if (updatedFriend) {
            setActiveFriendChat((prev) =>
              prev && prev.friend.friendId === updatedFriend.friendId
                ? { ...prev, friend: updatedFriend }
                : prev
            );
          }
        }
      }
    });

    socket.on(
      'friend:message',
      (payload: {
        messageId: string;
        roomId: string;
        senderFriendId: string;
        recipientFriendId: string;
        senderSessionId: string;
        senderName: string;
        content: string;
        type?: 'text' | 'image' | 'audio';
        viewOnce?: boolean;
        temporary?: boolean;
        createdAt: string;
      }) => {
        if (!payload?.messageId || seenFriendMsgIdsRef.current.has(payload.messageId)) {
          return;
        }
        seenFriendMsgIdsRef.current.add(payload.messageId);
        const isSelf = payload.senderFriendId === friendIdRef.current;
        const peerFriendId = isSelf ? payload.recipientFriendId : payload.senderFriendId;
        const kind: ChatMessageItem['kind'] =
          payload.type === 'image' || payload.type === 'audio' ? payload.type : 'message';

        if (activeFriendIdRef.current === peerFriendId) {
          setActiveFriendChat((prev) => {
            if (!prev || prev.friend.friendId !== peerFriendId) return prev;
            return {
              ...prev,
              typing: isSelf ? prev.typing : false,
              messages: [
                ...prev.messages,
                {
                  id: payload.messageId,
                  roomId: payload.roomId,
                  senderSessionId: payload.senderSessionId,
                  senderName: payload.senderName,
                  content: payload.content,
                  createdAt: payload.createdAt,
                  isSelf,
                  kind,
                  viewOnce: Boolean(payload.viewOnce),
                  mediaExpired: false,
                  temporary: Boolean(payload.temporary),
                },
              ],
            };
          });
        } else if (!isSelf) {
          setUnreadFriendCounts((prev) => ({
            ...prev,
            [peerFriendId]: (prev[peerFriendId] || 0) + 1,
          }));
        }
      }
    );

    socket.on(
      'friend:typing',
      (payload: { friendId: string; roomId: string; isTyping: boolean }) => {
        if (payload?.friendId !== activeFriendIdRef.current) return;
        setActiveFriendChat((prev) =>
          prev && prev.friend.friendId === payload.friendId
            ? { ...prev, typing: Boolean(payload.isTyping) }
            : prev
        );
      }
    );

    socket.on(
      'friend:incognito',
      (payload: {
        roomId: string;
        enabled: boolean;
        changedByFriendId: string;
      }) => {
        if (!payload?.roomId || typeof payload.enabled !== 'boolean') return;
        setActiveFriendChat((prev) => {
          if (!prev || prev.roomId !== payload.roomId) return prev;
          return {
            ...prev,
            incognito: payload.enabled,
            messages: payload.enabled
              ? prev.messages
              : prev.messages.filter((message) => !message.temporary),
          };
        });
      }
    );

    socket.on(
      'friend:image_viewed',
      (payload: { roomId: string; messageId: string; viewerSessionId: string }) => {
        setActiveFriendChat((prev) => {
          if (!prev || prev.roomId !== payload.roomId) return prev;
          return {
            ...prev,
            messages: prev.messages.map((message) =>
              message.id === payload.messageId
                ? {
                    ...message,
                    content:
                      payload.viewerSessionId === friendIdRef.current
                        ? message.content
                        : '',
                    mediaExpired: true,
                  }
                : message
            ),
          };
        });
      }
    );

    socket.on('friend:removed', (payload: { friendId?: string }) => {
      if (!payload?.friendId) return;
      setUnreadFriendCounts((prev) => {
        if (!(payload.friendId! in prev)) return prev;
        const next = { ...prev };
        delete next[payload.friendId!];
        return next;
      });
      if (activeFriendIdRef.current === payload.friendId) {
        activeFriendIdRef.current = null;
        setActiveFriendChat(null);
      }
    });

    socket.on('queue:searching', (payload: { queuedAt?: number }) => {
      activeRoomRef.current = false;
      activeRoomIdRef.current = null;
      setPhase('searching');
      setRoomId(null);
      setPartner(null);
      setPartnerFriendStatus('none');
      setPartnerFriendRequestId(null);
      setSharedInterests([]);
      setPartnerTyping(false);
      setEndedNotice(null);
      setQueuedAt(payload?.queuedAt ?? Date.now());
    });

    socket.on(
      'chat:matched',
      (payload: {
        roomId: string;
        partner: PartnerInfo;
        sharedInterests: string[];
        matchedAt: number;
        partnerFriendStatus?: PartnerFriendStatus;
        partnerFriendRequestId?: string | null;
      }) => {
        activeRoomRef.current = true;
        activeRoomIdRef.current = payload.roomId;
        seenMessageIdsRef.current.clear();
        setPhase('matched');
        setRoomId(payload.roomId);
        setPartner({ ...payload.partner, online: true });
        setSharedInterests(payload.sharedInterests ?? []);
        setPartnerTyping(false);
        setEndedNotice(null);
        setRateLimitNotice(null);
        setQueuedAt(null);
        setIncognito(false);
        setIncognitoChangedByPartner(false);
        setPartnerFriendStatus(payload.partnerFriendStatus || 'none');
        setPartnerFriendRequestId(payload.partnerFriendRequestId || null);

        const introText =
          payload.sharedInterests && payload.sharedInterests.length > 0
            ? `Connected with ${payload.partner.username}. Shared interests: ${payload.sharedInterests.join(', ')}.`
            : `Connected with ${payload.partner.username}. Say hello!`;

        setMessages([
          {
            id: `sys-match-${payload.roomId}`,
            roomId: payload.roomId,
            senderSessionId: 'system',
            senderName: 'System',
            content: introText,
            createdAt: new Date(payload.matchedAt || Date.now()).toISOString(),
            isSelf: false,
            kind: 'system',
          },
        ]);
      }
    );

    socket.on(
      'chat:message',
      (payload: {
        messageId: string;
        roomId: string;
        senderSessionId: string;
        senderName: string;
        content: string;
        type?: 'text' | 'image' | 'audio';
        viewOnce?: boolean;
        createdAt: string;
      }) => {
        if (!payload?.messageId || seenMessageIdsRef.current.has(payload.messageId)) {
          return;
        }
        seenMessageIdsRef.current.add(payload.messageId);
        setPartnerTyping(false);

        setMessages((prev) => [
          ...prev,
          {
            id: payload.messageId,
            roomId: payload.roomId,
            senderSessionId: payload.senderSessionId,
            senderName: payload.senderName,
            content: payload.content,
            createdAt: payload.createdAt,
            isSelf: payload.senderSessionId === sessionIdRef.current,
            kind:
              payload.type === 'image' || payload.type === 'audio'
                ? payload.type
                : 'message',
            viewOnce: Boolean(payload.viewOnce),
            mediaExpired: false,
          },
        ]);
      }
    );

    socket.on(
      'chat:incognito',
      (payload: {
        roomId?: string;
        enabled?: boolean;
        changedBy?: string;
        clearMessages?: boolean;
      }) => {
        const enabled = Boolean(payload?.enabled);
        setIncognito(enabled);
        setIncognitoChangedByPartner(
          enabled &&
            Boolean(payload?.changedBy) &&
            payload?.changedBy !== sessionIdRef.current
        );
        if (payload?.clearMessages) {
          seenMessageIdsRef.current.clear();
          setMessages([
            {
              id: `sys-incognito-ended-${payload.roomId || Date.now()}`,
              roomId: payload.roomId || '',
              senderSessionId: 'system',
              senderName: 'System',
              content: 'Incognito ended. Previous messages were cleared.',
              createdAt: new Date().toISOString(),
              isSelf: false,
              kind: 'system',
            },
          ]);
        }
      }
    );

    socket.on(
      'chat:image_viewed',
      (payload: { messageId: string; viewerSessionId: string }) => {
        setMessages((prev) =>
          prev.map((message) =>
            message.id === payload.messageId
              ? {
                  ...message,
                  content:
                    payload.viewerSessionId === sessionIdRef.current
                      ? message.content
                      : '',
                  mediaExpired: true,
                }
              : message
          )
        );
      }
    );

    socket.on('chat:typing', (payload: { roomId: string; isTyping: boolean }) => {
      setPartnerTyping(Boolean(payload?.isTyping));
    });

    socket.on('chat:partner_status', (payload: { roomId: string; online: boolean }) => {
      setPartner((prev) => (prev ? { ...prev, online: Boolean(payload?.online) } : prev));
    });

    socket.on('chat:partner_left', (payload: { roomId: string; reason: string }) => {
      setPhase('ended');
      setPartnerTyping(false);
      setPartner((prev) => (prev ? { ...prev, online: false } : prev));

      const notice =
        payload?.reason === 'next'
          ? 'Stranger skipped to someone new.'
          : payload?.reason === 'disconnect'
            ? 'Stranger went offline.'
            : 'Stranger ended the conversation.';

      setEndedNotice(notice);
      activeRoomRef.current = false;
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-left-${Date.now()}`,
          roomId: payload.roomId,
          senderSessionId: 'system',
          senderName: 'System',
          content: notice,
          createdAt: new Date().toISOString(),
          isSelf: false,
          kind: 'system',
        },
      ]);
    });

    socket.on('chat:rate_limited', (payload: { message?: string; retryAfterMs?: number }) => {
      const msg = payload?.message || 'Please wait a moment before sending another message.';
      setRateLimitNotice(msg);
      window.setTimeout(() => {
        setRateLimitNotice((curr) => (curr === msg ? null : curr));
      }, Math.min(5000, Math.max(2000, payload?.retryAfterMs ?? 2500)));
    });

    socket.on('chat:error', (payload: { message?: string }) => {
      if (payload?.message) {
        setErrorNotice(payload.message);
      }
    });

    const refreshPrimaryLease = () => {
      if (!ownsPrimaryLease || friendIdRef.current !== initialFriendId) return;
      try {
        window.localStorage.setItem(
          FRIEND_LEASE_KEY,
          JSON.stringify({
            tabId: friendTabId,
            friendId: friendIdRef.current,
            updatedAt: Date.now(),
          })
        );
      } catch {
        // Ignore storage errors
      }
    };
    const releasePrimaryLease = () => {
      if (!ownsPrimaryLease) return;
      try {
        const raw = window.localStorage.getItem(FRIEND_LEASE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as { tabId?: string };
        if (parsed?.tabId === friendTabId) {
          window.localStorage.removeItem(FRIEND_LEASE_KEY);
        }
      } catch {
        // Ignore storage errors
      }
    };
    refreshPrimaryLease();
    const leaseTimer = ownsPrimaryLease
      ? window.setInterval(refreshPrimaryLease, 5000)
      : null;
    if (ownsPrimaryLease) {
      window.addEventListener('pagehide', releasePrimaryLease);
      window.addEventListener('beforeunload', releasePrimaryLease);
    }

    return () => {
      if (leaseTimer !== null) {
        window.clearInterval(leaseTimer);
      }
      if (ownsPrimaryLease) {
        window.removeEventListener('pagehide', releasePrimaryLease);
        window.removeEventListener('beforeunload', releasePrimaryLease);
        releasePrimaryLease();
      }
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
      }
      if (friendTypingTimeoutRef.current) {
        window.clearTimeout(friendTypingTimeoutRef.current);
      }
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyResumedRoom, friendTabId, initialFriendId, ownsPrimaryLease]);

  const startSearching = useCallback(
    (input: Omit<UserSessionProfile, 'sessionId'>): Promise<{ ok: boolean; error?: string }> => {
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) {
          resolve({ ok: false, error: 'Connection is still initializing.' });
          return;
        }
        setErrorNotice(null);
        setRateLimitNotice(null);
        setMessages([]);
        setEndedNotice(null);

        const nextProfile: UserSessionProfile = {
          sessionId,
          ...input,
        };
        activeRoomRef.current = false;
        setProfile(nextProfile);

        socket.emit(
          'queue:join',
          { ...nextProfile, friendId: friendIdRef.current },
          (ack: {
            ok?: boolean;
            session?: { friendId?: string };
            blockedUsers?: BlockedUser[];
            error?: string;
          }) => {
            if (ack?.ok) {
              setBlockedUsers(Array.isArray(ack.blockedUsers) ? ack.blockedUsers : []);
              if (ack.session?.friendId && ack.session.friendId !== friendIdRef.current) {
                friendIdRef.current = ack.session.friendId;
                setFriendId(ack.session.friendId);
                try {
                  window.sessionStorage.setItem(FRIEND_ID_KEY, ack.session.friendId);
                } catch {
                  // Ignore storage write errors
                }
              }
              resolve({ ok: true });
            } else {
              const errMsg = ack?.error || 'Could not start matchmaking.';
              setErrorNotice(errMsg);
              resolve({ ok: false, error: errMsg });
            }
          }
        );
      });
    },
    [sessionId]
  );

  const updateProfile = useCallback(
    (
      input: Omit<UserSessionProfile, 'sessionId'>
    ): Promise<{ ok: boolean; error?: string; suggestions?: string[] }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          resolve({ ok: false, error: 'Connection is unavailable. Please try again.' });
          return;
        }

        socket.timeout(5000).emit(
          'session:update_profile',
          input,
          (
            timeoutError: Error | null,
            ack: { ok?: boolean; error?: string; suggestions?: string[] }
          ) => {
            if (timeoutError) {
              resolve({ ok: false, error: 'Saving your profile timed out. Please try again.' });
              return;
            }
            if (!ack?.ok) {
              resolve({
                ok: false,
                error: ack?.error || 'Could not save your profile.',
                suggestions: ack?.suggestions,
              });
              return;
            }

            setProfile((current) => (current ? { ...current, ...input } : current));
            resolve({ ok: true });
          }
        );
      }),
    []
  );

  const resumeSession = useCallback(
    (
      savedProfile: Omit<UserSessionProfile, 'sessionId'>
    ): Promise<{ ok: boolean; error?: string; noActiveConversation?: boolean }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        setProfile({ sessionId, ...savedProfile });
        if (!socket) {
          resolve({ ok: false, error: 'Connection is still initializing.' });
          return;
        }
        socket.timeout(5000).emit(
          'session:resume',
          { sessionId },
          (
            timeoutError: Error | null,
            ack: { ok?: boolean; error?: string; room?: ResumedRoomSnapshot }
          ) => {
            if (!timeoutError && ack?.ok && ack.room) {
              applyResumedRoom(ack.room);
              resolve({ ok: true });
              return;
            }
            activeRoomRef.current = false;
            activeRoomIdRef.current = null;
            setPhase('idle');
            setRoomId(null);
            setPartner(null);
            setPartnerFriendStatus('none');
            setPartnerFriendRequestId(null);
            setMessages([]);
            setIncognito(false);
            setIncognitoChangedByPartner(false);
            resolve({
              ok: false,
              noActiveConversation:
                !timeoutError &&
                ack?.error === 'There is no active conversation to resume.',
              error: timeoutError
                ? 'Could not reconnect to the previous conversation.'
                : ack?.error || 'There is no active conversation to resume.',
            });
          }
        );
      }),
    [applyResumedRoom, sessionId]
  );

  const cancelSearching = useCallback(() => {
    activeRoomRef.current = false;
    activeRoomIdRef.current = null;
    socketRef.current?.emit('queue:leave');
    setPhase('idle');
    setQueuedAt(null);
  }, []);

  const sendMessage = useCallback(
    (content: string): Promise<{ ok: boolean; error?: string }> => {
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !roomId) {
          resolve({ ok: false, error: 'No active chat room.' });
          return;
        }

        const clientMsgId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        socket.emit(
          'chat:message',
          { roomId, content, clientMsgId },
          (ack: { ok?: boolean; error?: string }) => {
            if (ack?.ok) {
              setErrorNotice(null);
              resolve({ ok: true });
            } else {
              resolve({ ok: false, error: ack?.error });
            }
          }
        );
      });
    },
    [roomId]
  );

  const sendMedia = useCallback(
    (
      type: 'image' | 'audio',
      content: string
    ): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !roomId) {
          resolve({ ok: false, error: 'No active chat room.' });
          return;
        }
        socket.emit(
          'chat:message',
          { roomId, type, content, viewOnce: type === 'image' },
          (ack: { ok?: boolean; error?: string }) => {
            if (ack?.ok) {
              resolve({ ok: true });
            } else {
              resolve({ ok: false, error: ack?.error || 'Could not send attachment.' });
            }
          }
        );
      }),
    [roomId]
  );

  const setIncognitoMode = useCallback(
    (enabled: boolean): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !roomId) {
          resolve({ ok: false, error: 'No active chat room.' });
          return;
        }
        socket.timeout(10000).emit(
          'chat:incognito',
          { enabled },
          (timeoutError: Error | null, ack: { ok?: boolean; error?: string }) => {
            if (!timeoutError && ack?.ok) {
              resolve({ ok: true });
            } else {
              const error = timeoutError
                ? 'Incognito mode did not respond. Please try again.'
                : ack?.error || 'Could not change incognito mode.';
              resolve({ ok: false, error });
            }
          }
        );
      }),
    [roomId]
  );

  const sendFriendRequest = useCallback(
    (
      targetFriendId?: string
    ): Promise<{ ok: boolean; error?: string; status?: FriendLookupStatus }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) {
          resolve({ ok: false, error: 'Connection is unavailable.' });
          return;
        }
        socket.timeout(8000).emit(
          'friend:request',
          targetFriendId ? { targetFriendId } : {},
          (
            timeoutError: Error | null,
            ack: { ok?: boolean; error?: string; status?: FriendLookupStatus }
          ) => {
            if (!timeoutError && ack?.ok) {
              resolve({ ok: true, status: ack.status });
            } else {
              resolve({
                ok: false,
                error: timeoutError
                  ? 'Friend request did not respond. Please try again.'
                  : ack?.error || 'Could not send friend request.',
              });
            }
          }
        );
      }),
    []
  );

  const registerSession = useCallback(
    (
      input: Omit<UserSessionProfile, 'sessionId'>
    ): Promise<{ ok: boolean; error?: string; suggestions?: string[] }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          const error = 'Connection is unavailable. Please try again.';
          setErrorNotice(error);
          resolve({ ok: false, error });
          return;
        }
        socket.timeout(8000).emit(
          'session:register',
          {
            sessionId: sessionIdRef.current,
            friendId: friendIdRef.current,
            ...input,
          },
          (
            timeoutError: Error | null,
            ack: {
              ok?: boolean;
              session?: { friendId?: string };
              error?: string;
              suggestions?: string[];
            }
          ) => {
            if (!timeoutError && ack?.ok) {
              setErrorNotice(null);
              setProfile((current) =>
                current ? { ...current, ...input } : { sessionId, ...input }
              );
              const registeredFriendId = ack.session?.friendId;
              if (registeredFriendId && registeredFriendId !== friendIdRef.current) {
                friendIdRef.current = registeredFriendId;
                setFriendId(registeredFriendId);
                try {
                  window.sessionStorage.setItem(FRIEND_ID_KEY, registeredFriendId);
                } catch {
                  // Ignore storage write errors
                }
              }
              resolve({ ok: true });
            } else {
              const error = timeoutError
                ? 'Profile registration did not respond. Please try again.'
                : ack?.error || 'Could not save your profile.';
              setErrorNotice(error);
              resolve({
                ok: false,
                error,
                suggestions: ack?.suggestions,
              });
            }
          }
        );
      }),
    []
  );

  const lookupFriend = useCallback(
    (query: string): Promise<{
      ok: boolean;
      error?: string;
      result?: FriendLookupResult;
    }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) {
          resolve({ ok: false, error: 'Connection is unavailable.' });
          return;
        }
        const searchTerm = query.trim();
        const lookupPayload = isValidFriendId(searchTerm)
          ? { targetFriendId: searchTerm, targetUsername: searchTerm }
          : { targetUsername: searchTerm };
        socket.timeout(8000).emit(
          'friends:lookup',
          lookupPayload,
          (
            timeoutError: Error | null,
            ack: { ok?: boolean; error?: string; result?: FriendLookupResult }
          ) => {
            if (!timeoutError && ack?.ok && ack.result) {
              resolve({ ok: true, result: ack.result });
            } else {
              resolve({
                ok: false,
                error: timeoutError
                  ? 'Search did not respond. Please try again.'
                  : ack?.error || 'Could not find that user.',
              });
            }
          }
        );
      }),
    []
  );

  const suggestUsernames = useCallback(
    (
      username: string
    ): Promise<{ ok: boolean; suggestions: string[]; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          resolve({
            ok: false,
            suggestions: [],
            error: 'Connect to the chat server to check name availability.',
          });
          return;
        }
        socket.timeout(5000).emit(
          'username:suggestions',
          { username, sessionId: sessionIdRef.current },
          (
            timeoutError: Error | null,
            ack: { ok?: boolean; suggestions?: string[]; error?: string }
          ) => {
            if (!timeoutError && ack?.ok && Array.isArray(ack.suggestions)) {
              resolve({ ok: true, suggestions: ack.suggestions });
            } else {
              resolve({
                ok: false,
                suggestions: [],
                error: timeoutError
                  ? 'Name availability check timed out.'
                  : ack?.error || 'Could not check username suggestions.',
              });
            }
          }
        );
      }),
    []
  );

  const respondToFriendRequest = useCallback(
    (
      requestId: string,
      accept: boolean
    ): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) {
          resolve({ ok: false, error: 'Connection is unavailable.' });
          return;
        }
        socket.timeout(8000).emit(
          'friend:respond',
          { requestId, accept },
          (timeoutError: Error | null, ack: { ok?: boolean; error?: string }) => {
            if (!timeoutError && ack?.ok) {
              resolve({ ok: true });
            } else {
              resolve({
                ok: false,
                error: timeoutError
                  ? 'Friend request response did not complete. Please try again.'
                  : ack?.error || 'Could not update friend request.',
              });
            }
          }
        );
      }),
    []
  );

  const viewImageOnce = useCallback(
    (messageId: string): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !roomId) {
          resolve({ ok: false, error: 'No active chat room.' });
          return;
        }
        socket.emit(
          'chat:image_viewed',
          { roomId, messageId },
          (ack: { ok?: boolean; error?: string }) => {
            if (ack?.ok) {
              resolve({ ok: true });
            } else {
              resolve({ ok: false, error: ack?.error || 'This image is no longer available.' });
            }
          }
        );
      }),
    [roomId]
  );

  const notifyTyping = useCallback(
    (isTyping: boolean) => {
      const socket = socketRef.current;
      if (!socket || !roomId || phase !== 'matched') return;

      socket.emit('chat:typing', { roomId, isTyping });

      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
      }
      if (isTyping) {
        typingTimeoutRef.current = window.setTimeout(() => {
          socket.emit('chat:typing', { roomId, isTyping: false });
        }, 2000);
      }
    },
    [roomId, phase]
  );

  const nextStranger = useCallback(() => {
    const socket = socketRef.current;
    if (!socket) return;
    activeRoomRef.current = false;
    activeRoomIdRef.current = null;
    setMessages([]);
    setEndedNotice(null);
    setPartnerTyping(false);
    socket.emit('chat:next', (ack: { ok?: boolean; error?: string }) => {
      if (ack && !ack.ok && ack.error) {
        setRateLimitNotice(ack.error);
      }
    });
  }, []);

  const endChat = useCallback(() => {
    const socket = socketRef.current;
    if (!socket) return;
    activeRoomRef.current = false;
    const endedIncognito = incognito;
    socket.emit('chat:end', () => {
      setPhase('ended');
      setIncognito(false);
      setIncognitoChangedByPartner(false);
      setPartnerTyping(false);
      setPartner((prev) => (prev ? { ...prev, online: false } : prev));
      setEndedNotice('You ended the conversation.');
      setMessages((prev) => {
        const endedNoticeMessage: ChatMessageItem = {
          id: `sys-self-end-${Date.now()}`,
          roomId: roomId || 'ended',
          senderSessionId: 'system',
          senderName: 'System',
          content: 'You ended the conversation.',
          createdAt: new Date().toISOString(),
          isSelf: false,
          kind: 'system',
        };
        return endedIncognito ? [endedNoticeMessage] : [...prev, endedNoticeMessage];
      });
    });
  }, [roomId, incognito]);

  const submitReportAndBlock = useCallback(
    (payload: ReportPayload): Promise<{ ok: boolean; error?: string }> => {
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) {
          resolve({ ok: false, error: 'Socket unavailable.' });
          return;
        }

        socket.emit(
          'chat:report_block',
          payload,
          (ack: { ok?: boolean; blocked?: boolean; error?: string }) => {
            if (ack?.ok) {
              if (ack.blocked) {
                if (partner) {
                  setBlockedUsers((users) =>
                    users.some((user) => user.sessionId === partner.sessionId)
                      ? users
                      : [...users, { sessionId: partner.sessionId, username: partner.username }]
                  );
                }
              }
              activeRoomRef.current = false;
              setPhase('ended');
              setPartner((prev) => (prev ? { ...prev, online: false } : prev));
              setEndedNotice(
                ack.blocked
                  ? 'Report submitted and user blocked from future matches.'
                  : 'Report submitted.'
              );
              resolve({ ok: true });
            } else {
              resolve({ ok: false, error: ack?.error || 'Could not submit report.' });
            }
          }
        );
      });
    },
    [partner]
  );

  const unblockUser = useCallback(
    (blockedSessionId: string): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          resolve({ ok: false, error: 'Connection is unavailable. Please try again.' });
          return;
        }

        socket.timeout(5000).emit(
          'chat:unblock',
          { sessionId: blockedSessionId },
          (timeoutError: Error | null, ack: { ok?: boolean; error?: string }) => {
            if (timeoutError) {
              resolve({ ok: false, error: 'Unblocking timed out. Please try again.' });
              return;
            }
            if (!ack?.ok) {
              resolve({ ok: false, error: ack?.error || 'Could not unblock user.' });
              return;
            }
            setBlockedUsers((users) =>
              users.filter((user) => user.sessionId !== blockedSessionId)
            );
            resolve({ ok: true });
          }
        );
      }),
    []
  );

  const returnToIdle = useCallback(() => {
    activeRoomRef.current = false;
    activeRoomIdRef.current = null;
    socketRef.current?.emit('queue:leave');
    setPhase('idle');
    setIncognito(false);
    setIncognitoChangedByPartner(false);
    setRoomId(null);
    setPartner(null);
    setPartnerFriendStatus('none');
    setPartnerFriendRequestId(null);
    setMessages([]);
    setEndedNotice(null);
  }, []);

  const openFriendChat = useCallback(
    (targetFriendId: string): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) {
          resolve({ ok: false, error: 'Connection is unavailable.' });
          return;
        }
        socket.timeout(8000).emit(
          'friend:chat_open',
          { targetFriendId },
          (
            timeoutError: Error | null,
            ack: {
              ok?: boolean;
              error?: string;
              roomId?: string;
              incognito?: boolean;
              friend?: FriendContact;
              messages?: Array<{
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
            }
          ) => {
            if (!timeoutError && ack?.ok && ack.roomId && ack.friend) {
              activeFriendIdRef.current = ack.friend.friendId;
              seenFriendMsgIdsRef.current.clear();
              const mapped: ChatMessageItem[] = (ack.messages ?? []).map((msg) => {
                seenFriendMsgIdsRef.current.add(msg.messageId);
                return {
                  id: msg.messageId,
                  roomId: msg.roomId,
                  senderSessionId: msg.senderSessionId,
                  senderName: msg.senderName,
                  content: msg.content,
                  createdAt: msg.createdAt,
                  isSelf: msg.senderSessionId === friendIdRef.current,
                  kind: msg.type === 'text' ? 'message' : msg.type,
                  viewOnce: msg.viewOnce,
                  mediaExpired: msg.mediaExpired,
                  temporary: false,
                };
              });
              setActiveFriendChat({
                friend: ack.friend,
                roomId: ack.roomId,
                messages: mapped,
                typing: false,
                incognito: Boolean(ack.incognito),
              });
              setUnreadFriendCounts((prev) => {
                if (!(targetFriendId in prev)) return prev;
                const next = { ...prev };
                delete next[targetFriendId];
                return next;
              });
              resolve({ ok: true });
            } else {
              resolve({
                ok: false,
                error: timeoutError
                  ? 'Friend chat did not respond. Please try again.'
                  : ack?.error || 'Could not open friend chat.',
              });
            }
          }
        );
      }),
    []
  );

  const closeFriendChat = useCallback(() => {
    activeFriendIdRef.current = null;
    setActiveFriendChat(null);
  }, []);

  const setFriendIncognitoMode = useCallback(
    (enabled: boolean): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        const targetFriendId = activeFriendIdRef.current;
        if (!socket || !targetFriendId) {
          resolve({ ok: false, error: 'Select a friend conversation first.' });
          return;
        }
        socket.timeout(8000).emit(
          'friend:incognito',
          { targetFriendId, enabled },
          (timeoutError: Error | null, ack: { ok?: boolean; error?: string }) => {
            if (!timeoutError && ack?.ok) {
              resolve({ ok: true });
            } else {
              resolve({
                ok: false,
                error: timeoutError
                  ? 'Incognito mode did not respond. Please try again.'
                  : ack?.error || 'Could not change Incognito mode.',
              });
            }
          }
        );
      }),
    []
  );

  const sendFriendMessage = useCallback(
    (content: string): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        const targetFriendId = activeFriendIdRef.current;
        if (!socket || !targetFriendId) {
          resolve({ ok: false, error: 'Select a friend first.' });
          return;
        }
        socket.emit(
          'friend:message',
          { targetFriendId, content, type: 'text' },
          (ack: { ok?: boolean; error?: string }) => {
            if (ack?.ok) resolve({ ok: true });
            else resolve({ ok: false, error: ack?.error || 'Could not send message.' });
          }
        );
      }),
    []
  );

  const sendFriendMedia = useCallback(
    (
      type: 'image' | 'audio',
      content: string
    ): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        const targetFriendId = activeFriendIdRef.current;
        if (!socket || !targetFriendId) {
          resolve({ ok: false, error: 'Select a friend first.' });
          return;
        }
        socket.emit(
          'friend:message',
          { targetFriendId, type, content, viewOnce: type === 'image' },
          (ack: { ok?: boolean; error?: string }) => {
            if (ack?.ok) resolve({ ok: true });
            else resolve({ ok: false, error: ack?.error || 'Could not send attachment.' });
          }
        );
      }),
    []
  );

  const notifyFriendTyping = useCallback((isTyping: boolean) => {
    const socket = socketRef.current;
    const targetFriendId = activeFriendIdRef.current;
    if (!socket || !targetFriendId) return;
    socket.emit('friend:typing', { targetFriendId, isTyping });
    if (friendTypingTimeoutRef.current) {
      window.clearTimeout(friendTypingTimeoutRef.current);
    }
    if (isTyping) {
      friendTypingTimeoutRef.current = window.setTimeout(() => {
        socket.emit('friend:typing', { targetFriendId, isTyping: false });
      }, 2000);
    }
  }, []);

  const viewFriendImageOnce = useCallback(
    (messageId: string): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        const targetFriendId = activeFriendIdRef.current;
        if (!socket || !targetFriendId) {
          resolve({ ok: false, error: 'No active friend conversation.' });
          return;
        }
        socket.emit(
          'friend:image_viewed',
          { targetFriendId, messageId },
          (ack: { ok?: boolean; error?: string }) => {
            if (ack?.ok) resolve({ ok: true });
            else resolve({ ok: false, error: ack?.error || 'This image is no longer available.' });
          }
        );
      }),
    []
  );

  const removeFriend = useCallback(
    (targetFriendId: string): Promise<{ ok: boolean; error?: string }> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket) {
          resolve({ ok: false, error: 'Connection is unavailable.' });
          return;
        }
        socket.timeout(8000).emit(
          'friend:remove',
          { targetFriendId },
          (timeoutError: Error | null, ack: { ok?: boolean; error?: string }) => {
            if (!timeoutError && ack?.ok) {
              resolve({ ok: true });
            } else {
              resolve({
                ok: false,
                error: timeoutError
                  ? 'Could not remove friend right now.'
                  : ack?.error || 'Could not remove friend.',
              });
            }
          }
        );
      }),
    []
  );

  return {
    sessionId,
    friendId,
    connected,
    phase,
    profile,
    stats,
    roomId,
    partner,
    sharedInterests,
    messages,
    partnerTyping,
    incognito,
    incognitoChangedByPartner,
    friendsState,
    friendsStateLoaded,
    partnerFriendStatus,
    partnerFriendRequestId,
    activeFriendChat,
    unreadFriendCounts,
    queuedAt,
    endedNotice,
    rateLimitNotice,
    errorNotice,
    blockedCount: blockedUsers.length,
    blockedUsers,
    unblockUser,
    startSearching,
    registerSession,
    lookupFriend,
    suggestUsernames,
    updateProfile,
    resumeSession,
    cancelSearching,
    sendMessage,
    sendMedia,
    setIncognitoMode,
    sendFriendRequest,
    respondToFriendRequest,
    viewImageOnce,
    notifyTyping,
    nextStranger,
    endChat,
    submitReportAndBlock,
    returnToIdle,
    openFriendChat,
    closeFriendChat,
    setFriendIncognitoMode,
    sendFriendMessage,
    sendFriendMedia,
    notifyFriendTyping,
    viewFriendImageOnce,
    removeFriend,
    clearError: () => setErrorNotice(null),
  };
}
