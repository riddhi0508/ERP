import { useMemo, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { NavContext } from '@/app/NavContext';
import { useAuth } from '@/auth/AuthContext';
import type { ModuleNavItem, ModuleRoute } from '@/app/moduleTypes';

interface AppLayoutProps {
  nav: ModuleNavItem[];
  routes: ModuleRoute[];
}

export function AppLayout({ nav, routes }: AppLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { can } = useAuth();
  // Each person only sees the sidebar entries they are allowed to open.
  const visibleNav = useMemo(() => nav.filter((item) => can(item.access)), [nav, can]);

  return (
    <NavContext.Provider value={visibleNav}>
      <div className="flex min-h-screen bg-ink-100">
        <Sidebar items={visibleNav} open={menuOpen} onClose={() => setMenuOpen(false)} />
        <div className="flex-1 flex flex-col min-w-0">
          <TopBar routes={routes} onMenu={() => setMenuOpen(true)} />
          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-[1600px] w-full mx-auto">
            <Outlet />
          </main>
        </div>
      </div>
    </NavContext.Provider>
  );
}
