import React from 'react';

interface ElevnMarkProps {
  size?: 'sm' | 'lg';
  searching?: boolean;
}

export const ElevnMark: React.FC<ElevnMarkProps> = ({ size = 'sm', searching = false }) => {
  if (size === 'sm') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-8 w-8 shrink-0 overflow-hidden rounded-xl bg-white shadow-xs ring-1 ring-black/10 dark:ring-white/10"
      >
        <img
          src="/newfavicon/web-app-manifest-192x192.png"
          alt=""
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  const signalHeights = [18, 30, 22, 34];

  return (
    <div
      aria-hidden="true"
      className="relative flex h-40 w-full max-w-sm items-center justify-center overflow-hidden rounded-3xl border border-[#f0d7c0] bg-gradient-to-br from-white via-[#fff8ef] to-[#f7e7d6] shadow-sm dark:border-orange-500/30 dark:bg-black dark:from-black dark:via-black dark:to-black"
    >
      <div
        className="absolute inset-x-10 top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-orange-500/40 to-transparent"
        aria-hidden="true"
      />
      {[0, 1].map((side) => (
        <div
          key={side}
          className={`absolute top-1/2 flex h-12 -translate-y-1/2 items-center gap-1 ${
            side === 0 ? 'left-7' : 'right-7'
          }`}
        >
          {signalHeights.map((height, index) => (
            <span
              key={index}
              className="animate-elevn-search-signal w-1.5 rounded-full bg-[#ed6508] dark:bg-[#ff8738]"
              style={{
                height,
                animationDelay: `${(side === 0 ? index : signalHeights.length - index) * 0.12}s`,
                animationDuration: searching ? '0.85s' : '1.35s',
              }}
            />
          ))}
        </div>
      ))}
      <div className="relative z-10 flex flex-col items-center">
        <img
          src="/newfavicon/web-app-manifest-192x192.png"
          alt=""
          className="animate-elevn-search-logo h-16 w-16 rounded-2xl bg-[#fffaf1] object-contain shadow-[0_8px_24px_rgba(70,35,12,0.18)] dark:bg-black dark:shadow-[0_8px_24px_rgba(109,40,217,0.2)]"
        />
        <span className="mt-1 font-mono text-sm font-bold tracking-[0.34em] text-[#34251c] dark:text-white">
          11<span className="text-[#ed6508] dark:text-[#ff8738]">:</span>11
        </span>
      </div>
    </div>
  );
};
