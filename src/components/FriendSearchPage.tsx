import React, { useState } from 'react';
import { Check, Copy, Search, UserPlus } from 'lucide-react';
import type {
  FriendLookupResult,
  FriendLookupStatus,
} from '../types/chat';

interface FriendSearchPageProps {
  username: string;
  friendId: string;
  profileReady: boolean;
  onLookupFriend: (query: string) => Promise<{
    ok: boolean;
    error?: string;
    result?: FriendLookupResult;
  }>;
  onSendFriendRequest: (friendId?: string) => Promise<{
    ok: boolean;
    error?: string;
    status?: FriendLookupStatus;
  }>;
  onRequestSent: (username: string) => void;
}

export const FriendSearchPage: React.FC<FriendSearchPageProps> = ({
  username,
  friendId,
  profileReady,
  onLookupFriend,
  onSendFriendRequest,
  onRequestSent,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [lookupResult, setLookupResult] = useState<FriendLookupResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [requestBusy, setRequestBusy] = useState(false);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

  const handleLookupFriend = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (lookupBusy) return;
    setLookupBusy(true);
    setLookupError(null);
    setLookupResult(null);
    const result = await onLookupFriend(searchQuery.trim());
    setLookupBusy(false);
    if (result.ok && result.result) {
      setLookupResult(result.result);
    } else {
      setLookupError(result.error || 'Could not find that user.');
    }
  };

  const handleSendFriendRequest = async () => {
    if (!lookupResult || requestBusy || lookupResult.status !== 'none') return;
    setRequestBusy(true);
    setLookupError(null);
    const result = await onSendFriendRequest(lookupResult.friend.friendId);
    setRequestBusy(false);
    if (!result.ok) {
      setLookupError(result.error || 'Could not send friend request.');
      return;
    }
    if (result.status === 'outgoing') {
      onRequestSent(lookupResult.friend.username);
    }
    setLookupResult((current) =>
      current ? { ...current, status: result.status || 'outgoing' } : current
    );
  };

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage(`${label} copied`);
    } catch {
      setCopyMessage(`Could not copy ${label.toLowerCase()}`);
    }
  };

  return (
    <main className="flex min-h-0 min-w-0 flex-1 items-start justify-center overflow-y-auto bg-[#f7f5f0] px-4 py-8 dark:bg-zinc-950 sm:items-center sm:px-6 sm:py-10">
      <section className="w-full max-w-2xl rounded-3xl border border-zinc-200 bg-white p-5 shadow-[0_18px_50px_-30px_rgba(24,24,27,0.28)] dark:border-zinc-800 dark:bg-zinc-900 sm:p-8">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
            <Search className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-700 dark:text-orange-300">
              People
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Find a friend
            </h1>
          </div>
        </div>
        <p className="mt-5 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Find someone by their username or friend ID, then send a request to connect.
        </p>

        <form onSubmit={(event) => void handleLookupFriend(event)} className="mt-6">
          <label htmlFor="friend-search" className="mb-2 block text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Username or friend ID
          </label>
          <div className="flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 p-2 focus-within:border-orange-400 dark:border-zinc-700 dark:bg-zinc-950 sm:flex-row">
            <input
              id="friend-search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Enter a username or paste friend ID"
              autoComplete="off"
              disabled={!profileReady}
              className="min-h-11 min-w-0 flex-1 rounded-xl bg-transparent px-3 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100"
            />
            <button
              type="submit"
              disabled={!profileReady || !searchQuery.trim() || lookupBusy}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-orange-500 dark:text-zinc-950 dark:hover:bg-orange-400"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {lookupBusy ? 'Searching...' : 'Search'}
            </button>
          </div>
        </form>
        {!profileReady && (
          <p role="status" className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Restoring your saved profile…
          </p>
        )}

        {lookupError && (
          <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
            {lookupError}
          </p>
        )}

        {lookupResult && (
          <div className="mt-5 rounded-2xl border border-zinc-200 bg-[#faf9f6] p-4 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                  {lookupResult.friend.username}
                </h2>
              </div>
              {lookupResult.friend.online && (
                <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  Online
                </span>
              )}
            </div>
            {lookupResult.status === 'none' ? (
              <button
                type="button"
                onClick={() => void handleSendFriendRequest()}
                disabled={requestBusy}
                className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                {requestBusy ? 'Sending request...' : 'Send friend request'}
              </button>
            ) : (
              <p className="mt-4 flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-300">
                {lookupResult.status === 'accepted' ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Already friends
                  </>
                ) : lookupResult.status === 'outgoing' ? (
                  'Friend request sent'
                ) : (
                  'They already sent you a request. Accept it in Friends.'
                )}
              </p>
            )}
          </div>
        )}

        <div className="mt-7 border-t border-zinc-200 pt-5 dark:border-zinc-800">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Your details
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Share either one so friends can find you.
              </p>
            </div>
            {copyMessage && (
              <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {copyMessage}
              </p>
            )}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 rounded-2xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Username
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                  {username}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(username, 'Username')}
                  aria-label="Copy username"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy
                </button>
              </div>
            </div>
            <div className="min-w-0 rounded-2xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Friend ID
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-700 dark:text-zinc-300">
                  {friendId}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(friendId, 'Friend ID')}
                  aria-label="Copy friend ID"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
