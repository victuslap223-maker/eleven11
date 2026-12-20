import mongoose, { Schema, type Document } from 'mongoose';
import { MESSAGE_TTL_SECONDS } from '../src/shared/chatLogic.ts';

export interface ISession extends Document {
  sessionId: string;
  friendId?: string;
  username: string;
  age: number | null;
  gender: 'unspecified' | 'male' | 'female' | 'non-binary';
  interests: string[];
  status: 'idle' | 'searching' | 'chatting';
  online: boolean;
  lastActiveAt: Date;
  createdAt: Date;
}

const SessionSchema = new Schema<ISession>(
  {
    sessionId: { type: String, required: true, unique: true, index: true },
    friendId: { type: String, index: true },
    username: { type: String, required: true, minlength: 2, maxlength: 24 },
    age: { type: Number, default: null, min: 18, max: 120 },
    gender: {
      type: String,
      enum: ['unspecified', 'male', 'female', 'non-binary'],
      default: 'unspecified',
    },
    interests: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['idle', 'searching', 'chatting'],
      default: 'idle',
    },
    online: { type: Boolean, default: true },
    lastActiveAt: { type: Date, default: Date.now },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Automatically remove stale anonymous sessions after 24 hours of inactivity
SessionSchema.index({ lastActiveAt: 1 }, { expireAfterSeconds: 86400 });
SessionSchema.index(
  { username: 1, lastActiveAt: -1 },
  { collation: { locale: 'en', strength: 2 } }
);

export interface IChatRoom extends Document {
  roomId: string;
  participants: Array<{
    sessionId: string;
    username: string;
    age: number | null;
    gender: string;
    interests: string[];
  }>;
  sharedInterests: string[];
  status: 'active' | 'ended';
  endedReason?: 'ended' | 'next' | 'disconnect' | 'reported';
  createdAt: Date;
  endedAt?: Date;
}

const ChatRoomSchema = new Schema<IChatRoom>(
  {
    roomId: { type: String, required: true, unique: true, index: true },
    participants: [
      {
        sessionId: { type: String, required: true },
        username: { type: String, required: true },
        age: { type: Number, default: null, min: 18, max: 120 },
        gender: { type: String, default: 'unspecified' },
        interests: { type: [String], default: [] },
      },
    ],
    sharedInterests: { type: [String], default: [] },
    status: { type: String, enum: ['active', 'ended'], default: 'active', index: true },
    endedReason: {
      type: String,
      enum: ['ended', 'next', 'disconnect', 'reported'],
    },
    endedAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Auto-delete ended room records after 24 hours
ChatRoomSchema.index({ endedAt: 1 }, { expireAfterSeconds: 86400 });

export interface IMessage extends Document {
  messageId: string;
  roomId: string;
  senderSessionId: string;
  senderName: string;
  content: string;
  type: 'text' | 'image' | 'audio';
  viewOnce: boolean;
  createdAt: Date;
}

const MessageSchema = new Schema<IMessage>({
  messageId: { type: String, required: true, unique: true },
  roomId: { type: String, required: true, index: true },
  senderSessionId: { type: String, required: true },
  senderName: { type: String, required: true },
  content: { type: String, required: true, maxlength: 2_000_000 },
  type: { type: String, enum: ['text', 'image', 'audio'], default: 'text' },
  viewOnce: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, required: true },
});

// Automatic MongoDB TTL deletion of old chat messages after 30 minutes
MessageSchema.index({ createdAt: 1 }, { expireAfterSeconds: MESSAGE_TTL_SECONDS });

export interface IBlock extends Document {
  blockerSessionId: string;
  blockedSessionId: string;
  createdAt: Date;
}

const BlockSchema = new Schema<IBlock>(
  {
    blockerSessionId: { type: String, required: true, index: true },
    blockedSessionId: { type: String, required: true, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

BlockSchema.index({ blockerSessionId: 1, blockedSessionId: 1 }, { unique: true });

export interface IReport extends Document {
  reportId: string;
  roomId: string;
  reporterSessionId: string;
  reportedSessionId: string;
  reason: 'spam' | 'harassment' | 'inappropriate' | 'other';
  details: string;
  createdAt: Date;
}

const ReportSchema = new Schema<IReport>(
  {
    reportId: { type: String, required: true, unique: true },
    roomId: { type: String, required: true, index: true },
    reporterSessionId: { type: String, required: true },
    reportedSessionId: { type: String, required: true },
    reason: {
      type: String,
      enum: ['spam', 'harassment', 'inappropriate', 'other'],
      required: true,
    },
    details: { type: String, default: '', maxlength: 400 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export interface IFriendRequest extends Document {
  pairKey: string;
  requestId: string;
  requesterFriendId: string;
  recipientFriendId: string;
  requesterName: string;
  recipientName: string;
  status: 'pending' | 'accepted' | 'declined';
  respondedAt?: Date | null;
}

const FriendRequestSchema = new Schema<IFriendRequest>(
  {
    pairKey: { type: String, required: true, unique: true, index: true },
    requestId: { type: String, required: true, unique: true },
    requesterFriendId: { type: String, required: true, index: true },
    recipientFriendId: { type: String, required: true, index: true },
    requesterName: { type: String, required: true },
    recipientName: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'declined'],
      required: true,
      default: 'pending',
      index: true,
    },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: true } }
);

export const SessionModel =
  mongoose.models.Session || mongoose.model<ISession>('Session', SessionSchema);

export const ChatRoomModel =
  mongoose.models.ChatRoom || mongoose.model<IChatRoom>('ChatRoom', ChatRoomSchema);

export const MessageModel =
  mongoose.models.Message || mongoose.model<IMessage>('Message', MessageSchema);

const FriendMessageSchema = new Schema<IMessage>({
  messageId: { type: String, required: true, unique: true },
  roomId: { type: String, required: true, index: true },
  senderSessionId: { type: String, required: true },
  senderName: { type: String, required: true },
  content: { type: String, required: true, maxlength: 2_000_000 },
  type: { type: String, enum: ['text', 'image', 'audio'], default: 'text' },
  viewOnce: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, required: true },
});

FriendMessageSchema.index({ roomId: 1, createdAt: 1 });

export const FriendMessageModel =
  mongoose.models.FriendMessage ||
  mongoose.model<IMessage>('FriendMessage', FriendMessageSchema);

export const BlockModel =
  mongoose.models.Block || mongoose.model<IBlock>('Block', BlockSchema);

export const ReportModel =
  mongoose.models.Report || mongoose.model<IReport>('Report', ReportSchema);

export const FriendRequestModel =
  mongoose.models.FriendRequest ||
  mongoose.model<IFriendRequest>('FriendRequest', FriendRequestSchema);
