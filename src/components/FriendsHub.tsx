import React, { useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  MessageSquare,
  Sparkles,
  UserMinus,
  Users,
} from 'lucide-react';
import { formatLastSeen } from '../shared/chatLogic';
import type { ChatMessageItem, FriendsState, FriendThreadState } from '../types/chat';
import { FriendsPanel } from './FriendsPanel';
import { MessageComposer } from './MessageComposer';
import { MessageStream } from './MessageStream';

interface FriendsHubProps {
  connected: boolean;
  friendsState: FriendsState;
  activeFriendChat: FriendThreadState | null;
  unreadFriendCounts: Record<string, number>;
  rateLimitNotice: string | null;
  errorNotice: string | null;
  onOpenFriendChat: (friendId: string) => Promise<{ ok: boolean; error?: string }>;
  onCloseFriendChat: () => void;
  onSendFriendMessage: (content: string) => Promise<{ ok: boolean; error?: string }>;
  onSendFriendMedia: (
    type: 'image' | 'audio',
    content: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onNotifyFriendTyping: (isTyping: boolean) => void;
  onViewFriendImage: (messageId: string) => Promise<{ ok: boolean; error?: string }>;
  onRespondToFriendRequest: (
    requestId: string,
    accept: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  onToggleFriendIncognito: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
  onRemoveFriend: (friendId: string) => Promise<{ ok: boolean; error?: string }>;
  onGoToMatch: () => void;
}

export const FriendsHub: React.FC<FriendsHubProps> = ({
  connected,
  friendsState,
  activeFriendChat,
  unreadFriendCounts,
  rateLimitNotice,
  errorNotice,
  onOpenFriendChat,
  onCloseFriendChat,
  onSendFriendMessage,
  onSendFriendMedia,
  onNotifyFriendTyping,
  onViewFriendImage,
  onRespondToFriendRequest,
  onToggleFriendIncognito,
  onRemoveFriend,
  onGoToMatch,
}) => {
  const [composerError, setComposerError] = useState<string | null>(null);
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);
  const [incognitoBusy, setIncognitoBusy] = useState(false);

  const handleSelectFriend = async (friendId: string) => {
    setComposerError(null);
    const result = await onOpenFriendChat(friendId);
    if (!result.ok) {
      setComposerError(result.error || 'Could not open friend chat.');
    }
  };

  const handleViewImage = async (msg: ChatMessageItem) => {
    if (!msg.content || msg.mediaExpired) return;
    const result = await onViewFriendImage(msg.id);
    if (result.ok) setViewingImage(msg.content);
    else setComposerError(result.error || 'This image is no longer available.');
  };

  const handleRemoveFriend = async () => {
    if (!activeFriendChat || removingBusy) return;
    setRemovingBusy(true);
    const result = await onRemoveFriend(activeFriendChat.friend.friendId);
    setRemovingBusy(false);
    if (!result.ok) {
      setComposerError(result.error || 'Could not remove friend.');
    }
  };

  const handleFriendIncognitoToggle = async (enabled: boolean) => {
    if (incognitoBusy) return;
    setIncognitoBusy(true);
    const result = await onToggleFriendIncognito(enabled);
    setIncognitoBusy(false);
    if (!result.ok) {
      setComposerError(result.error || 'Could not change Incognito mode.');
    } else {
      setComposerError(null);
    }
  };

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-2 py-2 sm:px-6 sm:py-5">
      <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-sm dark:border-zinc-800 dark:bg-black md:min-h-[540px] md:rounded-2xl">
        {/* Left Directory Rail */}
        <aside
          className={`min-h-0 w-full shrink-0 overflow-y-auto border-r border-zinc-200/80 bg-[#fffaf1]/60 p-4 dark:border-zinc-800 dark:bg-black sm:p-5 md:w-80 ${
            activeFriendChat ? 'hidden md:block' : 'block'
          }`}
        >
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
                <Users className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h1 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50">
                  Friends
                </h1>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Direct 1-to-1 messages
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                connected
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-zinc-100 text-zinc-700 dark:bg-black dark:text-zinc-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected ? 'bg-emerald-500' : 'bg-zinc-500'
                }`}
                aria-hidden="true"
              />
              {connected ? 'Live' : 'Syncing'}
            </span>
          </div>

          <FriendsPanel
            friendsState={friendsState}
            activeFriendId={activeFriendChat?.friend.friendId || null}
            unreadFriendCounts={unreadFriendCounts}
            onSelectFriend={(friendId) => void handleSelectFriend(friendId)}
            onRespondToFriendRequest={onRespondToFriendRequest}
          />
        </aside>

        {/* Right Direct Chat Stage */}
        <section
          className={`flex min-h-0 min-w-0 flex-1 flex-col bg-[#fffaf1] dark:bg-black ${
            activeFriendChat ? 'flex' : 'hidden md:flex'
          }`}
        >
          {activeFriendChat ? (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-zinc-200/80 bg-white/95 px-4 py-3.5 backdrop-blur-sm dark:border-zinc-800 dark:bg-black/95 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={onCloseFriendChat}
                    aria-label="Back to friends list"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-100 md:hidden dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-200/90 font-display text-sm font-bold text-zinc-800 dark:bg-black dark:text-zinc-100">
                    {activeFriendChat.friend.username.slice(0, 1).toUpperCase()}
                    <span
                      className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-black ${
                        activeFriendChat.friend.online
                          ? 'bg-emerald-500'
                          : 'bg-zinc-400 dark:bg-zinc-600'
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                      {activeFriendChat.friend.username}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>
                        {activeFriendChat.friend.online
                          ? 'Online now'
                          : activeFriendChat.friend.lastSeenAt
                            ? formatLastSeen(activeFriendChat.friend.lastSeenAt)
                            : 'Offline'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeFriendChat.incognito ? 'Incognito on' : 'Saved chat'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleFriendIncognitoToggle(!activeFriendChat.incognito)}
                    disabled={incognitoBusy}
                    aria-pressed={activeFriendChat.incognito}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer sm:px-3 ${
                      activeFriendChat.incognito
                        ? 'border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-orange-300 dark:hover:bg-orange-950/60'
                        : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-black dark:text-zinc-300 dark:hover:border-orange-500/60'
                    }`}
                  >
                    {activeFriendChat.incognito ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span className="hidden sm:inline">
                      {activeFriendChat.incognito ? 'Incognito on' : 'Incognito'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRemoveFriend()}
                    disabled={removingBusy}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:border-zinc-800 dark:bg-black dark:text-zinc-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/30 dark:hover:text-red-300 transition-colors cursor-pointer sm:px-3"
                  >
                    <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Remove friend</span>
                  </button>
                </div>
              </div>

              {activeFriendChat.incognito && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-200 bg-orange-50 px-3 py-2.5 dark:border-orange-900/60 dark:bg-orange-950/30 sm:gap-3 sm:px-6 sm:py-3"
                >
                  <p className="flex min-w-0 flex-1 items-start gap-2 text-xs leading-relaxed text-orange-900 dark:text-orange-200">
                    <EyeOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      <strong>Incognito is on.</strong> New messages won’t be saved and
                      disappear when you end Incognito. Your saved chat history stays.
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleFriendIncognitoToggle(false)}
                    disabled={incognitoBusy}
                    className="min-h-10 shrink-0 rounded-lg border border-orange-300 bg-white px-3 text-xs font-semibold text-orange-800 transition hover:bg-orange-100 disabled:opacity-50 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200 dark:hover:bg-orange-900/60 cursor-pointer"
                  >
                    End Incognito
                  </button>
                </div>
              )}

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#fff4e5] px-3 py-4 sm:px-6 sm:py-5 dark:bg-black">
                <MessageStream
                  messages={activeFriendChat.messages}
                  partnerName={activeFriendChat.friend.username}
                  partnerTyping={activeFriendChat.typing}
                  emptyTitle={`Say hello to ${activeFriendChat.friend.username}`}
                  emptySubtitle="Messages stay in your history unless you send them while Incognito is on."
                  onViewImage={(msg) => void handleViewImage(msg)}
                />
              </div>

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

              <MessageComposer
                placeholder={`Message ${activeFriendChat.friend.username}...`}
                active={true}
                autoFocusKey={activeFriendChat.roomId}
                onSendMessage={onSendFriendMessage}
                onSendMedia={onSendFriendMedia}
                onTyping={onNotifyFriendTyping}
                onError={setComposerError}
              />
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-200 bg-white text-zinc-700 shadow-xs dark:border-zinc-800 dark:bg-black dark:text-zinc-200">
                <MessageSquare className="h-6 w-6" aria-hidden="true" />
              </span>
              <h2 className="mt-4 font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {friendsState.friends.length > 0
                  ? 'Pick a friend to start chatting'
                  : 'Your Friends space is ready'}
              </h2>
              <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                {friendsState.friends.length > 0
                  ? 'Select anyone from your friends list on the left to open your private 1-to-1 conversation.'
                  : 'Meet someone in Random Chat and tap Add friend. Once they accept, you can message them directly here anytime.'}
              </p>
              {friendsState.friends.length === 0 && (
                <button
                  type="button"
                  onClick={onGoToMatch}
                  className="mt-6 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white transition-colors cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Find someone to meet</span>
                </button>
              )}
            </div>
          )}
        </section>
      </div>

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
