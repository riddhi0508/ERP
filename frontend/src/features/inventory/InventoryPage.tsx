import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, History, Package, PackageX, Pencil, Plus, Activity } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { SearchField } from '@/widgets/Field';
import { SelectField, Pill } from '@/widgets/FormControls';
import { MetricCard } from '@/widgets/Metric';
import { ShimmerRow } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useAuth } from '@/auth/AuthContext';
import { useLoad } from '@/shared/hooks/useLoad';
import { formatDateTime } from '@/utils/format';
import { inventoryRepository, type InventoryItem } from '@/repositories/inventoryRepository';
import { ItemDialog } from './ItemDialog';
import { StockMoveDialog } from './StockMoveDialog';

const qty = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(n);

/** Inventory: current stock with low-stock alerts, and the stock in / out log. No prices anywhere. */
export function InventoryPage() {
  const { can } = useAuth();
  const canManage = can('inventory.manage_items');
  const canMove = can('inventory.stock_move');
  const [tab, setTab] = useState<'stock' | 'log'>('stock');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(new URLSearchParams(window.location.search).get('status') ?? '');   // the dashboard links here with ?status=low
  const [logToday, setLogToday] = useState(false);
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<InventoryItem | 'new' | null>(null);
  const [moving, setMoving] = useState<{ item: InventoryItem; type: 'in' | 'out' | 'adjust' } | null>(null);
  const [logItem, setLogItem] = useState<InventoryItem | null>(null);

  const summary = useLoad(() => inventoryRepository.summary(), []);
  const list = useLoad(() => inventoryRepository.list({ search, status, category }), [search, status, category]);
  const log = useLoad(() => inventoryRepository.movements(logItem?.id), [logItem?.id, tab]);

  const items = list.data?.items ?? [];
  const categories = list.data?.categories ?? [];
  const lowCount = useMemo(() => items.filter((i) => i.status !== 'ok').length, [items]);

  function refresh() { summary.reload(); list.reload(); log.reload(); }

  // Clicking Low / Out of stock shows only those items; clicking the same card again clears the filter.
  function filterBy(s: 'low' | 'out') {
    setTab('stock');
    setLogItem(null);
    setSearch('');
    setCategory('');
    setStatus((cur) => (cur === s ? '' : s));
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="grid gap-4 grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Items" value={summary.data?.items ?? '–'} icon={<Package className="h-5 w-5" />} onClick={() => { setTab('stock'); setLogItem(null); setSearch(''); setCategory(''); setStatus(''); setLogToday(false); }} active={tab === 'stock' && status === '' && search === '' && category === ''} />
        <MetricCard label="Low stock" value={summary.data?.low ?? '–'} accent="warning" icon={<AlertTriangle className="h-5 w-5" />}
          onClick={() => filterBy('low')} active={tab === 'stock' && status === 'low'} />
        <MetricCard label="Out of stock" value={summary.data?.out ?? '–'} accent="teal" icon={<PackageX className="h-5 w-5" />}
          onClick={() => filterBy('out')} active={tab === 'stock' && status === 'out'} />
        <MetricCard label="Movements today" value={summary.data?.movements_today ?? '–'} accent="steel" icon={<Activity className="h-5 w-5" />} onClick={() => { setLogItem(null); setLogToday((v) => (tab === 'log' ? !v : true)); setTab('log'); }} active={tab === 'log' && logToday} />
      </div>

      <Card className="p-5">
        <SectionTitle
          title={tab === 'stock' ? 'Current stock' : logItem ? `Stock log — ${logItem.name}` : 'Stock in / out log'}
          subtitle={tab === 'stock' ? 'Items at or below their minimum are shown first.' : 'Every receipt, issue and correction, newest first.'}
          action={
            <div className="flex gap-2">
              <Button variant={tab === 'stock' ? 'primary' : 'outline'} size="sm" onClick={() => { setTab('stock'); setLogItem(null); }}>Stock</Button>
              <Button variant={tab === 'log' ? 'primary' : 'outline'} size="sm" leftIcon={<History className="h-4 w-4" />} onClick={() => setTab('log')}>Log</Button>
              {canManage && <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>Add item</Button>}
            </div>
          }
        />

        {tab === 'stock' && (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_180px_200px]">
              <SearchField value={search} onChange={setSearch} placeholder="Search name, code or location…" />
              <SelectField value={status} onChange={setStatus} placeholder="All stock levels" options={[{ value: 'need', label: 'Low or out of stock' }, { value: 'low', label: 'Low stock' }, { value: 'out', label: 'Out of stock' }, { value: 'ok', label: 'Healthy' }]} />
              <SelectField value={category} onChange={setCategory} placeholder="All categories" options={categories.map((c) => ({ value: c, label: c }))} />
            </div>
            {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
            {list.loading && !list.data && <div className="mt-4 space-y-2"><ShimmerRow /><ShimmerRow /><ShimmerRow /></div>}
            {list.data && items.length === 0 && (
              <EmptyState title="No items found" description={canManage ? 'Add your first item with “Add item”.' : 'Nothing matches these filters.'} />
            )}
            {items.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-ink-500 border-b border-ink-100">
                      <th className="py-2 pr-3 font-medium">Item</th><th className="py-2 pr-3 font-medium">Category</th><th className="py-2 pr-3 font-medium">Location</th>
                      <th className="py-2 pr-3 font-medium text-right">In stock</th><th className="py-2 pr-3 font-medium text-right">Minimum</th>
                      <th className="py-2 pr-3 font-medium">Status</th><th className="py-2 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it) => (
                      <tr key={it.id} className="border-b border-ink-50 last:border-0 hover:bg-ink-50/60">
                        <td className="py-2.5 pr-3"><p className="font-medium text-ink-900">{it.name}</p><p className="text-xs text-ink-500">{it.item_code}</p></td>
                        <td className="py-2.5 pr-3 text-ink-700">{it.category || '–'}</td>
                        <td className="py-2.5 pr-3 text-ink-700">{it.location || '–'}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums font-semibold text-ink-900">{qty(it.current_stock)} <span className="text-xs font-normal text-ink-500">{it.unit}</span></td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-ink-600">{qty(it.min_stock)}</td>
                        <td className="py-2.5 pr-3">{it.status === 'out' ? <Pill tone="bad">Out of stock</Pill> : it.status === 'low' ? <Pill tone="warn">Low stock</Pill> : <Pill tone="ok">OK</Pill>}</td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          {canMove && (
                            <>
                              <Button variant="ghost" size="sm" leftIcon={<ArrowDownToLine className="h-4 w-4" />} onClick={() => setMoving({ item: it, type: 'in' })}>In</Button>
                              <Button variant="ghost" size="sm" leftIcon={<ArrowUpFromLine className="h-4 w-4" />} onClick={() => setMoving({ item: it, type: 'out' })}>Out</Button>
                            </>
                          )}
                          <Button variant="ghost" size="sm" aria-label="History" onClick={() => { setLogItem(it); setTab('log'); }}><History className="h-4 w-4" /></Button>
                          {canManage && <Button variant="ghost" size="sm" aria-label="Edit" onClick={() => setEditing(it)}><Pencil className="h-4 w-4" /></Button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {lowCount > 0 && <p className="mt-3 text-xs text-warning-700">{lowCount} item{lowCount === 1 ? '' : 's'} on this list need{lowCount === 1 ? 's' : ''} restocking.</p>}
              </div>
            )}
          </>
        )}

        {tab === 'log' && (
          <div className="mt-4">
            {logItem && <Button variant="outline" size="sm" className="mb-3" onClick={() => setLogItem(null)}>Show all items</Button>}
            {log.error && <ErrorState message={log.error} onRetry={log.reload} />}
            {log.loading && !log.data && <div className="space-y-2"><ShimmerRow /><ShimmerRow /></div>}
            {log.data && log.data.length === 0 && <EmptyState title="No movements yet" description="Stock in and out entries will appear here." />}
            {logToday && <p className="mb-3 text-sm text-ink-600">Showing today's movements only. <button className="font-medium text-steel-600 hover:text-navy-700" onClick={() => setLogToday(false)}>Show all</button></p>}
            {log.data && log.data.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-ink-500 border-b border-ink-100">
                      <th className="py-2 pr-3 font-medium">When</th><th className="py-2 pr-3 font-medium">Item</th><th className="py-2 pr-3 font-medium">Type</th>
                      <th className="py-2 pr-3 font-medium text-right">Qty</th><th className="py-2 pr-3 font-medium text-right">Balance</th>
                      <th className="py-2 pr-3 font-medium">Reference / remark</th><th className="py-2 font-medium">By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {log.data.filter((m) => !logToday || m.created_at.slice(0, 10) === new Date().toLocaleDateString('en-CA')).map((m) => (
                      <tr key={m.id} className="border-b border-ink-50 last:border-0">
                        <td className="py-2.5 pr-3 whitespace-nowrap text-ink-600">{formatDateTime(m.created_at.replace(' ', 'T'))}</td>
                        <td className="py-2.5 pr-3"><span className="font-medium text-ink-900">{m.item_name}</span> <span className="text-xs text-ink-500">{m.item_code}</span></td>
                        <td className="py-2.5 pr-3">{m.move_type === 'in' ? <Pill tone="ok">Stock in</Pill> : m.move_type === 'out' ? <Pill tone="warn">Stock out</Pill> : <Pill tone="info">Adjusted</Pill>}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{m.move_type === 'out' ? '−' : m.move_type === 'in' ? '+' : '='}{qty(m.qty)} {m.unit}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-ink-600">{qty(m.balance_after)}</td>
                        <td className="py-2.5 pr-3 text-ink-700">{[m.job_no, m.reference, m.remark].filter(Boolean).join(' · ') || '–'}</td>
                        <td className="py-2.5 text-ink-600">{m.by_name ?? '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Card>

      {editing && <ItemDialog item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      {moving && <StockMoveDialog item={moving.item} initialType={moving.type} onClose={() => setMoving(null)} onSaved={() => { setMoving(null); refresh(); }} />}
    </div>
  );
}
