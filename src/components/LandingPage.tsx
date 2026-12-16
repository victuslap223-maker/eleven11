import React, { useEffect, useRef, useState } from 'react';
import { Dices, Moon, Plus, Sun, Users, X } from 'lucide-react';
import {
  generateRandomAlias,
  sanitizeInterestTag,
  validateProfileInput,
  type GenderOption,
} from '../shared/chatLogic';
import type { UserSessionProfile } from '../types/chat';
import type { ThemeMode } from '../hooks/useTheme';
import type { AppSection } from './Navbar';
import type { FriendsState } from '../types/chat';
import { ElevnMark } from './ElevnMark';
import type { ReactNode } from 'react';

interface LandingPageProps {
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
  const [age, setAge] = useState(() => initialProfile?.age?.toString() || '');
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
  useEffect(() => {
    if (!showEntryForm) return;
    const dialog = entryDialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    if (window.matchMedia('(pointer: fine)').matches) {
      usernameInputRef.current?.focus({ preventScroll: true });
    }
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

    const check = validateProfileInput({
      username,
      age: age.trim() ? Number(age) : null,
      gender,
      interests,
    });
    if (!check.ok) {
      setFormError(check.error);
      usernameInputRef.current?.focus();
      return;
    }

    setSubmittingTarget(destination);
    const res = await onStartChat(check.data, destination);
    setSubmittingTarget(null);
    if (!res.ok) {
      setFormError(res.error || 'Could not enter eleven:11 right now.');
    }
  };

  return (
    <div
      id="top"
      className="relative flex min-h-screen min-h-[100svh] flex-col overflow-x-hidden bg-gradient-to-br from-[#fffaf1] via-[#fff8ee] to-[#f8e9d8] text-[#242321] dark:bg-black dark:bg-none dark:text-zinc-100 lg:h-dvh lg:min-h-[640px]"
    >
      <div
        aria-hidden="true"
        className="space-backdrop pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        <span className="animate-elevn-ambient-a absolute left-[8%] top-[12%] h-96 w-96 rounded-full bg-gradient-to-br from-orange-500/20 via-orange-400/10 to-transparent blur-3xl" />
        <span className="animate-elevn-ambient-b absolute right-[2%] top-[48%] h-[28rem] w-[28rem] rounded-full bg-gradient-to-bl from-orange-600/20 via-orange-500/10 to-transparent blur-3xl" />
        <span className="space-orbit space-orbit-one" />
        <span className="space-orbit space-orbit-two" />
        <span className="space-planet space-planet-one" />
        <span className="space-planet space-planet-two" />
        <span className="space-horizon space-horizon-back" />
        <span className="space-horizon space-horizon-front" />
        <span className="space-meteor space-meteor-one" />
        <span className="space-meteor space-meteor-two" />
        <span className="space-comet space-comet-one" />
      </div>

      <header className="relative z-20 border-b border-[#eadfce] dark:border-zinc-800">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="#top" className="inline-flex shrink-0 items-center gap-2.5">
            <ElevnMark size="sm" />
            <span className="font-display text-lg font-bold tracking-tight text-zinc-950 dark:text-white">
              eleven:11
            </span>
          </a>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#e6d6c1] bg-transparent text-zinc-700 transition hover:bg-white/70 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 sm:w-auto sm:gap-2 sm:px-3"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-orange-300" aria-hidden="true" />
                <span className="hidden text-xs font-medium sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden text-xs font-medium sm:inline">Dark</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main className="space-content relative z-10 flex min-h-0 flex-1 items-start lg:items-center">
        <div className="relative z-10 mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:py-5">
          <div className="grid grid-cols-1 items-center gap-8 sm:gap-10 lg:grid-cols-2 lg:gap-16">
            <section className="space-y-6 lg:space-y-5">
              <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.14em] text-orange-700 dark:text-orange-300">
                <span className="font-mono text-sm font-bold tracking-[0.18em]">11:11</span>
                <span className="h-px w-8 bg-orange-300 dark:bg-orange-500/50" aria-hidden="true" />
                A moment to connect
              </p>

              <h1
                className="max-w-2xl font-display font-medium tracking-[-0.045em] text-[#242321] dark:text-white"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3rem)',
                  lineHeight: 0.98,
                  textWrap: 'balance',
                }}
              >
                <span className="lg:whitespace-nowrap">One moment can open</span>
                <br />
                <span className="text-orange-600 dark:text-orange-400">a whole universe.</span>
              </h1>

              <div className="flex flex-col items-stretch gap-3 pt-1 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={openEntryForm}
                  className="inline-flex min-h-[52px] w-full items-center justify-center rounded-lg bg-[#ed6508] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#cf4d00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8738] focus-visible:ring-offset-2 dark:bg-[#ff8738] dark:hover:bg-[#ffa45f] sm:w-auto cursor-pointer"
                >
                  Start chatting
                </button>
              </div>

              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Meet strangers in anonymous, one-to-one random chat. No sign-up needed—choose a temporary name and start talking.
              </p>
            </section>

            {/* Right welcome panel or profile form */}
            {showEntryForm ? (
            <dialog
              ref={entryDialogRef}
              aria-labelledby="entry-dialog-title"
              onCancel={() => {
                setShowEntryForm(false);
                setAcceptedTerms(false);
              }}
              className="fixed inset-0 z-50 m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/60 backdrop:backdrop-blur-sm dark:border-zinc-800 dark:bg-black dark:text-zinc-100 sm:rounded-3xl"
            >
              <div className="animate-elevn-fade-up p-3 sm:p-6">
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
                  className="mt-4 space-y-4 sm:mt-6 sm:space-y-5"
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
                        className="w-full min-h-[48px] rounded-xl border border-zinc-200 bg-zinc-50/70 pl-4 pr-28 py-2.5 text-sm font-medium text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-black dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setUsername(generateRandomAlias());
                          setFormError(null);
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-black dark:text-zinc-200 dark:hover:border-orange-500/60 transition-colors cursor-pointer"
                      >
                        <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Shuffle</span>
                      </button>
                    </div>
                  </div>

                  {/* Age */}
                  <div>
                    <label
                      htmlFor="age-input"
                      className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                    >
                      Age <span className="font-normal normal-case">(optional)</span>
                    </label>
                    <input
                      id="age-input"
                      name="age"
                      type="number"
                      min={13}
                      max={120}
                      step={1}
                      inputMode="numeric"
                      value={age}
                      onChange={(e) => {
                        setAge(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder="13–120"
                      className="mt-2 w-full min-h-[42px] rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-black dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 transition-colors"
                    />
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Shared with matches when entered.
                    </p>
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
                                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-black dark:text-zinc-300 dark:hover:border-zinc-700'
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
                        className="flex-1 min-h-[42px] rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-black dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddInterest(interestInput)}
                        disabled={!interestInput.trim() || interests.length >= 8}
                        aria-label="Add interest"
                        className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-100 px-3.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-200 disabled:opacity-40 dark:border-zinc-800 dark:bg-black dark:text-zinc-200 dark:hover:border-orange-500/60 cursor-pointer"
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
                            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-black dark:text-zinc-100 dark:hover:bg-orange-950/50 cursor-pointer animate-elevn-fade-up"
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
                            className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 disabled:opacity-40 dark:border-zinc-800 dark:bg-black dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                          >
                            + {topic}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3.5 dark:border-zinc-800 dark:bg-black">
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
                        className="mt-1 h-4 w-4 shrink-0 accent-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 dark:accent-orange-400 dark:focus-visible:ring-offset-black"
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
                      className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-xl bg-[#ed6508] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#cf4d00] active:scale-[0.99] disabled:opacity-60 dark:bg-[#ff8738] dark:text-white dark:hover:bg-[#ffa45f] transition-all cursor-pointer"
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
                      className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-5 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-800 dark:bg-black dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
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
              <div>
                <div className="border-y border-[#e6d6c1] py-6 dark:border-zinc-700 sm:py-8 lg:py-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-orange-700 dark:text-orange-300">
                    How 11:11 anonymous chat works
                  </p>
                  <h2 className="mt-3 max-w-md font-display text-3xl font-semibold leading-tight tracking-tight text-[#252821] dark:text-white sm:text-4xl">
                    Come as you are. Leave when you’re ready.
                  </h2>

                  <div className="mt-5 divide-y divide-[#eadfce] dark:divide-zinc-800 lg:mt-4">
                    <div className="flex gap-4 py-3 lg:py-2.5">
                      <span className="pt-0.5 font-mono text-xs text-orange-700 dark:text-orange-300">
                        01
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          Pick a temporary name
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                          Share only what you’re comfortable sharing.
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-4 py-3 lg:py-2.5">
                      <span className="pt-0.5 font-mono text-xs text-orange-700 dark:text-orange-300">
                        02
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          Meet strangers one to one
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                          Start a random chat with someone new, or message a friend you’ve made here.
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-4 py-3 lg:py-2.5">
                      <span className="pt-0.5 font-mono text-xs text-orange-700 dark:text-orange-300">
                        03
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          Keep it on your terms
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                          End a chat whenever you like. Use Incognito when you want a
                          conversation not to be saved.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div
                    className="mt-3 border-t border-[#eadfce] pt-3 dark:border-zinc-800"
                  >
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                      A note on messages
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                      Random chats expire after 30 minutes. Friend messages stay saved
                      unless Incognito is on.
                    </p>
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
          className="fixed inset-0 z-[60] m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/70 backdrop:backdrop-blur-sm dark:border-zinc-800 dark:bg-black dark:text-zinc-100 sm:rounded-3xl"
        >
          <div className="p-4 sm:p-7">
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
                  Don’t use eleven:11 to scam, spam, threaten, or share unlawful or harmful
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
              className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#ed6508] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#cf4d00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8738] focus-visible:ring-offset-2 dark:bg-[#ff8738] dark:text-white dark:hover:bg-[#ffa45f] cursor-pointer"
            >
              Back to your details
            </button>
          </div>
        </dialog>
      )}

      <footer className="relative z-10 border-t border-[#eadfce] px-4 py-3 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-500">
        11:11 Chat · Anonymous stranger chat, no sign-up. Be kind to each other.
      </footer>
    </div>
  );
};
