import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Dices,
  EyeOff,
  Mic,
  Moon,
  MessageCircle,
  Plus,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  generateRandomAlias,
  sanitizeInterestTag,
  validateProfileInput,
  type GenderOption,
} from '../shared/chatLogic';
import type { LiveStats, UserSessionProfile } from '../types/chat';
import type { ThemeMode } from '../hooks/useTheme';
import type { AppSection } from './Navbar';
import type { FriendsState } from '../types/chat';
import { ElevnMark } from './ElevnMark';
import type { ReactNode } from 'react';

interface LandingPageProps {
  stats: LiveStats;
  theme: ThemeMode;
  onToggleTheme: () => void;
  initialProfile: Omit<UserSessionProfile, 'sessionId'> | null;
  onStartChat: (
    profile: Omit<UserSessionProfile, 'sessionId'>,
    destination: 'match' | 'friends'
  ) => Promise<{ ok: boolean; error?: string }>;
  friendsState: FriendsState;
  unreadFriendCounts: Record<string, number>;
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onOpenFriendChat: (friendId: string) => void;
  onRespondToFriendRequest: (requestId: string, accept: boolean) => Promise<{ ok: boolean; error?: string }>;
  friendsHubNode: ReactNode;
}

const SUGGESTED_INTERESTS = [
  'music',
  'gaming',
  'coding',
  'movies',
  'books',
  'travel',
  'art',
  'late night',
];

