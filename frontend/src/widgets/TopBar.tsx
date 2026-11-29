import { matchPath, useLocation } from 'react-router-dom';
import type { ModuleRoute } from '@/app/moduleTypes';
import { Menu, Search, Bell } from 'lucide-react';
import { APP_NAME } from '@/constants';

interface TopBarProps {
  onMenu: () => void;
  /** Routes contributed by the modules; the first one that matches the URL and has a title names the page. */
  routes: ModuleRoute[];
}

function deriveTitle(pathname: string, routes: ModuleRoute[]): string {
  const hit = routes.find((r) => r.title && matchPath({ path: r.path, end: true }, pathname));
  return hit?.title ?? APP_NAME;
}

export function TopBar({ onMenu, routes }: TopBarProps) {
  const location = useLocation();
  const title = deriveTitle(location.pathname, routes);

  return (
    <header className="sticky top-0 z-30 glass border-b border-white/60 h-16 flex items-center gap-3 px-4 sm:px-6">
      <button
        onClick={onMenu}
        className="lg:hidden grid place-items-center h-10 w-10 rounded-xl text-ink-700 hover:bg-ink-100 transition-colors"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="text-base sm:text-lg font-semibold text-ink-900 truncate">{title}</h1>
      </div>
      <div className="hidden md:flex items-center h-10 w-64 px-3.5 rounded-2xl bg-white/80 border border-ink-200 text-ink-400">
        <Search className="h-4 w-4 mr-2" />
        <input
          placeholder="Quick search…"
          className="bg-transparent text-sm outline-none flex-1 placeholder:text-ink-400 text-ink-800"
        />
        <kbd className="text-2xs font-semibold text-ink-400 bg-ink-100 px-1.5 py-0.5 rounded">⌘K</kbd>
      </div>
      <button className="relative grid place-items-center h-10 w-10 rounded-xl text-ink-600 hover:bg-ink-100 transition-colors">
        <Bell className="h-5 w-5" />
        <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-teal-500 ring-2 ring-white" />
      </button>
    </header>
  );
}
