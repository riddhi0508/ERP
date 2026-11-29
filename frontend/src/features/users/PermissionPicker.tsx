import { Lock } from 'lucide-react';
import type { AccessCatalog, CatalogModule } from '@/auth/types';

/** On / off switch used by the access screens. */
export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={['relative h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-navy-700' : 'bg-ink-300', disabled ? 'opacity-50' : ''].join(' ')}
    >
      <span className={['absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-5' : ''].join(' ')} />
    </button>
  );
}

/**
 * The per-module checkboxes (Quotations, Proforma Invoice, Purchase Order, Company, Company Ledger, Inventory, Production Jobs ...)
 * with quick-start presets and the "see amounts" switch. The list comes from the server (api/auth_common.php -> erp_catalog()),
 * so a module added there appears here — and in "Add a person" — with no screen change.
 * Used both when adding a person and when editing one, so the two can never drift apart.
 */
export function PermissionPicker({ catalog, perms, onChange }: { catalog: AccessCatalog; perms: Set<string>; onChange: (next: Set<string>) => void }) {
  const amountsOn = perms.has(catalog.amounts_key);
  const countFor = (m: CatalogModule) => m.actions.filter((a) => perms.has(`${m.key}.${a.key}`)).length;

  function toggle(key: string) {
    const next = new Set(perms);
    if (next.has(key)) next.delete(key); else next.add(key);
    onChange(next);
  }

  function toggleAmounts() {
    const next = new Set(perms);
    if (next.has(catalog.amounts_key)) {
      next.delete(catalog.amounts_key);
      // modules that carry money cannot stay on without it
      for (const m of catalog.modules) if (m.needs_amounts) for (const a of m.actions) next.delete(`${m.key}.${a.key}`);
    } else {
      next.add(catalog.amounts_key);
    }
    onChange(next);
  }

  function toggleModule(m: CatalogModule) {
    const next = new Set(perms);
    const all = m.actions.every((a) => next.has(`${m.key}.${a.key}`));
    for (const a of m.actions) {
      if (all) next.delete(`${m.key}.${a.key}`); else next.add(`${m.key}.${a.key}`);
    }
    if (!all && m.needs_amounts) next.add(catalog.amounts_key);
    onChange(next);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-ink-500">Start from:</span>
        {catalog.presets.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => onChange(new Set(p.permissions))}
            className="h-8 rounded-full border border-ink-200 bg-white px-3.5 text-xs font-medium text-navy-700 hover:border-steel-400 hover:bg-ink-50"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex items-start gap-3 rounded-2xl border border-ink-200 bg-ink-50/60 p-4">
        <Switch checked={amountsOn} onChange={toggleAmounts} label={catalog.amounts_label} />
        <div>
          <p className="text-sm font-semibold text-ink-900">{catalog.amounts_label}</p>
          <p className="text-xs text-ink-500 mt-0.5">{catalog.amounts_help}</p>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-ink-200">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="bg-ink-50 text-left text-xs text-ink-500">
              <th className="px-4 py-2.5 font-medium">Screen</th>
              <th className="px-4 py-2.5 font-medium">Allowed actions</th>
            </tr>
          </thead>
          <tbody>
            {catalog.modules.map((m) => {
              const blocked = m.needs_amounts && !amountsOn;
              const n = countFor(m);
              return (
                <tr key={m.key} className="border-t border-ink-100 align-top">
                  <td className="px-4 py-3.5 w-[44%]">
                    <p className="font-semibold text-ink-900">{m.label}</p>
                    <p className="text-xs text-ink-500 mt-0.5">{m.description}</p>
                    {blocked && <p className="mt-1.5 text-xs text-warning-700">Needs "{catalog.amounts_label}" switched on.</p>}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      {m.actions.map((a) => {
                        const key = `${m.key}.${a.key}`;
                        return (
                          <label key={key} className={['flex items-center gap-2 text-sm', blocked ? 'text-ink-300' : 'text-ink-800 cursor-pointer'].join(' ')}>
                            <input type="checkbox" className="h-4 w-4 accent-navy-700" disabled={blocked} checked={perms.has(key)} onChange={() => toggle(key)} />
                            {a.label}
                          </label>
                        );
                      })}
                      <button type="button" disabled={blocked} onClick={() => toggleModule(m)} className="text-xs font-medium text-steel-600 hover:text-navy-700 disabled:text-ink-300">
                        {n === m.actions.length ? 'Clear all' : 'Select all'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-4 flex items-start gap-2 text-xs text-ink-500">
        <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
        <span>Never available to staff, whatever is ticked: {catalog.locked.join(', ')}.</span>
      </p>
    </div>
  );
}
