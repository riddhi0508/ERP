import { useMemo, useState } from 'react';
import { Cog, RefreshCw } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { SearchField } from '@/widgets/Field';
import { EditablePriceCard } from '@/widgets/EditablePriceCard';
import { ShimmerGrid } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { useAsyncList } from './useAsyncList';
import { AddPriceButton } from './AddPriceButton';
import { motorRepository } from '@/repositories';
import { formatCurrency } from '@/utils/format';
import type { MotorPrice } from '@/models';

export function MotorsPage() {
  const toast = useToast();
  const { items, loading, error, reload, setItem } = useAsyncList<MotorPrice>(
    () => motorRepository.list(),
    (a, b) => a.id === b.id,
  );
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((m) => m.motor_name.toLowerCase().includes(q));
  }, [items, query]);

  if (error) return <ErrorState message="Couldn't load motor prices from the server." onRetry={reload} />;
  if (loading)
    return (
      <div className="space-y-5">
        <div className="shimmer h-20 rounded-2xl" />
        <ShimmerGrid count={6} />
      </div>
    );

  async function save(item: MotorPrice, price: number) {
    const prev = { ...item };
    try {
      await motorRepository.updatePrice(item.motor_name, price);
      setItem({ ...item, price });
      toast.undo(`${item.motor_name} updated to ${formatCurrency(price)}`, () =>
        setItem(prev),
      );
    } catch {
      toast.notify('Failed to update motor price', 'error');
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <Card className="p-5 sticky top-16 z-20">
        <SectionTitle
          title="Motor Prices"
          subtitle="Edit motor prices — updates by motor name"
          icon={<Cog className="h-5 w-5" />}
          action={
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block w-56">
                <SearchField value={query} onChange={setQuery} placeholder="Search motor…" />
              </div>
              <AddPriceButton component="motors" onAdded={reload} />
              <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-4 w-4" />} onClick={reload}>
                Refresh
              </Button>
            </div>
          }
        />
        <div className="sm:hidden mt-3">
          <SearchField value={query} onChange={setQuery} placeholder="Search motor…" />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            title="No motors found"
            action={query ? { label: 'Clear', onClick: () => setQuery('') } : undefined}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((m) => (
            <EditablePriceCard
              key={m.id}
              title={m.motor_name}
              subtitle="Motor price"
              price={m.price}
              onSave={(price) => save(m, price)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
