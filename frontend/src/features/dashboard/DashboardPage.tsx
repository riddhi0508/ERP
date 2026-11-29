import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BookOpen, Factory, FileText, Mail, PackageX, PhoneCall, Receipt, RefreshCw, ShoppingCart, TrendingUp, Warehouse, Percent, Trophy } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { MetricCard } from '@/widgets/Metric';
import { Pill } from '@/widgets/FormControls';
import { ShimmerGrid } from '@/widgets/Shimmer';
import { ErrorState } from '@/widgets/State';
import { useAuth } from '@/auth/AuthContext';
import { useLoad } from '@/shared/hooks/useLoad';
import { relativeTime } from '@/utils/format';
import { dashboardRepository, type DashboardActivity } from '@/repositories/dashboardRepository';
import { BarChart, COLORS, Donut, HBars, Legend, StackedBar, shortMoney } from './charts';
import { HeroAnimation } from './HeroAnimation';
import { UnsavedQuotationCard } from '@/features/quotation/UnsavedQuotationCard';

const ENTITY: Record<string, { icon: typeof FileText; cls: string; label: string; to?: string }> = {
  quotation: { icon: FileText, cls: 'bg-navy-50 text-navy-700', label: 'Quotation', to: '/quotations' },
  pi: { icon: Receipt, cls: 'bg-teal-50 text-teal-600', label: 'Proforma Invoice', to: '/proforma-invoices' },
  po: { icon: ShoppingCart, cls: 'bg-steel-50 text-steel-600', label: 'Purchase Order' },
  ledger: { icon: BookOpen, cls: 'bg-ink-100 text-ink-600', label: 'Ledger', to: '/ledger' },
  inventory: { icon: Warehouse, cls: 'bg-warning-50 text-warning-700', label: 'Inventory', to: '/inventory' },
  job: { icon: Factory, cls: 'bg-success-50 text-success-700', label: 'Job', to: '/jobs' },
  followup: { icon: PhoneCall, cls: 'bg-navy-50 text-navy-700', label: 'Follow-up', to: '/follow-ups' },
};
const EMAIL_ICON = { icon: Mail, cls: 'bg-steel-50 text-steel-600' };