const GENDER_OPTIONS: Array<{ value: GenderOption; label: string }> = [
  { value: 'unspecified', label: 'Hidden' },
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'non-binary', label: 'Non-binary' },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  stats,
  theme,
  onToggleTheme,
  initialProfile,
  onStartChat,
  friendsState,
  unreadFriendCounts,
}) => {
  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const entryDialogRef = useRef<HTMLDialogElement | null>(null);
  const termsDialogRef = useRef<HTMLDialogElement | null>(null);
  const termsCheckboxRef = useRef<HTMLInputElement | null>(null);

  const [username, setUsername] = useState(
    () => initialProfile?.username || generateRandomAlias()
  );
  const [gender, setGender] = useState<GenderOption>(
    initialProfile?.gender || 'unspecified'
  );
  const [interests, setInterests] = useState<string[]>(initialProfile?.interests || []);
  const [interestInput, setInterestInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submittingTarget, setSubmittingTarget] = useState<'match' | 'friends' | null>(
    null
  );
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!showEntryForm) return;
    const dialog = entryDialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    usernameInputRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [showEntryForm]);

  useEffect(() => {
    if (!showTerms) return;
    const dialog = termsDialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [showTerms]);

  const openEntryForm = () => {
    setFormError(null);
    setAcceptedTerms(false);
    setShowEntryForm(true);
  };

  const closeEntryForm = () => {
    if (termsDialogRef.current?.open) termsDialogRef.current.close();
    if (entryDialogRef.current?.open) entryDialogRef.current.close();
    setShowTerms(false);
    setShowEntryForm(false);
    setAcceptedTerms(false);
    setFormError(null);
  };

  const handleAddInterest = (raw: string) => {
    const cleaned = sanitizeInterestTag(raw);
    if (!cleaned) return;
    setInterests((prev) => {
      if (prev.includes(cleaned) || prev.length >= 8) return prev;
      return [...prev, cleaned];
    });
    setInterestInput('');
  };

  const submitEntry = async (destination: 'match' | 'friends') => {
    setFormError(null);
    if (!acceptedTerms) {
      setFormError('Please agree to the Terms & Community Guidelines before continuing.');
      termsCheckboxRef.current?.focus();
      return;
    }

    const check = validateProfileInput({ username, gender, interests });
    if (!check.ok) {
      setFormError(check.error);
      usernameInputRef.current?.focus();
      return;
    }

    setSubmittingTarget(destination);
    const res = await onStartChat(check.data, destination);
    setSubmittingTarget(null);
    if (!res.ok) {
      setFormError(res.error || 'Could not enter elevn11 right now.');
    }
  };

  return (
    <div
      id="top"
      className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#F7F6F2] text-zinc-900 dark:bg-[#0B0F0D] dark:text-zinc-100"
    >
      {/* Subtle Architectural Grid + Neutral Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute inset-0 opacity-[0.38] dark:opacity-[0.16]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(113,113,122,0.22) 1px, transparent 0)',
            backgroundSize: '28px 28px',
          }}
        />
        <div className="absolute -top-40 left-1/3 h-[420px] w-[420px] rounded-full bg-emerald-500/10 blur-3xl animate-elevn-ambient-a" />
        <div className="absolute -bottom-40 right-1/4 h-[380px] w-[380px] rounded-full bg-zinc-400/15 blur-3xl animate-elevn-ambient-b dark:bg-zinc-700/10" />
      </div>

      {/* Minimal Header */}
      <header className="relative z-20 mx-auto flex h-18 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="inline-flex items-center gap-3">
          <ElevnMark size="sm" />
          <div>
            <span className="font-display text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
              elevn11
            </span>
            <span className="ml-2 hidden rounded-md border border-zinc-200 bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-500 sm:inline dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              ephemeral
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden items-center gap-2 rounded-full border border-zinc-200/90 bg-white/85 px-3 py-1.5 text-xs font-medium text-zinc-600 shadow-2xs backdrop-blur-sm sm:inline-flex dark:border-zinc-800 dark:bg-[#111113]/90 dark:text-zinc-400">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
              {stats.onlineCount}
            </span>
            <span>online</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{clockText}</span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-200 bg-white/90 px-3.5 text-xs font-medium text-zinc-700 shadow-2xs backdrop-blur-sm hover:bg-white dark:border-zinc-800 dark:bg-[#141416] dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-zinc-700" aria-hidden="true" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Entry Stage */}
      <main className="relative z-10 flex flex-1 items-start lg:items-center">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:py-14">
          <div className="grid grid-cols-1 items-center gap-8 sm:gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Editorial & Signal Showcase */}
            <div className="lg:col-span-6 space-y-6 animate-elevn-fade-up">
              <h1
                className="font-display font-extrabold tracking-tight text-zinc-950 dark:text-white"
                style={{
                  fontSize: 'clamp(2.25rem, 6vw, 4rem)',
                  lineHeight: 1.06,
                  textWrap: 'balance',
                }}
              >
                For the nights
                <br />
                <span className="text-zinc-500 dark:text-zinc-400">you feel like </span>
                <span className="text-emerald-600 dark:text-emerald-400">talking.</span>
              </h1>

              <p className="max-w-lg text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
                No profiles to perfect and no feed to keep up with. Just a simple way to
                meet someone new, or catch up with friends.
              </p>

              <div className="flex flex-col items-stretch gap-3 pt-1 sm:flex-row sm:items-center sm:gap-4">
                <button
                  type="button"
                  onClick={openEntryForm}
                  className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-900/10 transition hover:-translate-y-0.5 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400 sm:w-auto cursor-pointer"
                >
                  <span>Start chatting</span>
                </button>
                <span className="text-center text-xs text-zinc-500 dark:text-zinc-400 sm:text-left">
                  No signup needed · You choose what to share
                </span>
              </div>

              {/* Signal Preview Card */}
              <div className="max-w-md rounded-2xl border border-zinc-200/90 bg-white/90 p-4 shadow-sm backdrop-blur-md dark:border-zinc-800 dark:bg-[#111113]/95">
                <div className="flex justify-center">
                  <ElevnMark size="lg" />
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 dark:border-zinc-800/80 dark:bg-[#161619]">
                    <Clock
                      className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <div className="mt-1.5 text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                      Stranger expiry
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      After 30 minutes
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 dark:border-zinc-800/80 dark:bg-[#161619]">
                    <EyeOff
                      className="h-3.5 w-3.5 text-zinc-700 dark:text-zinc-300"
                      aria-hidden="true"
                    />
                    <div className="mt-1.5 text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                      View-Once
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      & Incognito
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 dark:border-zinc-800/80 dark:bg-[#161619]">
                    <Mic
                      className="h-3.5 w-3.5 text-zinc-700 dark:text-zinc-300"
                      aria-hidden="true"
                    />
                    <div className="mt-1.5 text-[11px] font-semibold text-zinc-900 dark:text-zinc-100">
                      Voice + Text
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      & Friends DMs
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right welcome panel or profile form */}
            {showEntryForm ? (
            <dialog
              ref={entryDialogRef}
              aria-labelledby="entry-dialog-title"
              onCancel={() => {
                setShowEntryForm(false);
                setAcceptedTerms(false);
              }}
              className="fixed inset-0 z-50 m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-3xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/60 backdrop:backdrop-blur-sm dark:border-zinc-800 dark:bg-[#151916] dark:text-zinc-100"
            >
              <div className="animate-elevn-fade-up p-4 sm:p-6">
                <div className="flex items-start justify-between gap-4 border-b border-zinc-200/80 pb-5 dark:border-zinc-800">
                  <div>
                    <h2 id="entry-dialog-title" className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                      Your chat starts here
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                      Choose a temporary name. You can add topics if you like.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeEntryForm}
                    className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitEntry('match');
                  }}
                  className="mt-6 space-y-5"
                  noValidate
                >
                  {/* Alias */}
                  <div>
                    <label
                      htmlFor="username-input"
                      className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                    >
                      Your Alias
                    </label>
                    <div className="relative mt-2">
                      <input
                        ref={usernameInputRef}
                        id="username-input"
                        name="username"
                        type="text"
                        required
                        maxLength={24}
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        placeholder="e.g. LunarEcho11"
                        className="w-full min-h-[48px] rounded-xl border border-zinc-200 bg-zinc-50/70 pl-4 pr-28 py-2.5 text-sm font-medium text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 dark:focus:bg-zinc-900 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setUsername(generateRandomAlias());
                          setFormError(null);
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
                      >
                        <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Shuffle</span>
                      </button>
                    </div>
                  </div>

                  {/* Gender */}
                  <div>
                    <span className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Gender <span className="font-normal normal-case">(optional)</span>
                    </span>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {GENDER_OPTIONS.map((opt) => {
                        const active = gender === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setGender(opt.value)}
                            aria-pressed={active}
                            className={`min-h-[38px] rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                              active
                                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-zinc-700'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interests */}
                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="interest-input"
                        className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                      >
                        Topics <span className="font-normal normal-case">(optional)</span>
                      </label>
                      <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                        {interests.length}/8
                      </span>
                    </div>

                    <div className="mt-2 flex gap-2">
                      <input
                        id="interest-input"
                        type="text"
                        maxLength={24}
                        value={interestInput}
                        onChange={(e) => setInterestInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddInterest(interestInput);
                          }
                        }}
                        placeholder="Add topic (e.g. music)"
                        className="flex-1 min-h-[42px] rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddInterest(interestInput)}
                        disabled={!interestInput.trim() || interests.length >= 8}
                        aria-label="Add interest"
                        className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100 px-3.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-200 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                    </div>

                    {interests.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {interests.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() =>
                              setInterests((prev) => prev.filter((item) => item !== tag))
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 cursor-pointer animate-elevn-fade-up"
                          >
                            <span>{tag}</span>
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {SUGGESTED_INTERESTS.filter((t) => !interests.includes(t)).map(
                        (topic) => (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => handleAddInterest(topic)}
                            disabled={interests.length >= 8}
                            className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 disabled:opacity-40 dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                          >
                            + {topic}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3.5 dark:border-zinc-800 dark:bg-[#1B211D]">
                    <div className="flex items-start gap-3">
                      <input
                        ref={termsCheckboxRef}
                        id="terms-consent"
                        type="checkbox"
                        required
                        checked={acceptedTerms}
                        onChange={(event) => {
                          setAcceptedTerms(event.target.checked);
                          if (event.target.checked) setFormError(null);
                        }}
                        className="mt-1 h-4 w-4 shrink-0 accent-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:accent-emerald-400 dark:focus-visible:ring-offset-[#1B211D]"
                      />
                      <div className="text-sm leading-relaxed">
                        <label htmlFor="terms-consent" className="text-zinc-700 dark:text-zinc-200">
                          I agree to the{' '}
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowTerms(true)}
                          className="font-semibold text-emerald-700 underline decoration-emerald-500/50 underline-offset-2 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 cursor-pointer"
                        >
                          Terms &amp; Community Guidelines
                        </button>
                        <span className="text-zinc-700 dark:text-zinc-200">.</span>
                        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                          Required before entering chat.
                        </p>
                      </div>
                    </div>
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
                    >
                      {formError}
                    </div>
                  )}

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={submittingTarget !== null}
                      className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-xl bg-zinc-900 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800 active:scale-[0.99] disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white transition-all cursor-pointer"
                    >
                      <span>
                        {submittingTarget === 'match'
                          ? 'Entering queue...'
                          : 'Enter & Start Matching'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={submittingTarget !== null}
                      onClick={() => void submitEntry('friends')}
                      className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-5 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {submittingTarget === 'friends'
                          ? 'Opening Friends...'
                          : `Enter to Friends${friendsState.friends.length > 0 ? ` (${friendsState.friends.length})` : ''}`}
                      </span>
                      {friendsState.incomingRequests.length > 0 && (
                        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 font-mono text-[10px] font-bold text-white">
                          {friendsState.incomingRequests.length}
                        </span>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </dialog>
            ) : (
              <div
                className="lg:col-span-6 animate-elevn-fade-up"
                style={{ animationDelay: '70ms' }}
              >
                <div className="relative overflow-hidden rounded-3xl border border-zinc-200/90 bg-white p-5 shadow-xl shadow-zinc-950/[0.04] dark:border-zinc-800 dark:bg-[#151916] dark:shadow-black/40 sm:p-8">
                  <div
                    aria-hidden="true"
                    className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-emerald-100/80 blur-3xl dark:bg-emerald-900/20"
                  />
                  <div className="relative">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        A little preview
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                        {stats.onlineCount} here now
                      </span>
                    </div>

                    <div className="mt-6 rounded-2xl border border-zinc-200/80 bg-[#F8F8F5] p-4 dark:border-zinc-800 dark:bg-[#1B211D] sm:mt-8 sm:p-6">
                      <div className="flex items-center gap-3 border-b border-zinc-200/80 pb-4 dark:border-zinc-800">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          <ElevnMark size="sm" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            A conversation, not a profile
                          </p>
                          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                            Anonymous by design
                          </p>
                        </div>
                      </div>
                      <div className="space-y-3 pt-5">
                        <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-white px-4 py-3 text-sm leading-relaxed text-zinc-700 shadow-sm dark:bg-zinc-800 dark:text-zinc-200">
                          Still up, or is it just me?
                        </div>
                        <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-md bg-emerald-700 px-4 py-3 text-sm leading-relaxed text-white shadow-sm dark:bg-emerald-600">
                          Not just you. What’s on your mind?
                        </div>
                      </div>
                      <p className="mt-5 text-center text-[11px] text-zinc-400 dark:text-zinc-500">
                        Just an example — your conversation is yours.
                      </p>
                    </div>

                    <div className="mt-6 flex items-center justify-between gap-4">
                      <p className="max-w-[230px] text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                        Drop in as you are. Leave whenever you like.
                      </p>
                      <button
                        type="button"
                        onClick={openEntryForm}
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 transition hover:border-emerald-300 hover:bg-emerald-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/30 cursor-pointer"
                      >
                        Start chatting
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {showTerms && (
        <dialog
          ref={termsDialogRef}
          aria-labelledby="terms-dialog-title"
          onCancel={() => setShowTerms(false)}
          className="fixed inset-0 z-[60] m-auto max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-xl overflow-y-auto rounded-3xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/70 backdrop:backdrop-blur-sm dark:border-zinc-800 dark:bg-[#151916] dark:text-zinc-100"
        >
          <div className="p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4 border-b border-zinc-200/80 pb-4 dark:border-zinc-800">
              <div>
                <h2 id="terms-dialog-title" className="font-display text-xl font-bold tracking-tight">
                  Terms &amp; Community Guidelines
                </h2>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  A few simple rules for a safer, kinder chat.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (termsDialogRef.current?.open) termsDialogRef.current.close();
                  setShowTerms(false);
                }}
                aria-label="Close terms and community guidelines"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 space-y-5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              <section>
                <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">Treat people with respect</h3>
                <p className="mt-1">
                  Don’t harass, threaten, bully, or target people with hateful or abusive
                  messages. Keep conversations considerate and consensual.
                </p>
              </section>
              <section>
                <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">Keep personal details private</h3>
                <p className="mt-1">
                  Don’t share passwords, financial details, your home address, or other
                  information you wouldn’t want a stranger to know. Be careful about
                  sharing photos, voice notes, or links.
                </p>
              </section>
              <section>
                <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">Use the service responsibly</h3>
                <p className="mt-1">
                  Don’t use elevn11 to scam, spam, threaten, or share unlawful or harmful
                  content. You’re responsible for what you choose to send.
                </p>
              </section>
              <section>
                <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">Remember this is anonymous chat</h3>
                <p className="mt-1">
                  You can’t verify who a stranger is or whether their advice is reliable.
                  Messages are designed to be temporary, but another person could save
                  or share what you send. Don’t share anything you need to keep private.
                </p>
              </section>
              <section>
                <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">If something feels wrong, leave</h3>
                <p className="mt-1">
                  You can end a chat at any time. Use the report and block tools if
                  someone makes you feel unsafe.
                </p>
              </section>
            </div>

            <button
              type="button"
              onClick={() => {
                if (termsDialogRef.current?.open) termsDialogRef.current.close();
                setShowTerms(false);
              }}
              className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400 cursor-pointer"
            >
              Back to your details
            </button>
          </div>
        </dialog>
      )}

      <footer className="relative z-10 border-t border-zinc-200/70 py-4 text-center text-xs text-zinc-500 dark:border-zinc-800/70 dark:text-zinc-500">
        elevn11 · Random chats expire after 30 minutes · Friend history stays unless Incognito is on
      </footer>
    </div>
  );
};
