import React from 'react';

interface ElevnMarkProps {
  size?: 'sm' | 'lg';
  searching?: boolean;
}

/**
 * Animated 11:11 twin-pillar emblem representing two strangers aligning in real time.
 */
export const ElevnMark: React.FC<ElevnMarkProps> = ({ size = 'sm', searching = false }) => {
  if (size === 'sm') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-xs ring-1 ring-black/10 dark:bg-zinc-100 dark:text-zinc-950 dark:ring-white/10"
      >
        <span className="flex items-center gap-[2.5px]">
          <span className="h-3 w-[2px] rounded-full bg-current animate-elevn-bar" />
          <span
            className="h-3 w-[2px] rounded-full bg-emerald-400 dark:bg-emerald-600 animate-elevn-bar"
            style={{ animationDelay: '0.3s' }}
          />
          <span className="mx-[1px] flex flex-col gap-[2px]">
            <span className="h-[2px] w-[2px] rounded-full bg-current opacity-70" />
            <span className="h-[2px] w-[2px] rounded-full bg-current opacity-70" />
          </span>
          <span
            className="h-3 w-[2px] rounded-full bg-emerald-400 dark:bg-emerald-600 animate-elevn-bar"
            style={{ animationDelay: '0.6s' }}
          />
          <span
            className="h-3 w-[2px] rounded-full bg-current animate-elevn-bar"
            style={{ animationDelay: '0.9s' }}
          />
        </span>
      </span>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="relative flex h-32 w-full max-w-sm items-center justify-center overflow-hidden rounded-2xl border border-zinc-200/90 bg-white/90 shadow-xs backdrop-blur-sm dark:border-zinc-800 dark:bg-[#111113]/90"
    >
      <div className="absolute h-44 w-44 rounded-full border border-zinc-300/60 dark:border-zinc-700/50 animate-elevn-ring" />
      <div
        className="absolute h-28 w-28 rounded-full border border-emerald-500/25 dark:border-emerald-400/20 animate-elevn-ring"
        style={{ animationDelay: '1.1s' }}
      />

      <div
        className="absolute left-8 h-2.5 w-2.5 rounded-full bg-zinc-900 dark:bg-zinc-200 animate-elevn-converge-left"
        style={{ animationDuration: searching ? '1.8s' : '3.2s' }}
      />
      <div
        className="absolute right-8 h-2.5 w-2.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-elevn-converge-right"
        style={{ animationDuration: searching ? '1.8s' : '3.2s' }}
      />

      <div className="relative z-10 flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <span
            className="h-11 w-2 rounded-full bg-zinc-900 dark:bg-zinc-100 animate-elevn-bar"
            style={{ animationDelay: '0s' }}
          />
          <span
            className="h-11 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-elevn-bar"
            style={{ animationDelay: '0.35s' }}
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-zinc-500 dark:bg-zinc-400 animate-elevn-colon" />
          <span
            className="h-1.5 w-1.5 rounded-full bg-zinc-500 dark:bg-zinc-400 animate-elevn-colon"
            style={{ animationDelay: '0.8s' }}
          />
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className="h-11 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-elevn-bar"
            style={{ animationDelay: '0.7s' }}
          />
          <span
            className="h-11 w-2 rounded-full bg-zinc-900 dark:bg-zinc-100 animate-elevn-bar"
            style={{ animationDelay: '1.05s' }}
          />
        </div>
      </div>
    </div>
  );
};