function Activity({ a }: { a: DashboardActivity }) {
  const cfg = ENTITY[a.entity] ?? ENTITY.quotation;
  const Icon = a.action === 'emailed' ? EMAIL_ICON.icon : cfg.icon;
  const cls = a.action === 'emailed' ? EMAIL_ICON.cls : cfg.cls;
  return (
    <li className="flex items-start gap-3 rounded-xl p-2.5 hover:bg-ink-50 transition-colors">
      <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${cls}`}><Icon className="h-4 w-4" /></div>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-ink-800 leading-snug break-words">{a.label}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-500">
          <span className="font-medium text-ink-700">{a.user}</span>
          {a.role && <Pill tone={a.role === 'admin' ? 'info' : 'muted'}>{a.role === 'admin' ? 'Admin' : 'Staff'}</Pill>}
        </p>
      </div>
      <span className="shrink-0 text-2xs text-ink-400" title={a.at}>{relativeTime(a.at.replace(' ', 'T'))}</span>
    </li>
  );
}

/** Admin dashboard: how the business is doing (12-month trends, quotation pipeline, production, stock) and what everyone has just done. */
export function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data, loading, error, reload } = useLoad(() => dashboardRepository.overview(), []);

  // keep the activity feed fresh without a manual refresh
  useEffect(() => {
    const t = setInterval(reload, 60_000);
    return () => clearInterval(t);
  }, [reload]);

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <div className="space-y-5"><div className="shimmer h-28 rounded-2xl" /><ShimmerGrid count={6} /></div>;

  const k = data.kpis;
  const p = data.pipeline;
  const jobRows = [
    { label: 'New', value: data.jobs.new, color: COLORS.grey },
    { label: 'In production', value: data.jobs.in_production, color: COLORS.navy },
    { label: 'Quality check', value: data.jobs.quality_check, color: COLORS.amber },
    { label: 'Ready for dispatch', value: data.jobs.ready, color: COLORS.green },
    { label: 'On hold', value: data.jobs.on_hold, color: COLORS.red },
  ];

  return (
    <div className="space-y-5 animate-fade-in">
      <HeroAnimation name={user?.full_name ?? ''} fy={data.fy} />

      <UnsavedQuotationCard />

      <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
        <MetricCard label={`Quotations · FY ${data.fy}`} value={k.quotations} icon={<FileText className="h-5 w-5" />} accent="navy" onClick={() => navigate('/quotations')} trend={{ note: '', value: shortMoney(k.quotation_value), up: true }} />
        <MetricCard label="Conversion (won ÷ closed)" value={p.conversion != null ? `${p.conversion}%` : '–'} icon={<Percent className="h-5 w-5" />} accent="teal" onClick={() => navigate('/follow-ups?view=won')} trend={{ note: '', value: `${p.won} won · ${p.lost} lost`, up: (p.conversion ?? 0) >= 50 }} />
        <MetricCard label={`Purchase orders · FY ${data.fy}`} value={k.po_count} icon={<ShoppingCart className="h-5 w-5" />} accent="steel" onClick={() => navigate('/purchase-orders')} trend={{ note: '', value: shortMoney(k.po_value), up: true }} />
        <MetricCard label={`Proforma invoices · FY ${data.fy}`} value={k.pi_count} icon={<Receipt className="h-5 w-5" />} accent="success" onClick={() => navigate('/proforma-invoices')} trend={{ note: '', value: shortMoney(k.pi_value), up: true }} />
        <MetricCard label="Jobs running" value={k.jobs_running} icon={<Factory className="h-5 w-5" />} accent="warning" onClick={() => navigate('/jobs')} trend={k.jobs_overdue > 0 ? { value: `${k.jobs_overdue} overdue`, up: false } : undefined} />
        <MetricCard label="Low / out of stock" value={k.low_stock} icon={<PackageX className="h-5 w-5" />} accent="warning" onClick={() => navigate('/inventory?status=need')} trend={k.follow_ups_overdue > 0 ? { value: `${k.follow_ups_overdue} follow-ups overdue`, up: false } : undefined} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* <Card className="p-5 lg:col-span-2">
          <SectionTitle title="Quotation value, last 12 months" subtitle="Total value quoted each month" icon={<TrendingUp className="h-4 w-4" />}
            action={<Button variant="ghost" size="sm" leftIcon={<RefreshCw className="h-4 w-4" />} onClick={reload}>Refresh</Button>} />
          <div className="mt-3"><BarChart rows={data.months as never} series={[{ key: 'quotation_value', label: 'Quoted value', color: COLORS.navy }]} format={shortMoney} /></div>
          <p className="mt-1 text-xs text-ink-500">{data.months.reduce((a, m) => a + m.quotations, 0)} quotations in these 12 months.</p>
        </Card> */}

        <Card className="p-5">
          <SectionTitle title="Quotation pipeline" subtitle={`Sent quotations, FY ${data.fy}`} icon={<Trophy className="h-4 w-4" />}
            action={<Button variant="ghost" size="sm" onClick={() => navigate('/follow-ups')}>Follow-ups</Button>} />
          <div className="mt-4">
            <StackedBar parts={[
              { label: 'Won', value: p.won, color: COLORS.green }, { label: 'Pending', value: p.pending, color: COLORS.amber },
              { label: 'On hold', value: p.on_hold, color: COLORS.grey }, { label: 'Lost', value: p.lost, color: COLORS.red },
            ]} />
          </div>
          {k.follow_ups_overdue > 0 && <p className="mt-4 flex items-center gap-2 rounded-xl bg-warning-50 px-3 py-2 text-xs text-warning-800"><AlertTriangle className="h-3.5 w-3.5" />{k.follow_ups_overdue} follow-up{k.follow_ups_overdue === 1 ? ' is' : 's are'} overdue.</p>}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <SectionTitle title="POs received vs quotations made" subtitle="Quotations sent each month, and the client POs that came in (by PO date)" icon={<TrendingUp className="h-4 w-4" />}
            action={<Legend items={[{ label: 'Quotations made', color: COLORS.navy }, { label: 'POs received', color: COLORS.green }]} />} />
          <div className="mt-3"><BarChart rows={data.months as never} series={[{ key: 'quotations', label: 'Quotations made', color: COLORS.navy }, { key: 'po_received', label: 'POs received', color: COLORS.green }]} format={(n) => String(Math.round(n))} /></div>
          <p className="mt-2 text-sm text-ink-700">
            <strong>{k.po_received}</strong> PO{k.po_received === 1 ? '' : 's'} received against <strong>{k.quotations}</strong> quotation{k.quotations === 1 ? '' : 's'} in FY {data.fy}
            {k.quotations > 0 ? <> — <strong>{Math.round((k.po_received * 1000) / k.quotations) / 10}%</strong> converted ({shortMoney(k.po_received_value)} of {shortMoney(k.quotation_value)} quoted)</> : null}.
          </p>
          {data.po_received_undated > 0 && (
            <p className="mt-1 flex items-start gap-2 text-xs text-warning-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{data.po_received_undated} quotation{data.po_received_undated === 1 ? ' has' : 's have'} a PO number but no PO date, so {data.po_received_undated === 1 ? 'it is' : 'they are'} counted in the month quoted. Open the quotation and add the PO date to place {data.po_received_undated === 1 ? 'it' : 'them'} correctly.</p>
          )}
        </Card>
        <Card className="p-5">
          <SectionTitle title="Quotations by product" subtitle={`FY ${data.fy}`} />
          <div className="mt-4"><HBars rows={data.products.map((x) => ({ label: x.product, value: x.count, note: shortMoney(x.value) }))} empty="No quotations this year yet." /></div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-1">
          <Card className="p-5">
            <SectionTitle title="Jobs in production" subtitle={`${k.jobs_running} running`} action={<Button variant="ghost" size="sm" onClick={() => navigate('/jobs')}>Open</Button>} />
            <div className="mt-4"><HBars rows={jobRows} empty="No running jobs." /></div>
          </Card>
          <Card className="p-5">
            <SectionTitle title="Stock health" subtitle={`${data.stock.moves_in} receipts · ${data.stock.moves_out} issues in 30 days`} action={<Button variant="ghost" size="sm" onClick={() => navigate('/inventory')}>Open</Button>} />
            <div className="mt-4">
              <Donut centre={String(data.stock.ok + data.stock.low + data.stock.out)} sub="items"
                parts={[{ label: 'Healthy', value: data.stock.ok, color: COLORS.green }, { label: 'Low', value: data.stock.low, color: COLORS.amber }, { label: 'Out', value: data.stock.out, color: COLORS.red }]} />
            </div>
          </Card>
        </div>

        <Card className="p-5 lg:col-span-2">
          <SectionTitle title="Recent activity" subtitle="The 6 most recent things staff and admins did" />
          {data.activity.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-500">Nothing yet. New quotations, invoices, orders, stock and job updates will show up here as people work.</p>
          ) : (
            <ul className="mt-3 space-y-0.5">
              {data.activity.slice(0, 6).map((a, i) => <Activity key={`${a.at}-${i}`} a={a} />)}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
