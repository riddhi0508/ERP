import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, BarChart3, CalendarCheck, ClipboardList, Mail, MessageSquarePlus, Percent, Trophy } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { SearchField } from '@/widgets/Field';
import { SelectField, Pill } from '@/widgets/FormControls';
import { MetricCard } from '@/widgets/Metric';
import { ShimmerRow } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useLoad } from '@/shared/hooks/useLoad';
import { useDocumentEmail } from '@/shared/email/DocumentEmailProvider';
import { currentFy, fyLabel, fyStartYear } from '@/shared/fy';
import { formatCurrency, formatDate } from '@/utils/format';
import { followupRepository, type FollowRow, type FollowStatus, type FollowView } from '@/repositories/followupRepository';
import { FollowUpDialog } from './FollowUpDialog';

const VIEWS: Array<{ key: FollowView; label: string }> = [
  { key: 'sent', label: 'All sent' }, { key: 'due', label: 'Follow-up due' }, { key: 'pending', label: 'Pending' },
  { key: 'won', label: 'Won' }, { key: 'lost', label: 'Lost' }, { key: 'on_hold', label: 'On hold' }, { key: 'all', label: 'Every quotation' },
];
const STATUS_LABEL: Record<FollowStatus, string> = { pending: 'Pending', won: 'Won', lost: 'Lost', on_hold: 'On hold' };
/** Whole-row colour: Won = green, Lost = red, On hold = light blue; an open quotation whose follow-up is late gets a soft amber. */
function rowTone(r: FollowRow): string {
  if (r.status === 'won') return 'bg-success-50 hover:bg-success-100/70 shadow-[inset_4px_0_0_#22c55e]';
  if (r.status === 'lost') return 'bg-danger-50 hover:bg-danger-100/70 shadow-[inset_4px_0_0_#ef4444]';
  if (r.status === 'on_hold') return 'bg-[#e3f1fc] hover:bg-[#d4e9f8] shadow-[inset_4px_0_0_#38a1e0]';
  if (r.is_overdue) return 'bg-warning-50/70 hover:bg-warning-50';
  return 'hover:bg-ink-50/60';
}

const tone = (s: FollowStatus) => (s === 'won' ? 'ok' : s === 'lost' ? 'bad' : s === 'on_hold' ? 'info' : 'warn') as 'ok' | 'bad' | 'info' | 'warn';

function fyOptions() {
  const now = fyStartYear();
  const out = [{ value: 'all', label: 'All years' }];
  for (let y = now; y >= now - 4; y--) out.push({ value: fyLabel(y), label: `FY ${fyLabel(y)}` });
  return out;
}

