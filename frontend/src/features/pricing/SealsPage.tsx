import { useMemo, useState } from 'react';
import { Disc, RefreshCw } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { SearchField } from '@/widgets/Field';
import { EditablePriceCard } from '@/widgets/EditablePriceCard';
import { ShimmerGrid } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { useAsyncList } from './useAsyncList';
import { AddPriceButton } from './AddPriceButton';
import { sealRepository } from '@/repositories';
import { formatCurrency } from '@/utils/format';
import type { SealPrice } from '@/models';

export function SealsPage() {
  const toast = useToast();
  const { items, loading, error, reload, setItem } = useAsyncList<SealPrice>(
    () => sealRepository.list(),
    (a, b) => a.id === b.id,
  );
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((s) => s.capacity.toLowerCase().includes(q));
  }, [items, query]);

  if (error) return <ErrorState message="Couldn't load mechanical seal prices from the server." onRetry={reload} />;
  if (loading)
    return (
      <div className="space-y-5">
        <div className="shimmer h-20 rounded-2xl" />
        <ShimmerGrid count={5} />
      </div>
    );

  async function save(item: SealPrice, price: number) {
    const prev = { ...item };
    try {
      await sealRepository.updatePrice(item.capacity, price);
      setItem({ ...item, price });
      toast.undo(`${item.capacity} updated to ${formatCurrency(price)}`, () =>
        setItem(prev),
      );
    } catch {
      toast.notify('Failed to update seal price', 'error');
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <Card className="p-5 sticky top-16 z-20">
        <SectionTitle
          title="Mechanical Seal Prices"
          subtitle="Edit mechanical seal prices — updates by capacity"
          icon={<Disc className="h-5 w-5" />}
          action={
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block w-56">
                <SearchField value={query} onChange={setQuery} placeholder="Search seal…" />
              </div>
              <AddPriceButton component="seals" onAdded={reload} />
              <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-4 w-4" />} onClick={reload}>
                Refresh
              </Button>
            </div>
          }
        />
        <div className="sm:hidden mt-3">
          <SearchField value={query} onChange={setQuery} placeholder="Search seal…" />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            title="No seal prices found"
            action={query ? { label: 'Clear', onClick: () => setQuery('') } : undefined}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((s) => (
            <EditablePriceCard
              key={s.id}
              title={s.capacity}
              subtitle="Mechanical seal price"
              price={s.price}
              onSave={(price) => save(s, price)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
