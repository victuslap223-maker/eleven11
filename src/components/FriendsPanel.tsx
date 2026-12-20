import React, { useState } from 'react';
import { Check, MessageSquare, UserPlus, X } from 'lucide-react';
import { formatLastSeen } from '../shared/chatLogic';
import type { FriendsState } from '../types/chat';

interface FriendsPanelProps {
  friendsState: FriendsState;
  activeFriendId?: string | null;
  unreadFriendCounts?: Record<string, number>;
  maxVisibleFriends?: number;
  onSelectFriend?: (friendId: string) => void;
  onShowAllFriends?: () => void;
  onRespondToFriendRequest: (
    requestId: string,
    accept: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const FriendsPanel: React.FC<FriendsPanelProps> = ({
  friendsState,
  activeFriendId,
  unreadFriendCounts = {},
  maxVisibleFriends,
  onSelectFriend,
  onShowAllFriends,
  onRespondToFriendRequest,
}) => {
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const visibleFriends = maxVisibleFriends
    ? friendsState.friends.slice(0, maxVisibleFriends)
    : friendsState.friends;
  const hiddenFriendsCount = friendsState.friends.length - visibleFriends.length;

  const respond = async (requestId: string, accept: boolean) => {
    if (busyRequestId) return;
    setBusyRequestId(requestId);
    setError(null);
    try {
      const result = await onRespondToFriendRequest(requestId, accept);
      if (!result.ok) {
        setError(result.error || 'Could not update friend request.');
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not update friend request.'
      );
    } finally {
      setBusyRequestId(null);
    }
  };

  return (
    <section aria-labelledby="friends-panel-title">
      <div className="flex items-center justify-between">
        <h2
          id="friends-panel-title"
          className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
        >
          Friends
        </h2>
        <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          {friendsState.friends.length}
        </span>
      </div>
      <div className="mt-2.5 space-y-2">
        {error && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        {friendsState.incomingRequests.map((request) => (
          <div
            key={request.requestId}
            className="rounded-xl border border-emerald-200/90 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/25"
          >
            <div className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {request.username}
            </div>
            <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              Sent you a friend request
            </div>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => void respond(request.requestId, true)}
                disabled={busyRequestId !== null}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer sm:min-h-8"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Accept
              </button>
              <button
                type="button"
                onClick={() => void respond(request.requestId, false)}
                disabled={busyRequestId !== null}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-zinc-300 px-2.5 text-xs font-medium text-zinc-700 hover:bg-white disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer sm:min-h-8"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Decline
              </button>
            </div>
          </div>
        ))}
        {visibleFriends.map((friend) => {
          const unread = unreadFriendCounts[friend.friendId] || 0;
          const isSelected = activeFriendId === friend.friendId;
          const initial = friend.username.slice(0, 1).toUpperCase();
          return (
            <button
              key={friend.friendId}
              type="button"
              onClick={() => onSelectFriend?.(friend.friendId)}
              className={`group flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                isSelected
                  ? 'border-zinc-400 bg-zinc-100 shadow-2xs dark:border-orange-500/60 dark:bg-orange-950/40'
                  : 'border-zinc-200/90 bg-zinc-50/70 hover:border-zinc-300 hover:bg-white dark:border-zinc-800 dark:bg-black dark:hover:border-zinc-700 dark:hover:bg-black'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-200/80 font-display text-xs font-bold text-zinc-800 dark:bg-black dark:text-zinc-100">
                  {initial}
                  <span
                    className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-black ${
                      friend.online ? 'bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-600'
                    }`}
                    aria-hidden="true"
                  />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {friend.username}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {friend.online
                      ? 'Online · Click to chat'
                      : `${friend.lastSeenAt ? formatLastSeen(friend.lastSeenAt) : 'Offline'} · Click to message`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {unread > 0 ? (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 font-mono text-[11px] font-bold text-white">
                    {unread}
                  </span>
                ) : (
                  <MessageSquare
                    className="h-3.5 w-3.5 text-zinc-400 opacity-60 transition-opacity group-hover:opacity-100 dark:text-zinc-500"
                    aria-hidden="true"
                  />
                )}
              </div>
            </button>
          );
        })}
        {hiddenFriendsCount > 0 && (
          <button
            type="button"
            onClick={onShowAllFriends}
            className="w-full rounded-lg px-2 py-1.5 text-left text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
          >
            {onShowAllFriends
              ? `See all ${friendsState.friends.length} friends`
              : `${hiddenFriendsCount} older friends hidden`}
          </button>
        )}
        {friendsState.outgoingRequests.map((request) => (
          <div
            key={request.requestId}
            className="flex items-center gap-2 rounded-xl border border-zinc-200/80 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400"
          >
            <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Pending request to {request.username}</span>
          </div>
        ))}
        {friendsState.friends.length === 0 &&
          friendsState.incomingRequests.length === 0 &&
          friendsState.outgoingRequests.length === 0 && (
            <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Add someone you meet in Random Chat to message them anytime here.
            </p>
          )}
      </div>
    </section>
  );
};
