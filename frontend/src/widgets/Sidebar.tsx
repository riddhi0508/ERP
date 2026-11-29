import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Fingerprint, KeyRound, LogOut, X } from 'lucide-react';
import { APP_NAME, APP_MODULE } from '@/constants';
import rajyogLogo from '@/assets/rajyog_logo.png';
import type { ModuleNavItem } from '@/app/moduleTypes';
import { useAuth } from '@/auth/AuthContext';
import { ChangePasswordDialog } from '@/features/auth/ChangePasswordDialog';
import { BiometricDialog } from '@/features/auth/BiometricDialog';

interface SidebarProps {
  /** Entries this person may open, already in display order. */
  items: ModuleNavItem[];
  open: boolean;
  onClose: () => void;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

export function Sidebar({ items, open, onClose }: SidebarProps) {
  const location = useLocation();
  const { user, logout } = useAuth();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-navy-900/40 backdrop-blur-sm lg:hidden animate-fade-in"
          onClick={onClose}
        />
      )}
      <aside
        className={[
          'fixed lg:sticky top-0 z-50 lg:z-30 h-screen w-72 shrink-0',
          'bg-navy-800 text-navy-100 flex flex-col',
          'transition-transform duration-300',
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        ].join(' ')}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-navy-700/60">
          <div className="flex items-center gap-3">
            <div className="grid place-items-center h-12 w-14 rounded-full bg-white shadow-sm overflow-hidden shrink-0">
              <img src={rajyogLogo} alt="Rajyog Industries" className="h-12 w-12 object-contain" />
            </div>
            <div className="leading-tight">
              <p className="font-revue text-lg text-white tracking-tight">{APP_NAME}</p>
              <p className="text-2xs text-navy-300 truncate">{APP_MODULE}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-navy-300 hover:text-white hover:bg-navy-700"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-4 space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            const active =
              item.end
                ? location.pathname === item.to
                : location.pathname === item.to ||
                  location.pathname.startsWith(item.to + '/');
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onClose}
                className={[
                  'flex items-center gap-3 px-3.5 h-11 rounded-xl text-sm font-medium transition-all',
                  active
                    ? 'bg-white/10 text-white shadow-sm'
                    : 'text-navy-300 hover:text-white hover:bg-white/5',
                ].join(' ')}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-navy-700/60">
          <div className="flex items-center gap-3">
            <div className="grid place-items-center h-9 w-9 rounded-full bg-steel-500 text-white text-sm font-semibold shrink-0">
              {initials(user?.full_name ?? '')}
            </div>
            <div className="leading-tight min-w-0 flex-1">
              <p className="text-sm font-medium text-white truncate">{user?.full_name}</p>
              <p className="text-2xs text-navy-300 truncate">{user?.role === 'admin' ? 'Admin' : 'Staff'} · @{user?.username}</p>
            </div>
            <button
              onClick={() => setBioOpen(true)}
              className="grid place-items-center h-8 w-8 rounded-lg text-navy-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Biometric sign-in"
              title="Biometric sign-in (fingerprint / face)"
            >
              <Fingerprint className="h-4 w-4" />
            </button>
            <button
              onClick={() => setPasswordOpen(true)}
              className="grid place-items-center h-8 w-8 rounded-lg text-navy-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Change my password"
              title="Change my password"
            >
              <KeyRound className="h-4 w-4" />
            </button>
            <button
              onClick={() => void logout()}
              className="grid place-items-center h-8 w-8 rounded-lg text-navy-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Log out"
              title="Log out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
      {passwordOpen && <ChangePasswordDialog onClose={() => setPasswordOpen(false)} />}
      {bioOpen && <BiometricDialog onClose={() => setBioOpen(false)} />}
    </>
  );
}
