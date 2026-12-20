import React from 'react';
import { Moon, Sun, Users } from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';
import { ElevnMark } from './ElevnMark';

export type AppSection = 'match' | 'friends' | 'search';

interface NavbarProps {
  onlineCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  friendsBadgeCount: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  onlineCount,
  theme,
  onToggleTheme,
  activeSection,
  onSelectSection,
  friendsBadgeCount,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-[#fffaf1]/85 backdrop-blur-md dark:border-zinc-800/80 dark:bg-black/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectSection('match');
          }}
          className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap shrink-0"
        >
          <ElevnMark size="sm" />
          <span>11:11</span>
        </a>

        <nav
          aria-label="Primary sections"
          className="flex items-center rounded-xl border border-zinc-200/90 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-black"
        >
          <button
            type="button"
            onClick={() => onSelectSection('match')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeSection === 'match'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-orange-500 dark:text-white'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <span>Random Chat</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('friends')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeSection === 'friends'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-orange-500 dark:text-white'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Friends</span>
            {friendsBadgeCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 font-mono text-[10px] font-bold text-white">
                {friendsBadgeCount}
              </span>
            )}
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
              {onlineCount}
            </span>
            <span>online</span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-2xs hover:bg-zinc-50 dark:border-zinc-800 dark:bg-black dark:text-zinc-200 dark:hover:border-orange-500/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-zinc-600" aria-hidden="true" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
