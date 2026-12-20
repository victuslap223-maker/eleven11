import type { GenderOption, ReportReason } from '../shared/chatLogic';

export type ChatPhase = 'idle' | 'searching' | 'matched' | 'ended';

export interface LiveStats {
  onlineCount: number;
  searchingCount: number;
  activeRoomsCount: number;
}

export interface PartnerInfo {
  sessionId: string;
  username: string;
  age: number | null;
  gender: GenderOption;
  interests: string[];
  online: boolean;
}

export interface BlockedUser {
  sessionId: string;
  username: string;
}

export interface FriendContact {
  friendId: string;
  username: string;
  online?: boolean;
  lastSeenAt?: string | null;
}

export interface FriendRequestSummary extends FriendContact {
  requestId: string;
}

export type FriendLookupStatus = 'none' | 'incoming' | 'outgoing' | 'accepted';

export interface FriendLookupResult {
  friend: FriendContact;
  status: FriendLookupStatus;
}

export interface FriendsState {
  friends: FriendContact[];
  incomingRequests: FriendRequestSummary[];
  outgoingRequests: FriendRequestSummary[];
}

export type PartnerFriendStatus = 'none' | 'incoming' | 'outgoing' | 'accepted';

export interface FriendThreadState {
  friend: FriendContact;
  roomId: string;
  messages: ChatMessageItem[];
  typing: boolean;
  incognito: boolean;
}

export interface ChatMessageItem {
  id: string;
  roomId: string;
  senderSessionId: string;
  senderName: string;
  content: string;
  createdAt: string;
  isSelf: boolean;
  kind?: 'message' | 'system' | 'image' | 'audio';
  viewOnce?: boolean;
  mediaExpired?: boolean;
  temporary?: boolean;
}

export interface UserSessionProfile {
  sessionId: string;
  username: string;
  age?: number | null;
  gender: GenderOption;
  interests: string[];
}

export interface ReportPayload {
  roomId: string;
  reportedSessionId: string;
  reason: ReportReason;
  details: string;
  blockUser: boolean;
}
