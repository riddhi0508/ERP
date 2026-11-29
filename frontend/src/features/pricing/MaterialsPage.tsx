import { useMemo, useState } from 'react';
import { Layers, RefreshCw, Check } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { SearchField } from '@/widgets/Field';
import { EditablePriceCard } from '@/widgets/EditablePriceCard';
import { ShimmerGrid } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { useAsyncList } from './useAsyncList';
import { AddPriceButton } from './AddPriceButton';
import { materialRepository } from '@/repositories';
import { formatCurrency } from '@/utils/format';
import type { MaterialRate } from '@/models';

export function MaterialsPage() {
  const toast = useToast();
  const { items, loading, error, reload, setItem } = useAsyncList<MaterialRate>(
    () => materialRepository.list(),
    (a, b) => a.id === b.id,
  );
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((m) => m.material.toLowerCase().includes(q));
  }, [items, query]);

  if (error) return <ErrorState message="Couldn't load MOC prices from the server." onRetry={reload} />;
  if (loading)
    return (
      <div className="space-y-5">
        <div className="shimmer h-20 rounded-2xl" />
        <ShimmerGrid count={6} />
      </div>
    );

  async function save(item: MaterialRate, price: number) {
    const prev = { ...item };
    try {
      await materialRepository.updatePrice(item.material, price);
      setItem({ ...item, price });
      toast.undo(`${item.material} updated to ${formatCurrency(price)}/kg`, () =>
        setItem(prev),
      );
    } catch {
      toast.notify('Failed to update MOC price', 'error');
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <Card className="p-5">
        <SectionTitle
          title="MOC Prices"
          subtitle="Edit rates per kg. Changes apply to new quotations."
          icon={<Layers className="h-5 w-5" />}
          action={
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block w-56">
                <SearchField value={query} onChange={setQuery} placeholder="Search MOC…" />
              </div>
              <AddPriceButton component="materials" onAdded={reload} />
              <Button variant="outline" size="sm" leftIcon={<RefreshCw className="h-4 w-4" />} onClick={reload}>
                Refresh
              </Button>
            </div>
          }
        />
        <div className="sm:hidden mt-3">
          <SearchField value={query} onChange={setQuery} placeholder="Search MOC…" />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            title="No materials found"
            description={query ? `Nothing matches "${query}".` : 'The material master is empty.'}
            action={query ? { label: 'Clear search', onClick: () => setQuery('') } : undefined}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((m) => (
            <EditablePriceCard
              key={m.id}
              title={m.material}
              subtitle="Material rate"
              badge="kg"
              price={m.price}
              unit="kg"
              onSave={(price) => save(m, price)}
            />
          ))}
        </div>
      )}

      <div className="flex items-center justify-center gap-2 text-xs text-ink-400 pt-2">
        <Check className="h-3.5 w-3.5 text-success-500" />
        Prices auto-sync to new quotations on save
      </div>
    </div>
  );
}
