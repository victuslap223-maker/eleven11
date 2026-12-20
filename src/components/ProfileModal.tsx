import React, { useEffect, useState } from 'react';
import { UserCog, X } from 'lucide-react';
import {
  suggestUsernameVariants,
  validateProfileInput,
  type GenderOption,
} from '../shared/chatLogic';
import type { BlockedUser, UserSessionProfile } from '../types/chat';

interface ProfileModalProps {
  isOpen: boolean;
  initialProfile: Omit<UserSessionProfile, 'sessionId'>;
  blockedUsers: BlockedUser[];
  onClose: () => void;
  onUnblock: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
  onSave: (
    profile: Omit<UserSessionProfile, 'sessionId'>
  ) => Promise<{ ok: boolean; error?: string; suggestions?: string[] }>;
}

const GENDER_OPTIONS: Array<{ value: GenderOption; label: string }> = [
  { value: 'unspecified', label: 'Hidden' },
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'non-binary', label: 'Non-binary' },
];

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  initialProfile,
  blockedUsers,
  onClose,
  onUnblock,
  onSave,
}) => {
  const [username, setUsername] = useState(initialProfile.username);
  const [age, setAge] = useState(initialProfile.age?.toString() || '');
  const [gender, setGender] = useState<GenderOption>(initialProfile.gender);
  const [error, setError] = useState<string | null>(null);
  const [nameSuggestions, setNameSuggestions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [unblockingSessionId, setUnblockingSessionId] = useState<string | null>(null);
  const [unblockError, setUnblockError] = useState<string | null>(null);
  const displayedNameSuggestions =
    nameSuggestions.length > 0 ? nameSuggestions : suggestUsernameVariants(username);

  useEffect(() => {
    if (!isOpen) return;
    setUsername(initialProfile.username);
    setAge(initialProfile.age?.toString() || '');
    setGender(initialProfile.gender);
    setError(null);
    setNameSuggestions([]);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [initialProfile, isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateProfileInput({
      username,
      age: age.trim() ? Number(age) : null,
      gender,
      interests: [],
    });
    if (!check.ok) {
      setError(check.error);
      return;
    }

    setSaving(true);
    const result = await onSave(check.data);
    setSaving(false);
    if (!result.ok) {
      setError(result.error || 'Could not save your profile.');
      setNameSuggestions(result.suggestions || []);
      return;
    }
    onClose();
  };

  const handleUnblock = async (sessionId: string) => {
    setUnblockingSessionId(sessionId);
    setUnblockError(null);
    const result = await onUnblock(sessionId);
    setUnblockingSessionId(null);
    if (!result.ok) setUnblockError(result.error || 'Could not unblock user.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl dark:border-zinc-800 dark:bg-black sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-zinc-200/80 pb-4 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
              <UserCog className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="profile-modal-title"
                className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-50"
              >
                Edit your profile
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Use a unique name. You must be at least 18 years old.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="modal-username-input"
                className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Your name
              </label>
            </div>
            <input
              id="modal-username-input"
              type="text"
              maxLength={24}
              value={username}
              placeholder="e.g. John"
              onChange={(e) => {
                setUsername(e.target.value);
                setNameSuggestions([]);
                if (error) setError(null);
              }}
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-black dark:text-zinc-100 dark:focus:border-zinc-600"
            />
            {displayedNameSuggestions.length > 0 && (
              <div className="mt-2">
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {nameSuggestions.length > 0
                    ? 'That name is taken. Try one of these:'
                    : 'Suggestions based on your name:'}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {displayedNameSuggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => {
                        setUsername(suggestion);
                        setNameSuggestions([]);
                        setError(null);
                      }}
                      className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-orange-400 dark:border-zinc-700 dark:bg-black dark:text-zinc-200 cursor-pointer"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="modal-age-input"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Age (18+ required)
            </label>
            <input
              id="modal-age-input"
              type="number"
              required
              min={18}
              max={120}
              step={1}
              inputMode="numeric"
              value={age}
              onChange={(e) => {
                setAge(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Enter age 18+"
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-black dark:text-zinc-100 dark:focus:border-zinc-600"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Gender (optional)
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {GENDER_OPTIONS.map((opt) => {
                const active = gender === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setGender(opt.value)}
                    className={`min-h-[36px] rounded-xl border px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active && opt.value === 'female'
                        ? 'border-pink-600 bg-pink-600 text-white dark:border-pink-500 dark:bg-pink-500'
                        : active && opt.value === 'male'
                          ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                          : active
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-black dark:text-zinc-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[40px] rounded-xl border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] rounded-xl bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
        <section className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Blocked users
          </h3>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Unblock someone to allow them to match with you again.
          </p>
          {blockedUsers.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
              You haven’t blocked anyone.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {blockedUsers.map((user) => (
                <li
                  key={user.sessionId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-black"
                >
                  <span className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    {user.username}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleUnblock(user.sessionId)}
                    disabled={unblockingSessionId !== null}
                    className="min-h-9 shrink-0 rounded-lg border border-zinc-300 px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {unblockingSessionId === user.sessionId ? 'Unblocking…' : 'Unblock'}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {unblockError && (
            <p role="alert" className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
              {unblockError}
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
