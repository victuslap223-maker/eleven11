import React, { useEffect, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import type { ReportReason } from '../shared/chatLogic';

interface ReportModalProps {
  isOpen: boolean;
  partnerName: string;
  onClose: () => void;
  onSubmit: (payload: {
    reason: ReportReason;
    details: string;
    blockUser: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const REPORT_REASONS: Array<{ value: ReportReason; label: string; desc: string }> = [
  {
    value: 'spam',
    label: 'Spam or bot flooding',
    desc: 'Repeated links, promotions, or automated messages',
  },
  {
    value: 'harassment',
    label: 'Harassment or abuse',
    desc: 'Insults, threats, or targeted hostility',
  },
  {
    value: 'inappropriate',
    label: 'Inappropriate content',
    desc: 'Explicit, harmful, or unwelcome solicitation',
  },
  {
    value: 'other',
    label: 'Other violation',
    desc: 'Something else that breaks community guidelines',
  },
];

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  partnerName,
  onClose,
  onSubmit,
}) => {
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [blockUser, setBlockUser] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setReason('spam');
    setDetails('');
    setBlockUser(true);
    setError(null);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const result = await onSubmit({ reason, details: details.trim(), blockUser });
    setSubmitting(false);
    if (result.ok) onClose();
    else setError(result.error || 'Could not submit report.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl dark:border-zinc-800 dark:bg-[#141416] sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert
              className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400"
              aria-hidden="true"
            />
            <h2
              id="report-modal-title"
              className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-50"
            >
              Report {partnerName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Submit a moderation report and optionally prevent this session from matching with
          you again.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Select a reason
            </legend>
            {REPORT_REASONS.map((item) => {
              const selected = reason === item.value;
              return (
                <label
                  key={item.value}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                    selected
                      ? 'border-zinc-900 bg-zinc-50 dark:border-zinc-400 dark:bg-zinc-800/70'
                      : 'border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    value={item.value}
                    checked={selected}
                    onChange={() => setReason(item.value)}
                    className="mt-0.5 accent-zinc-900 dark:accent-zinc-100"
                  />
                  <div>
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {item.label}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">{item.desc}</div>
                  </div>
                </label>
              );
            })}
          </fieldset>

          <div>
            <label
              htmlFor="report-details"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Additional details (optional)
            </label>
            <textarea
              id="report-details"
              rows={2}
              maxLength={400}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Briefly describe what happened..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={blockUser}
              onChange={(e) => setBlockUser(e.target.checked)}
              className="h-4 w-4 rounded accent-zinc-900 dark:accent-zinc-100"
            />
            <span>Also block this stranger from future matches</span>
          </label>

          {error && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
