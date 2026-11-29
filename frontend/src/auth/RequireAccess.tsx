import type { ReactElement } from 'react';
import { ShieldOff } from 'lucide-react';
import type { Access } from '@/app/moduleTypes';
import { Card } from '@/widgets/Card';
import { EmptyState } from '@/widgets/State';
import { useAuth } from './AuthContext';

/** Wraps a route: shows the page only to people who may use it. (The server checks again on every request.) */
export function RequireAccess({ access, children }: { access?: Access; children: ReactElement }) {
  const { can } = useAuth();
  if (can(access)) return children;
  return (
    <Card>
      <EmptyState
        icon={<ShieldOff className="h-8 w-8" />}
        title="You don't have access to this screen"
        description="If you need it, ask the admin to switch it on for you."
      />
    </Card>
  );
}
