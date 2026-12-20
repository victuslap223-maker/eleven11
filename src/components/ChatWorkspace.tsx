import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Search,
  ShieldAlert,
  SkipForward,
  Sun,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ChatMessageItem,
  ChatPhase,
  FriendLookupResult,
  FriendLookupStatus,
  FriendsState,
  FriendThreadState,
  LiveStats,
  PartnerInfo,
  PartnerFriendStatus,
  BlockedUser,
  ReportPayload,
  UserSessionProfile,
} from '../types/chat';
import type { ThemeMode } from '../hooks/useTheme';
import { ElevnMark } from './ElevnMark';
import { FriendSearchPage } from './FriendSearchPage';
import { FriendsHub } from './FriendsHub';
import { FriendsPanel } from './FriendsPanel';
import { MessageComposer } from './MessageComposer';
import { MessageStream } from './MessageStream';
import type { AppSection } from './Navbar';
import { ProfileModal } from './ProfileModal';
import { ReportModal } from './ReportModal';

interface ChatWorkspaceProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  connected: boolean;
  phase: ChatPhase;
  profile: UserSessionProfile;
  workspaceRestored: boolean;
  stats: LiveStats;
  roomId: string | null;
  partner: PartnerInfo | null;
  sharedInterests: string[];
  messages: ChatMessageItem[];
  partnerTyping: boolean;
  incognito: boolean;
  incognitoChangedByPartner: boolean;
  friendsState: FriendsState;
  friendsStateLoaded: boolean;
  friendId: string;
  partnerFriendStatus: PartnerFriendStatus;
  partnerFriendRequestId: string | null;
  activeSection: AppSection;
  activeFriendChat: FriendThreadState | null;
  unreadFriendCounts: Record<string, number>;
  queuedAt: number | null;
  endedNotice: string | null;
  rateLimitNotice: string | null;
  errorNotice: string | null;
  blockedCount: number;
  blockedUsers: BlockedUser[];
  onSelectSection: (section: AppSection) => void;
  onOpenFriendChat: (friendId: string) => Promise<{ ok: boolean; error?: string }>;
  onCloseFriendChat: () => void;
  onSendFriendMessage: (content: string) => Promise<{ ok: boolean; error?: string }>;
  onSendFriendMedia: (
    type: 'image' | 'audio',
    content: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onNotifyFriendTyping: (isTyping: boolean) => void;
  onViewFriendImage: (messageId: string) => Promise<{ ok: boolean; error?: string }>;
  onToggleFriendIncognito: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
  onRemoveFriend: (friendId: string) => Promise<{ ok: boolean; error?: string }>;
  onSendMessage: (content: string) => Promise<{ ok: boolean; error?: string }>;
  onSendMedia: (
    type: 'image' | 'audio',
    content: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onToggleIncognito: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
  onSendFriendRequest: (friendId?: string) => Promise<{
    ok: boolean;
    error?: string;
    status?: FriendLookupStatus;
  }>;
  onLookupFriend: (query: string) => Promise<{
    ok: boolean;
    error?: string;
    result?: FriendLookupResult;
  }>;
  onRespondToFriendRequest: (
    requestId: string,
    accept: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  onViewImage: (messageId: string) => Promise<{ ok: boolean; error?: string }>;
  onTyping: (isTyping: boolean) => void;
  onNextStranger: () => void;
  onCancelSearch: () => void;
  onLogout: () => void;
  onUpdateProfile: (
    profile: Omit<UserSessionProfile, 'sessionId'>
  ) => Promise<{ ok: boolean; error?: string }>;
  onReportBlock: (payload: ReportPayload) => Promise<{ ok: boolean; error?: string }>;
  onUnblockUser: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  theme,
  onToggleTheme,
  connected,
  phase,
  profile,
  workspaceRestored,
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
  friendId,
  partnerFriendStatus,
  partnerFriendRequestId,
  activeSection,
  activeFriendChat,
  unreadFriendCounts,
  queuedAt,
  endedNotice,
  rateLimitNotice,
  errorNotice,
  blockedCount,
  blockedUsers,
  onSelectSection,
  onOpenFriendChat,
  onCloseFriendChat,
  onSendFriendMessage,
  onSendFriendMedia,
  onNotifyFriendTyping,
  onViewFriendImage,
  onToggleFriendIncognito,
  onRemoveFriend,
  onSendMessage,
  onSendMedia,
  onToggleIncognito,
  onSendFriendRequest,
  onLookupFriend,
  onRespondToFriendRequest,
  onViewImage,
  onTyping,
  onNextStranger,
  onCancelSearch,
  onLogout,
  onUpdateProfile,
  onReportBlock,
  onUnblockUser,
}) => {
  const [composerError, setComposerError] = useState<string | null>(null);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [incognitoBusy, setIncognitoBusy] = useState(false);
  const [incognitoNoticeDismissed, setIncognitoNoticeDismissed] = useState(false);
  const [mobileChatHeaderCollapsed, setMobileChatHeaderCollapsed] = useState(false);
  const [starterPromptsDismissed, setStarterPromptsDismissed] = useState(false);
  const [confirmSkipOpen, setConfirmSkipOpen] = useState(false);
  const [friendActionBusy, setFriendActionBusy] = useState(false);
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const logoutDialogRef = useRef<HTMLDialogElement | null>(null);
  const skipDialogRef = useRef<HTMLDialogElement | null>(null);
  const [friendNotification, setFriendNotification] = useState<{
    kind: 'request' | 'accepted' | 'sent';
    username: string;
  } | null>(null);
  const [friendNotificationClosing, setFriendNotificationClosing] = useState(false);
  const hasSeenFriendsStateRef = useRef(false);
  const previousFriendsStateRef = useRef(friendsState);

  useEffect(() => {
    setMobileChatHeaderCollapsed(false);
    setStarterPromptsDismissed(false);
  }, [roomId]);

  useEffect(() => {
    if (incognito) setIncognitoNoticeDismissed(false);
  }, [incognito, roomId]);

  useEffect(() => {
    if (messages.some((message) => message.isSelf && message.kind !== 'system')) {
      setStarterPromptsDismissed(true);
    }
  }, [messages]);

  const unreadTotal = Object.values(unreadFriendCounts).reduce((a, b) => a + b, 0);
  const friendsBadgeCount = friendsState.incomingRequests.length + unreadTotal;

  useEffect(() => {
    if (!friendNotification) return;
    setFriendNotificationClosing(false);
    const closeTimer = window.setTimeout(
      () => setFriendNotificationClosing(true),
      2_700
    );
    const removeTimer = window.setTimeout(() => setFriendNotification(null), 3_000);
    return () => {
      window.clearTimeout(closeTimer);
      window.clearTimeout(removeTimer);
    };
  }, [friendNotification]);

  useEffect(() => {
    if (!friendsStateLoaded) return;

    if (!hasSeenFriendsStateRef.current) {
      hasSeenFriendsStateRef.current = true;
      previousFriendsStateRef.current = friendsState;
      return;
    }

    const previousState = previousFriendsStateRef.current;
    previousFriendsStateRef.current = friendsState;

    const newRequest = friendsState.incomingRequests.find(
      (request) =>
        !previousState.incomingRequests.some(
          (previousRequest) => previousRequest.requestId === request.requestId
        )
    );
    if (newRequest) {
      setFriendNotification({ kind: 'request', username: newRequest.username });
      return;
    }

    const newFriend = friendsState.friends.find(
      (friend) =>
        !previousState.friends.some(
          (previousFriend) => previousFriend.friendId === friend.friendId
        )
    );
    if (newFriend) {
      setFriendNotification({ kind: 'accepted', username: newFriend.username });
    }
  }, [friendsState, friendsStateLoaded]);

  useEffect(() => {
    if (!confirmSkipOpen) return;
    const dialog = skipDialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [confirmSkipOpen]);

  useEffect(() => {
    if (!logoutConfirmOpen) return;
    const dialog = logoutDialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [logoutConfirmOpen]);

  useEffect(() => {
    if (phase !== 'searching' || !queuedAt) {
      setWaitSeconds(0);
      return;
    }
    const updateElapsed = () => {
      setWaitSeconds(Math.max(0, Math.floor((Date.now() - queuedAt) / 1000)));
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [phase, queuedAt]);

  const handleIncognitoToggle = async () => {
    if (incognitoBusy) return;
    setIncognitoBusy(true);
    const result = await onToggleIncognito(!incognito);
    setIncognitoBusy(false);
    if (!result.ok) setComposerError(result.error || 'Could not change incognito mode.');
    else setComposerError(null);
  };

  const handleFriendAction = async () => {
    if (friendActionBusy) return;
    setFriendActionBusy(true);
    if (partnerFriendStatus === 'incoming' && partnerFriendRequestId) {
      const result = await onRespondToFriendRequest(partnerFriendRequestId, true);
      setFriendActionBusy(false);
      if (!result.ok) setComposerError(result.error || 'Could not update friend request.');
      else setComposerError(null);
      return;
    }

    const result = await onSendFriendRequest();
    setFriendActionBusy(false);
    if (!result.ok) setComposerError(result.error || 'Could not update friend request.');
    else {
      setComposerError(null);
      if (result.status === 'outgoing' && partner) {
        setFriendNotification({ kind: 'sent', username: partner.username });
      }
    }
  };

  const handleViewImage = async (message: ChatMessageItem) => {
    if (!message.content || message.mediaExpired) return;
    const result = await onViewImage(message.id);
    if (result.ok) setViewingImage(message.content);
    else setComposerError(result.error || 'This image is no longer available.');
  };

  const handleSelectSidebarFriend = (friendId: string) => {
    setMobileDrawerOpen(false);
    onSelectSection('friends');
    void onOpenFriendChat(friendId);
  };

  const handleViewFriendRequest = () => {
    setFriendNotification(null);
    setMobileDrawerOpen(false);
    onSelectSection('friends');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-5">
      <div className="space-y-6">
        {/* Session Profile */}
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Your Session
            </h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="text-xs font-medium text-orange-700 hover:underline dark:text-orange-300 cursor-pointer"
              >
                Edit profile
              </button>
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
              >
                Log out
              </button>
            </div>
          </div>
          <div className="mt-2.5 rounded-xl border border-zinc-200/90 bg-zinc-50/80 p-3.5 dark:border-zinc-800 dark:bg-black">
            <div className="truncate font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {profile.username}
            </div>
            <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {profile.age != null && <span>Age {profile.age} · </span>}
              <span>{profile.gender === 'unspecified' ? 'Gender hidden' : profile.gender}</span>
            </div>
            <div className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">
              {profile.interests.length > 0
                ? `Topics: ${profile.interests.join(' · ')}`
                : 'No topic filter (random)'}
            </div>
          </div>
        </div>

        {/* Partner Status */}
        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Random Match
          </h2>
          {partner ? (
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false);
                onSelectSection('match');
              }}
              className="mt-2.5 w-full rounded-xl border border-zinc-200/90 bg-zinc-50/80 p-3.5 text-left transition-colors hover:border-zinc-300 dark:border-zinc-800 dark:bg-black dark:hover:border-zinc-700 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {partner.username}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${
                    partner.online
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      partner.online ? 'bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-600'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{partner.online ? 'Online' : 'Offline'}</span>
                </span>
                {partner.age != null && (
                  <span className="shrink-0 rounded-full border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
                    Age {partner.age}
                  </span>
                )}
              </div>
              <div className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                {sharedInterests.length > 0
                  ? `Shared: ${sharedInterests.join(' · ')}`
                  : 'Random global match'}
              </div>
            </button>
          ) : (
            <p className="mt-2.5 text-sm text-zinc-500 dark:text-zinc-400">
              {phase === 'searching'
                ? 'Aligning your 11:11 match...'
                : 'Not currently paired.'}
            </p>
          )}
        </div>

        <FriendsPanel
          friendsState={friendsState}
          maxVisibleFriends={3}
          onShowAllFriends={() => {
            setMobileDrawerOpen(false);
            onSelectSection('friends');
          }}
          activeFriendId={
            activeSection === 'friends' ? activeFriendChat?.friend.friendId || null : null
          }
          unreadFriendCounts={unreadFriendCounts}
          onSelectFriend={handleSelectSidebarFriend}
          onRespondToFriendRequest={onRespondToFriendRequest}
        />

        {/* Live Platform Stats */}
        <div className="border-t border-zinc-200 pt-5 dark:border-zinc-800">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Live Network
          </h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-zinc-600 dark:text-zinc-400">Users online</dt>
              <dd className="font-mono font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
                {stats.onlineCount}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-zinc-600 dark:text-zinc-400">Blocked this session</dt>
              <dd className="font-mono font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
                {blockedCount}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Bottom Privacy & Safety Actions */}
      <div className="space-y-2.5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        {partner && roomId && activeSection === 'match' && (
          <button
            type="button"
            onClick={() => {
              setMobileDrawerOpen(false);
              setReportModalOpen(true);
            }}
            className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50/80 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            <span>Report / Block Stranger</span>
          </button>
        )}
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          Random chats auto-delete after 30 minutes. Friend messages stay in history unless
          Incognito is on.
        </p>
      </div>
    </div>
  );

  return (
    <div
      className={`flex h-screen h-[100dvh] min-w-0 flex-col overflow-hidden bg-[#fffaf1] text-zinc-900 dark:bg-black dark:text-zinc-100 ${
        incognito && activeSection === 'match' ? 'dark incognito-mode' : ''
      }`}
      style={{ height: 'var(--app-height, 100vh)' }}
    >
      {friendNotification && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 top-20 top-[calc(5rem+env(safe-area-inset-top,0px))] z-50 w-[calc(100%-1rem)] max-w-xl -translate-x-1/2 transition-all duration-300 ease-out sm:w-[calc(100%-2rem)] ${
            friendNotificationClosing
              ? 'pointer-events-none -translate-y-2 opacity-0'
              : 'translate-y-0 opacity-100'
          }`}
        >
          <div           className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-white p-3.5 shadow-xl shadow-zinc-950/10 dark:border-emerald-900/70 dark:bg-black dark:shadow-black/40">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
              {friendNotification.kind !== 'accepted' ? (
                <UserPlus className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Check className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {friendNotification.kind === 'request'
                  ? 'New friend request'
                  : friendNotification.kind === 'sent'
                    ? 'Friend request sent'
                    : 'You’re friends now'}
              </p>
              <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-400">
                {friendNotification.kind === 'request'
                  ? `${friendNotification.username} sent you a friend request.`
                  : friendNotification.kind === 'sent'
                    ? `Your request to ${friendNotification.username} was sent.`
                    : `You and ${friendNotification.username} are now friends. Find them in Friends.`}
              </p>
            </div>
            {friendNotification.kind === 'request' && (
              <button
                type="button"
                onClick={handleViewFriendRequest}
                className="min-h-9 shrink-0 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400 cursor-pointer"
              >
                View request
              </button>
            )}
            <button
              type="button"
              onClick={() => setFriendNotification(null)}
              aria-label="Dismiss friend notification"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Compact Top Header */}
      <header className="flex min-h-[calc(3.75rem+env(safe-area-inset-top,0px))] shrink-0 items-center justify-between gap-1.5 border-b border-zinc-200/80 bg-white/95 px-2.5 py-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] backdrop-blur-md dark:border-zinc-800 dark:bg-black/95 sm:h-15 sm:min-h-0 sm:gap-3 sm:px-6 sm:py-0 sm:pt-0">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open session menu"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800 lg:hidden cursor-pointer"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="inline-flex shrink-0 items-center gap-2 font-display text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap">
            <ElevnMark size="sm" />
            <span className="hidden sm:inline">11:11</span>
          </div>
        </div>

        {/* Center Section Switcher */}
        <nav
          aria-label="Workspace sections"
          className="flex shrink-0 items-center rounded-xl border border-zinc-200/90 bg-zinc-100/80 p-0.5 dark:border-zinc-800 dark:bg-black sm:p-1"
        >
          <button
            type="button"
            onClick={() => onSelectSection('match')}
            aria-label="Random Chat"
            className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer sm:min-h-[32px] sm:gap-1.5 sm:px-3 sm:text-xs ${
              activeSection === 'match'
                ? 'bg-white text-zinc-950 shadow-2xs dark:bg-orange-500 dark:text-white'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <span className="sm:hidden">Chat</span>
            <span className="hidden sm:inline">Random Chat</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('friends')}
            className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer sm:min-h-[32px] sm:gap-1.5 sm:px-3 sm:text-xs ${
              activeSection === 'friends'
                ? 'bg-white text-zinc-950 shadow-2xs dark:bg-orange-500 dark:text-white'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Users className="hidden h-3.5 w-3.5 sm:inline" aria-hidden="true" />
            <span>Friends</span>
            {friendsBadgeCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 font-mono text-[10px] font-bold text-white">
                {friendsBadgeCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('search')}
            aria-label="Find friends by username or ID"
            className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer sm:min-h-[32px] sm:gap-1.5 sm:px-3 sm:text-xs ${
              activeSection === 'search'
                ? 'bg-white text-zinc-950 shadow-2xs dark:bg-orange-500 dark:text-white'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Find ID</span>
          </button>
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
          <span
            className={`hidden md:inline-flex items-center gap-1.5 text-xs font-medium ${
              connected
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connected ? 'bg-emerald-500' : 'bg-zinc-500'
              }`}
              aria-hidden="true"
            />
            <span>{connected ? 'Connected' : 'Reconnecting'}</span>
          </span>

          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            aria-label="Log out"
            title="Log out"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-black dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer sm:h-9 sm:w-auto sm:gap-1.5 sm:px-3"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Log out</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            disabled={incognito && activeSection === 'match'}
            title={
              incognito && activeSection === 'match'
                ? 'Dark appearance is enabled during Incognito'
                : undefined
            }
            aria-label={
              incognito && activeSection === 'match'
                ? 'Dark appearance is enabled during Incognito'
                : theme === 'dark'
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
            }
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-800 dark:bg-black dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            {incognito && activeSection === 'match' ? (
              <EyeOff
                className="h-4 w-4 text-orange-600 dark:text-orange-400"
                aria-hidden="true"
              />
            ) : theme === 'dark' ? (
              <Sun className="h-4 w-4 text-orange-300" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-zinc-600" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden w-[290px] shrink-0 overflow-y-auto border-r border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-black lg:block">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/60"
              onClick={() => setMobileDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-black">
              <div className="flex h-15 items-center justify-between border-b border-zinc-200 px-4 dark:border-zinc-800">
                <span className="font-display text-base font-bold">Session & Friends</span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close session menu"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">{sidebarContent}</div>
            </aside>
          </div>
        )}

        {activeSection === 'friends' ? (
          <main className="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-[#fffaf1] dark:bg-black">
            <FriendsHub
              connected={connected}
              friendsState={friendsState}
              activeFriendChat={activeFriendChat}
              unreadFriendCounts={unreadFriendCounts}
              rateLimitNotice={rateLimitNotice}
              errorNotice={errorNotice}
              onOpenFriendChat={onOpenFriendChat}
              onCloseFriendChat={onCloseFriendChat}
              onSendFriendMessage={onSendFriendMessage}
              onSendFriendMedia={onSendFriendMedia}
              onNotifyFriendTyping={onNotifyFriendTyping}
              onViewFriendImage={onViewFriendImage}
              onToggleFriendIncognito={onToggleFriendIncognito}
              onRespondToFriendRequest={onRespondToFriendRequest}
              onRemoveFriend={onRemoveFriend}
              onGoToMatch={() => onSelectSection('match')}
            />
          </main>
        ) : activeSection === 'search' ? (
          <FriendSearchPage
            username={profile.username}
            friendId={friendId}
            profileReady={!workspaceRestored}
            onLookupFriend={onLookupFriend}
            onSendFriendRequest={onSendFriendRequest}
            onRequestSent={(username) => setFriendNotification({ kind: 'sent', username })}
          />
        ) : (
          <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#fffaf1] dark:bg-black">
            {/* Partner & Action Toolbar */}
            <div
              className={`flex flex-col items-stretch gap-2 border-b border-zinc-200/80 bg-white/90 px-3 py-2 backdrop-blur-sm dark:border-zinc-800 dark:bg-black/90 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-3 ${
                mobileChatHeaderCollapsed ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="w-full min-w-0 sm:w-auto">
                {partner ? (
                  <div className="flex items-center gap-2.5">
                    <span className="truncate font-display text-base font-semibold text-zinc-900 dark:text-zinc-50">
                      {partner.username}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${
                        partner.online
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          partner.online
                            ? 'bg-emerald-500'
                            : 'bg-zinc-400 dark:bg-zinc-600'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{partner.online ? 'Online' : 'Offline'}</span>
                    </span>
                  </div>
                ) : (
                  <div className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-50">
                    {phase === 'searching' ? 'Aligning 11:11 match...' : 'Chat idle'}
                  </div>
                )}
                <div className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {sharedInterests.length > 0
                    ? `Shared interests: ${sharedInterests.join(' · ')}`
                    : partner
                      ? 'Random match · Text, images, and voice notes'
                      : `Matching as ${profile.username}`}
                </div>
              </div>

              <div className="flex w-full min-w-0 flex-nowrap items-center justify-between gap-1 sm:w-auto sm:shrink-0 sm:justify-end sm:gap-2">
                {phase === 'matched' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleIncognitoToggle()}
                      disabled={incognitoBusy}
                      aria-pressed={incognito}
                      aria-label={incognito ? 'End Incognito' : 'Turn on Incognito'}
                      title={incognito ? 'End Incognito' : 'Turn on Incognito'}
                      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1 rounded-xl border px-0 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 sm:h-auto sm:w-auto sm:gap-1.5 sm:px-3 ${
                        incognito
                          ? 'border-orange-500/40 bg-orange-950/40 text-orange-200'
                          : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-black dark:text-zinc-200 dark:hover:bg-zinc-900'
                      }`}
                    >
                      {incognito ? (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline">
                        {incognito ? 'End Incognito' : 'Incognito'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleFriendAction()}
                      disabled={
                        friendActionBusy ||
                        partnerFriendStatus === 'accepted' ||
                        partnerFriendStatus === 'outgoing'
                      }
                      aria-label={
                        partnerFriendStatus === 'accepted'
                          ? 'Already friends'
                          : partnerFriendStatus === 'outgoing'
                            ? 'Friend request sent'
                            : partnerFriendStatus === 'incoming'
                              ? 'Accept friend request'
                              : 'Add current stranger as a friend'
                      }
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-0 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap cursor-pointer disabled:cursor-default disabled:opacity-65 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/60 sm:h-auto sm:w-auto sm:gap-1.5 sm:px-3"
                    >
                      {partnerFriendStatus === 'accepted' ? (
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : partnerFriendStatus === 'incoming' ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline">
                        {partnerFriendStatus === 'accepted'
                          ? 'Friends'
                          : partnerFriendStatus === 'outgoing'
                            ? 'Request sent'
                            : partnerFriendStatus === 'incoming'
                              ? 'Accept friend'
                              : 'Add friend'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportModalOpen(true)}
                      aria-label="Report or block stranger"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-0 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-black dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors whitespace-nowrap cursor-pointer sm:h-auto sm:w-auto sm:px-3"
                    >
                      <ShieldAlert
                        className="h-3.5 w-3.5 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                      />
                      <span className="hidden sm:inline">Report</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setMobileChatHeaderCollapsed(true)}
                  aria-label="Hide chat controls"
                  title="Hide chat controls"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-black dark:text-zinc-300 dark:hover:bg-zinc-900 lg:hidden"
                >
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            {mobileChatHeaderCollapsed && (
              <div className="flex min-h-10 items-center justify-between gap-2 border-b border-zinc-200/80 bg-white/90 px-3 dark:border-zinc-800 dark:bg-black/90 lg:hidden">
                <span className="truncate text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {partner?.username || (phase === 'searching' ? 'Searching...' : '11:11 Chat')}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileChatHeaderCollapsed(false)}
                  aria-label="Show chat controls"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
            {incognito && !incognitoNoticeDismissed && (
              <div
                role="status"
                aria-live="polite"
                className="mx-3 mt-2 flex min-w-0 items-center gap-2 rounded-xl border border-orange-500/30 bg-orange-950/35 px-3 py-2 text-orange-100 shadow-xs sm:mx-6 sm:gap-3 sm:px-4"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-500/20 text-orange-300">
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold">
                    {incognitoChangedByPartner
                      ? 'Your chat partner enabled Incognito.'
                      : 'Incognito mode is on.'}
                  </span>
                  <span className="block text-[11px] text-orange-200/80">
                    This conversation is not being saved.
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setIncognitoNoticeDismissed(true)}
                  aria-label="Dismiss Incognito notice"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-orange-200 hover:bg-orange-500/20 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Messages / Queue Viewport */}
            <div
              data-testid="chat-viewport"
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#fff4e5] px-3 py-4 sm:px-6 sm:py-6 dark:bg-black"
            >
              {phase === 'searching' ? (
                <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center text-center animate-elevn-fade-up">
                  <ElevnMark size="lg" searching />
                  <h2 className="mt-6 font-display text-xl font-semibold text-zinc-900 dark:text-zinc-100">
                    Aligning your 11:11 stranger...
                  </h2>
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                    {profile.interests.length > 0
                      ? `Looking for someone into ${profile.interests.join(', ')}`
                      : 'Scanning the global queue for an available partner.'}
                  </p>
                  <div className="mt-4 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                    Waiting: {waitSeconds}s · {stats.onlineCount} online
                  </div>
                  <button
                    type="button"
                    onClick={onCancelSearch}
                    className="mt-6 min-h-[40px] rounded-xl border border-zinc-300 bg-white px-5 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-black dark:text-zinc-200 dark:hover:border-orange-500/60 transition-colors cursor-pointer"
                  >
                    Cancel Search
                  </button>
                </div>
              ) : phase === 'ended' || phase === 'idle' ? (
                <div className="mx-auto flex h-full max-w-md -translate-y-6 flex-col items-center justify-center text-center animate-elevn-fade-up sm:-translate-y-8">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <RefreshCw className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h2 className="mt-5 font-display text-xl font-semibold text-zinc-900 dark:text-zinc-100">
                    {phase === 'ended' ? 'That conversation has ended' : 'Ready when you are'}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {phase === 'ended'
                      ? endedNotice || 'Your stranger has left the chat.'
                      : workspaceRestored
                        ? 'Your previous chat ended when the page refreshed. Start a new search whenever you’re ready.'
                        : 'Search is paused. Your profile is saved for this session.'}
                  </p>
                  <button
                    type="button"
                    onClick={onNextStranger}
                    className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-zinc-900 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>{phase === 'idle' ? 'Start search' : 'Search again'}</span>
                  </button>
                  {phase === 'ended' && partnerFriendStatus === 'accepted' && (
                    <button
                      type="button"
                      onClick={() => onSelectSection('friends')}
                      className="mt-3 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-black dark:text-zinc-200 dark:hover:border-orange-500/60 cursor-pointer"
                    >
                      <Users className="h-4 w-4" aria-hidden="true" />
                      <span>Open Friends</span>
                    </button>
                  )}
                </div>
              ) : (
                <MessageStream
                  messages={messages}
                  partnerName={partner?.username || 'Stranger'}
                  partnerTyping={partnerTyping}
                  emptyTitle="Say hello and start the conversation"
                  emptySubtitle="Choose a starter below or write your own first message."
                  onViewImage={(msg) => void handleViewImage(msg)}
                />
              )}
            </div>

            {/* Alerts / Rate Limit Notice */}
            {(rateLimitNotice || errorNotice || composerError) && (
              <div className="mx-auto w-full max-w-3xl px-4 pb-2 sm:px-6">
                <div
                  role="alert"
                  className="rounded-xl border border-orange-300 bg-orange-50 px-3.5 py-2 text-xs font-medium text-orange-800 dark:border-orange-800/80 dark:bg-orange-950/40 dark:text-orange-200"
                >
                  {composerError || rateLimitNotice || errorNotice}
                </div>
              </div>
            )}

            {/* Bottom Composer */}
            {phase === 'matched' ? (
              <MessageComposer
                placeholder={`Message ${partner?.username || 'stranger'}...`}
                suggestions={
                  !starterPromptsDismissed &&
                  messages.every((message) => message.kind === 'system')
                    ? ['Hi, how are you?', 'Where are you from?']
                    : undefined
                }
                helperHint={
                  incognito
                    ? 'Incognito is on: the server will not retain this conversation.'
                    : undefined
                }
                active={phase === 'matched'}
                autoFocusKey={roomId}
                onSendMessage={onSendMessage}
                onSendMedia={onSendMedia}
                onSkip={() => setConfirmSkipOpen(true)}
                onTyping={onTyping}
                onError={setComposerError}
              />
            ) : null}
          </main>
        )}
      </div>

      <ProfileModal
        isOpen={profileModalOpen}
        initialProfile={profile}
        blockedUsers={blockedUsers}
        onClose={() => setProfileModalOpen(false)}
        onUnblock={onUnblockUser}
        onSave={onUpdateProfile}
      />
      <ReportModal
        isOpen={reportModalOpen}
        partnerName={partner?.username || 'Stranger'}
        onClose={() => setReportModalOpen(false)}
        onSubmit={async ({ reason, details, blockUser }) => {
          if (!partner || !roomId) {
            return { ok: false, error: 'No active partner to report.' };
          }
          return onReportBlock({
            roomId,
            reportedSessionId: partner.sessionId,
            reason,
            details,
            blockUser,
          });
        }}
      />
      {logoutConfirmOpen && (
        <dialog
          ref={logoutDialogRef}
          aria-labelledby="logout-confirm-title"
          onCancel={() => setLogoutConfirmOpen(false)}
          className="fixed inset-0 z-[60] m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-md overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/60 dark:border-zinc-800 dark:bg-black dark:text-zinc-100"
        >
          <div className="p-5 sm:p-6">
            <h2 id="logout-confirm-title" className="font-display text-lg font-bold">
              Are you sure you want to log out?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              You’ll return to the start screen. Any active random chat will end.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="min-h-10 rounded-xl border border-zinc-200 px-4 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Stay here
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirmOpen(false);
                  onLogout();
                }}
                className="min-h-10 rounded-xl bg-[#ed6508] px-4 text-sm font-semibold text-white transition hover:bg-[#cf4d00] dark:bg-[#ff8738] dark:hover:bg-[#ffa45f] cursor-pointer"
              >
                Log out
              </button>
            </div>
          </div>
        </dialog>
      )}
      {confirmSkipOpen && (
        <dialog
          ref={skipDialogRef}
          aria-labelledby="skip-chat-title"
          onCancel={() => setConfirmSkipOpen(false)}
          className="fixed inset-0 z-[60] m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-md overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/60 dark:border-zinc-800 dark:bg-black dark:text-zinc-100"
        >
          <div className="p-5 sm:p-6">
            <h2 id="skip-chat-title" className="font-display text-lg font-bold">
              Skip this chat?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              This conversation will end and you’ll search for another person.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmSkipOpen(false)}
                className="min-h-10 rounded-xl border border-zinc-200 px-4 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Keep chatting
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSkipOpen(false);
                  onNextStranger();
                }}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-orange-600 px-4 text-sm font-semibold text-white transition hover:bg-orange-700 cursor-pointer"
              >
                <SkipForward className="h-4 w-4" aria-hidden="true" />
                Skip
              </button>
            </div>
          </div>
        </dialog>
      )}
      {viewingImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="View-once image"
          onClick={() => setViewingImage(null)}
        >
          <button
            type="button"
            className="absolute right-4 top-4 rounded-lg bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/20 cursor-pointer"
            onClick={() => setViewingImage(null)}
          >
            Close
          </button>
          <img
            src={viewingImage}
            alt="View-once image"
            className="max-h-full max-w-full object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
