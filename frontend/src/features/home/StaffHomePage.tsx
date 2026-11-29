import { NavLink } from 'react-router-dom';
import { ArrowRight, Lock } from 'lucide-react';
import { UnsavedQuotationCard } from '@/features/quotation/UnsavedQuotationCard';
import { Card } from '@/widgets/Card';
import { EmptyState } from '@/widgets/State';
import { useAuth } from '@/auth/AuthContext';
import { useVisibleNav } from '@/app/NavContext';

/** Home screen for staff: a tile for every screen the admin has switched on for them. */
export function StaffHomePage() {
  const { user } = useAuth();
  const tiles = useVisibleNav().filter((n) => n.to !== '/');
  const first = user?.full_name.split(/\s+/)[0] ?? '';

  return (
    <div className="space-y-5 animate-fade-in">
      <UnsavedQuotationCard />
      <Card className="p-5">
        <h2 className="text-lg font-bold text-ink-900">Hello, {first}</h2>
        <p className="text-sm text-ink-500 mt-1">
          {tiles.length > 0 ? 'These are the screens you can use.' : 'No screens are switched on for you yet.'}
        </p>
      </Card>

      {tiles.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Lock className="h-8 w-8" />}
            title="Nothing to show yet"
            description="Ask the admin to choose what you can use. It will appear here as soon as they save it."
          />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tiles.map((t) => {
            const Icon = t.icon;
            return (
              <NavLink key={t.to} to={t.to}>
                <Card hover className="p-4 flex items-center gap-3.5">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-navy-50 text-navy-700"><Icon className="h-5 w-5" /></span>
                  <span className="flex-1 text-sm font-semibold text-ink-900">{t.label}</span>
                  <ArrowRight className="h-4 w-4 text-ink-400" />
                </Card>
              </NavLink>
            );
          })}
        </div>
      )}
    </div>
  );
}
