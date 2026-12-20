import React, { useState } from 'react';
import { Check, Copy, Search, UserPlus } from 'lucide-react';
import type {
  FriendLookupResult,
  FriendLookupStatus,
} from '../types/chat';

interface FriendSearchPageProps {
  friendId: string;
  onLookupFriend: (friendId: string) => Promise<{
    ok: boolean;
    error?: string;
    result?: FriendLookupResult;
  }>;
  onSendFriendRequest: (friendId?: string) => Promise<{
    ok: boolean;
    error?: string;
    status?: FriendLookupStatus;
  }>;
}

export const FriendSearchPage: React.FC<FriendSearchPageProps> = ({
  friendId,
  onLookupFriend,
  onSendFriendRequest,
}) => {
  const [friendIdQuery, setFriendIdQuery] = useState('');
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
    const result = await onLookupFriend(friendIdQuery.trim());
    setLookupBusy(false);
    if (result.ok && result.result) {
      setLookupResult(result.result);
    } else {
      setLookupError(result.error || 'Could not find that ID.');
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
    setLookupResult((current) =>
      current ? { ...current, status: result.status || 'outgoing' } : current
    );
  };

  const handleCopyFriendId = async () => {
    try {
      await navigator.clipboard.writeText(friendId);
      setCopyMessage('ID copied');
    } catch {
      setCopyMessage('Could not copy ID');
    }
  };

  return (
    <main className="flex min-h-0 min-w-0 flex-1 items-start justify-center overflow-y-auto bg-[#fffaf1] px-4 py-8 dark:bg-black sm:items-center sm:px-6 sm:py-10">
      <section className="w-full max-w-xl rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-black sm:p-8">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300">
            <Search className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-display text-xl font-bold text-zinc-900 dark:text-zinc-50">
              Find a friend by ID
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
              Enter someone’s friend ID to find them and send a friend request.
            </p>
          </div>
        </div>

        <form onSubmit={(event) => void handleLookupFriend(event)} className="mt-6">
          <label htmlFor="friend-id-search" className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Friend ID
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="friend-id-search"
              value={friendIdQuery}
              onChange={(event) => setFriendIdQuery(event.target.value)}
              placeholder="Paste or type friend ID"
              autoComplete="off"
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-4 font-mono text-sm text-zinc-900 outline-none placeholder:font-sans placeholder:text-zinc-400 focus:border-orange-400 dark:border-zinc-700 dark:bg-black dark:text-zinc-100"
            />
            <button
              type="submit"
              disabled={!friendIdQuery.trim() || lookupBusy}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {lookupBusy ? 'Searching...' : 'Search'}
            </button>
          </div>
        </form>

        {lookupError && (
          <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
            {lookupError}
          </p>
        )}

        {lookupResult && (
          <div className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                  {lookupResult.friend.username}
                </h2>
                <p className="mt-1 break-all font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {lookupResult.friend.friendId}
                </p>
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
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Your friend ID
          </p>
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-zinc-200 bg-white p-2 dark:border-zinc-800 dark:bg-black">
            <span className="min-w-0 flex-1 break-all px-1 font-mono text-xs text-zinc-600 dark:text-zinc-300">
              {friendId}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyFriendId()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy ID
            </button>
          </div>
          {copyMessage && (
            <p role="status" className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              {copyMessage}
            </p>
          )}
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Users active within the past 24 hours can be found by ID.
          </p>
        </div>
      </section>
    </main>
  );
};