/** Follow-up dashboard for sent quotations: status, next follow-up date, remarks, reason a PO was not received, and the numbers behind them. Admin only. */
export function FollowUpsPage() {
  const { promptEmail } = useDocumentEmail();
  const [params] = useSearchParams();
  const initial = params.get('view') as FollowView | null;   // the dashboard links here with ?view=won etc.
  const [view, setView] = useState<FollowView>(initial && VIEWS.some((v) => v.key === initial) ? initial : 'sent');
  // a summary card filters the list; clicking the same card again goes back to "All sent"
  const pick = (v: FollowView) => setView((cur) => (cur === v ? 'sent' : v));
  const [fy, setFy] = useState(currentFy());
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<FollowRow | null>(null);

  const list = useLoad(() => followupRepository.list(view, fy, search), [view, fy, search]);
  const stats = useLoad(() => followupRepository.analytics(fy), [fy]);
  const a = stats.data;
  const rows = list.data?.rows ?? [];
  const maxReason = Math.max(1, ...(a?.lost_reasons.map((r) => r.count) ?? [1]));

  function refresh() { list.reload(); stats.reload(); }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="grid gap-4 grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Quotations sent" value={a?.total_sent ?? '–'} icon={<ClipboardList className="h-5 w-5" />} onClick={() => setView('sent')} active={view === 'sent'} />
        <MetricCard label="Follow-ups overdue" value={a ? a.overdue : '–'} accent="warning" icon={<AlertTriangle className="h-5 w-5" />} onClick={() => pick('due')} active={view === 'due'} trend={a && a.due_today > 0 ? { value: `${a.due_today} due today`, up: false } : undefined} />
        <MetricCard label="Won" value={a?.by_status.won.count ?? '–'} accent="success" icon={<Trophy className="h-5 w-5" />} onClick={() => pick('won')} active={view === 'won'} trend={a ? { value: formatCurrency(a.by_status.won.value), up: true } : undefined} />
        <MetricCard label="Conversion (won ÷ closed)" value={a?.conversion_by_count != null ? `${a.conversion_by_count}%` : '–'} accent="teal" icon={<Percent className="h-5 w-5" />}
          trend={a?.conversion_by_value != null ? { value: `${a.conversion_by_value}% by value`, up: a.conversion_by_value >= 50 } : undefined} />
      </div>

      {a && (a.by_status.lost.count > 0 || a.by_status.won.count > 0) && (
        <Card className="p-5">
          <SectionTitle title="Why we did not get the PO" subtitle="Reasons recorded on lost quotations" icon={<BarChart3 className="h-4 w-4" />} />
          <div className="mt-4 grid gap-6 lg:grid-cols-[2fr_1fr]">
            <div className="space-y-2.5">
              {a.lost_reasons.length === 0 && <p className="text-sm text-ink-500">No lost quotations yet.</p>}
              {a.lost_reasons.map((r) => (
                <div key={r.code}>
                  <div className="flex justify-between text-sm"><span className="text-ink-800">{r.label}</span><span className="tabular-nums text-ink-600">{r.count} · {formatCurrency(r.value)}</span></div>
                  <div className="mt-1 h-2.5 rounded-full bg-ink-100"><div className="h-2.5 rounded-full bg-danger-500" style={{ width: `${(r.count / maxReason) * 100}%` }} /></div>
                </div>
              ))}
            </div>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Pending</dt><dd className="tabular-nums font-medium">{a.by_status.pending.count} · {formatCurrency(a.by_status.pending.value)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">On hold</dt><dd className="tabular-nums font-medium">{a.by_status.on_hold.count}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Lost</dt><dd className="tabular-nums font-medium">{a.by_status.lost.count} · {formatCurrency(a.by_status.lost.value)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Average days to win</dt><dd className="tabular-nums font-medium">{a.avg_days_to_win ?? '–'}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Due in next 7 days</dt><dd className="tabular-nums font-medium">{a.due_this_week}</dd></div>
            </dl>
          </div>
        </Card>
      )}

      <Card className="p-5">
        <SectionTitle title="Quotation follow-ups" subtitle="Overdue and due-today follow-ups come first." icon={<CalendarCheck className="h-4 w-4" />} />
        <div className="mt-4 flex flex-wrap gap-2">
          {VIEWS.map((v) => (
            <button key={v.key} onClick={() => setView(v.key)}
              className={`rounded-xl px-3 h-9 text-sm font-medium border transition-colors ${view === v.key ? 'bg-navy-700 text-white border-navy-700' : 'bg-white text-ink-700 border-ink-200 hover:bg-ink-50'}`}>{v.label}</button>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_200px]">
          <SearchField value={search} onChange={setSearch} placeholder="Search quotation no. or client…" />
          <SelectField value={fy} onChange={setFy} options={fyOptions()} />
        </div>

        {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
        {list.loading && !list.data && <div className="mt-4 space-y-2"><ShimmerRow /><ShimmerRow /><ShimmerRow /></div>}
        {list.data && rows.length === 0 && (
          <EmptyState title="No quotations here" description={view === 'sent' ? 'Quotations appear once they are e-mailed from the ERP, marked as sent, or followed up. Use “Every quotation” to find older ones.' : 'Nothing matches this view.'} />
        )}
        {rows.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink-500 border-b border-ink-100">
                  <th className="py-2 pr-3 font-medium">Quotation</th><th className="py-2 pr-3 font-medium">Client</th><th className="py-2 pr-3 font-medium text-right">Value</th>
                  <th className="py-2 pr-3 font-medium">Status</th><th className="py-2 pr-3 font-medium">Next follow-up</th><th className="py-2 pr-3 font-medium">Last remark</th><th className="py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={`border-b border-white/70 last:border-0 ${rowTone(r)}`}>
                    <td className="py-2.5 pr-3"><p className="font-medium text-ink-900 whitespace-nowrap">{r.quotation_no}</p><p className="text-xs text-ink-500">{r.product} · {r.sent_on ? `sent ${formatDate(r.sent_on)}` : 'not marked sent'}</p></td>
                    <td className="py-2.5 pr-3 text-ink-800">{r.client_name}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{formatCurrency(r.grand_total)}</td>
                    <td className="py-2.5 pr-3">
                      <Pill tone={tone(r.status)}>{STATUS_LABEL[r.status]}</Pill>
                      {r.auto_won && <p className="mt-1 text-xs text-success-700">Auto — PO number &amp; date filled</p>}
                      {r.status === 'lost' && r.lost_reason && <p className="mt-1 text-xs text-ink-500">{list.data?.reasons[r.lost_reason] ?? r.lost_reason}</p>}
                      {r.status === 'won' && r.client_po_no && <p className="mt-1 text-xs text-ink-500">PO {r.client_po_no}</p>}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {r.next_follow_up ? <span className={r.is_overdue ? 'font-semibold text-danger-600' : r.is_due_today ? 'font-semibold text-warning-700' : 'text-ink-800'}>{formatDate(r.next_follow_up)}{r.is_overdue ? ' · overdue' : r.is_due_today ? ' · today' : ''}</span> : <span className="text-ink-400">–</span>}
                    </td>
                    <td className="py-2.5 pr-3 max-w-[260px]"><p className="truncate text-ink-700" title={r.last_remark ?? ''}>{r.last_remark ?? '–'}</p>{r.contacts > 0 && <p className="text-xs text-ink-500">{r.contacts} contact{r.contacts === 1 ? '' : 's'}{r.last_contact ? ` · last ${formatDate(r.last_contact)}` : ''}</p>}</td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" leftIcon={<MessageSquarePlus className="h-4 w-4" />} onClick={() => setOpen(r)}>Follow up</Button>
                      <Button variant="ghost" size="sm" aria-label="E-mail again" title="E-mail the quotation again" onClick={() => promptEmail('quotation', r.id)}><Mail className="h-4 w-4" /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open && <FollowUpDialog row={open} onClose={() => setOpen(null)} onChanged={refresh} />}
    </div>
  );
}
