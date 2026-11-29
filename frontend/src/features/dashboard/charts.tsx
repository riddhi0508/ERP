import { useState } from 'react';

/** Small dependency-free SVG charts for the dashboard. Every chart scales to its container and gives a text equivalent for screen readers. */

export const COLORS = { navy: '#2b4a7a', teal: '#14b8a6', steel: '#5e8aae', amber: '#f59e0b', red: '#ef4444', green: '#22c55e', grey: '#94a3b8' };

/** 1,23,456 -> "₹1.2 L", 2,50,00,000 -> "₹2.5 Cr" */
export function shortMoney(n: number): string {
  const a = Math.abs(n);
  const s = a >= 1e7 ? `${+(a / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `${+(a / 1e5).toFixed(2)} L` : a >= 1e3 ? `${+(a / 1e3).toFixed(1)} K` : `${Math.round(a)}`;
  return `${n < 0 ? '−' : ''}₹${s}`;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

interface Series { key: string; label: string; color: string }

/** Grouped vertical bars over time (e.g. 12 months). */
export function BarChart({ rows, series, format, height = 220 }: { rows: Array<Record<string, number | string>>; series: Series[]; format: (n: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, L = 46, R = 8, T = 10, B = 24;
  const max = niceMax(Math.max(0, ...rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0))));
  const iw = W - L - R, ih = H - T - B;
  const gw = iw / Math.max(rows.length, 1);
  const bw = Math.min(26, (gw * 0.72) / series.length);
  const y = (v: number) => T + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={series.map((s) => s.label).join(', ') + ' by month'}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e2e8ef" strokeDasharray={t === 0 ? '' : '3 4'} />
          <text x={L - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="#64748b">{format(t)}</text>
        </g>
      ))}
      {rows.map((r, i) => {
        const cx = L + gw * i + gw / 2;
        return (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <rect x={L + gw * i} y={T} width={gw} height={ih} fill={hover === i ? '#eef2f7' : 'transparent'} />
            {series.map((s, k) => {
              const v = Number(r[s.key]) || 0;
              const x = cx - (bw * series.length) / 2 + k * bw;
              return <rect key={s.key} x={x + 1} y={y(v)} width={bw - 2} height={Math.max(ih - (y(v) - T), 0)} rx="3" fill={s.color}><title>{`${r.label} — ${s.label}: ${format(v)}`}</title></rect>;
            })}
            <text x={cx} y={H - 7} textAnchor="middle" fontSize="10.5" fill={hover === i ? '#0f172a' : '#64748b'}>{String(r.label)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Lines over time. */
export function LineChart({ rows, series, format, height = 220 }: { rows: Array<Record<string, number | string>>; series: Series[]; format: (n: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, L = 46, R = 12, T = 10, B = 24;
  const max = niceMax(Math.max(0, ...rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0))));
  const iw = W - L - R, ih = H - T - B;
  const x = (i: number) => L + (rows.length <= 1 ? iw / 2 : (iw * i) / (rows.length - 1));
  const y = (v: number) => T + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={series.map((s) => s.label).join(' and ') + ' by month'}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e2e8ef" strokeDasharray={t === 0 ? '' : '3 4'} />
          <text x={L - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="#64748b">{format(t)}</text>
        </g>
      ))}
      {series.map((s) => (
        <g key={s.key}>
          <path d={rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(Number(r[s.key]) || 0)}`).join(' ')} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          {rows.map((r, i) => <circle key={i} cx={x(i)} cy={y(Number(r[s.key]) || 0)} r={hover === i ? 4.5 : 3} fill="#fff" stroke={s.color} strokeWidth="2"><title>{`${r.label} — ${s.label}: ${format(Number(r[s.key]) || 0)}`}</title></circle>)}
        </g>
      ))}
      {rows.map((r, i) => (
        <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
          <rect x={x(i) - iw / rows.length / 2} y={T} width={iw / rows.length} height={ih} fill="transparent" />
          <text x={x(i)} y={H - 7} textAnchor="middle" fontSize="10.5" fill={hover === i ? '#0f172a' : '#64748b'}>{String(r.label)}</text>
        </g>
      ))}
    </svg>
  );
}

/** Horizontal bars with a label and a count on each row. */
export function HBars({ rows, empty = 'Nothing to show yet.' }: { rows: Array<{ label: string; value: number; color?: string; note?: string }>; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0 || rows.every((r) => r.value === 0)) return <p className="text-sm text-ink-500 py-6 text-center">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-ink-800 truncate">{r.label}</span>
            <span className="tabular-nums text-ink-600 shrink-0">{r.value}{r.note ? <span className="text-xs text-ink-400"> · {r.note}</span> : null}</span>
          </div>
          <div className="mt-1 h-2.5 rounded-full bg-ink-100 overflow-hidden"><div className="h-full rounded-full transition-all duration-700" style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? COLORS.navy }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** One stacked bar split into coloured parts, with a legend. */
export function StackedBar({ parts }: { parts: Array<{ label: string; value: number; color: string }> }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (total === 0) return <p className="text-sm text-ink-500 py-4 text-center">No quotations have been sent yet.</p>;
  return (
    <div>
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-ink-100" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
        {parts.filter((p) => p.value > 0).map((p) => <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${p.value}`} />)}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} /><span className="text-ink-700">{p.label}</span><span className="ml-auto tabular-nums text-ink-900 font-medium">{p.value}</span></li>
        ))}
      </ul>
    </div>
  );
}

/** Ring chart with the total in the middle. */
export function Donut({ parts, centre, sub }: { parts: Array<{ label: string; value: number; color: string }>; centre: string; sub: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const R = 52, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 140 140" className="h-32 w-32 shrink-0 -rotate-90" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="#eef2f6" strokeWidth="16" />
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => {
          const len = (p.value / total) * C;
          const el = <circle key={p.label} cx="70" cy="70" r={R} fill="none" stroke={p.color} strokeWidth="16" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} />;
          offset += len;
          return el;
        })}
        <g transform="rotate(90 70 70)"><text x="70" y="70" textAnchor="middle" fontSize="26" fontWeight="700" fill="#0f172a">{centre}</text><text x="70" y="88" textAnchor="middle" fontSize="10" fill="#64748b">{sub}</text></g>
      </svg>
      <ul className="space-y-1.5 text-sm min-w-0">
        {parts.map((p) => <li key={p.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: p.color }} /><span className="text-ink-700">{p.label}</span><span className="ml-2 tabular-nums font-medium text-ink-900">{p.value}</span></li>)}
      </ul>
    </div>
  );
}

export function Legend({ items }: { items: Array<{ label: string; color: string }> }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-600">
      {items.map((i) => <span key={i.label} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.label}</span>)}
    </div>
  );
}
