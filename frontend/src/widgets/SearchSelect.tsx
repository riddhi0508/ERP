import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Clock, Search, X } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { getRecentCompanies, pushRecentCompany, RECENT_SHOWN } from '@/shared/recentCompanies';

export interface SearchOption { value: string; label: string; hint?: string }

interface SearchSelectProps {
  label?: string;
  icon?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  options: SearchOption[];
  placeholder?: string;
  disabled?: boolean;
  /** Lets the person clear the choice (shows a small ×). */
  clearable?: boolean;
  /** Company pickers: on open (before typing) list the 5 most recently viewed companies, and remember what gets picked. */
  recents?: boolean;
  id?: string;
  className?: string;
}

/** Every word typed must appear somewhere in the option (any order, any case) — "asi gland" finds "Asiatic Gland Pvt Ltd". */
function matches(opt: SearchOption, query: string): boolean {
  const hay = `${opt.label} ${opt.hint ?? ''}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

/**
 * Search-as-you-type picker that replaces a long drop-down:
 *  - type any part of the name and the list narrows (partial match, several words allowed)
 *  - ↑ / ↓ move the highlight (↓ also opens the list), Enter picks the highlighted row, Esc closes, Tab leaves
 *  - names that START with the text are listed first
 */
export function SearchSelect({ label, icon, value, onChange, options, placeholder = 'Type to search…', disabled, clearable = true, recents = false, id, className = '' }: SearchSelectProps) {
  const { user } = useAuth();
  const [recentTick, setRecentTick] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const selected = options.find((o) => o.value === value) ?? null;
  const [text, setText] = useState(selected?.label ?? '');
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);   // false = the box shows the chosen name, so show the whole list
  const [active, setActive] = useState(0);
  const [rect, setRect] = useState<{ left: number; top: number; width: number } | null>(null);

  // keep the box in step when the choice changes from outside (e.g. a saved quotation loads)
  useEffect(() => { if (!open) setText(selected?.label ?? ''); }, [selected?.label, open]);

  // newest-first company names, matched to the options this screen has
  const recentOptions = useMemo(() => {
    if (!recents) return [] as SearchOption[];
    const names = getRecentCompanies(user?.id);
    const out: SearchOption[] = [];
    for (const n of names) {
      const o = options.find((x) => x.label.trim().toLowerCase() === n.toLowerCase());
      if (o && !out.includes(o)) out.push(o);
      if (out.length === RECENT_SHOWN) break;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recents, options, user?.id, recentTick]);

  const showingRecents = recents && !(typing && text.trim() !== '') && recentOptions.length > 0;

  const shown = useMemo(() => {
    const q = typing ? text.trim() : '';
    if (!q) return showingRecents ? recentOptions : options.slice(0, 50);
    const ql = q.toLowerCase();
    return options
      .filter((o) => matches(o, q))
      .sort((a, b) => Number(b.label.toLowerCase().startsWith(ql)) - Number(a.label.toLowerCase().startsWith(ql)) || a.label.localeCompare(b.label))
      .slice(0, 50);
  }, [options, text, typing, showingRecents, recentOptions]);

  useEffect(() => { setActive(0); }, [text, typing, open]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = inputRef.current?.getBoundingClientRect();
      if (r) setRect({ left: r.left, top: r.bottom + 4, width: Math.max(r.width, 240) });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open, shown.length]);

  useEffect(() => {
    if (!open) return;
    (listRef.current?.children[active] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function choose(o: SearchOption) {
    if (recents) { pushRecentCompany(user?.id, o.label); setRecentTick((t) => t + 1); }
    onChange(o.value);
    setText(o.label);
    setOpen(false);
    setTyping(false);
  }
  function close() {
    setOpen(false);
    setTyping(false);
    setText(selected?.label ?? '');
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      setActive((a) => Math.min(a + 1, Math.max(shown.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && shown[active]) { e.preventDefault(); choose(shown[active]); }
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); e.stopPropagation(); close(); }
    } else if (e.key === 'Tab') {
      if (open && typing && shown[active]) choose(shown[active]);   // tabbing away with a typed search takes the top match
      else close();
    }
  }

  const activeId = open && shown[active] ? `${listId}-${active}` : undefined;

  return (
    <div className={`block ${className}`}>
      {label && <label htmlFor={id ?? listId + '-input'} className="block text-xs font-medium text-ink-600 mb-1.5">{label}</label>}
      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400">{icon ?? <Search className="h-4 w-4" />}</span>
        <input
          ref={inputRef}
          id={id ?? listId + '-input'}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          autoComplete="off"
          disabled={disabled}
          value={text}
          placeholder={placeholder}
          onFocus={(e) => { setOpen(true); e.currentTarget.select(); }}
          onChange={(e) => { setText(e.target.value); setTyping(true); setOpen(true); }}
          onKeyDown={onKeyDown}
          onBlur={() => setTimeout(close, 120)}
          className="h-11 w-full rounded-2xl border border-ink-200 bg-white pl-10 pr-16 text-sm text-ink-900 placeholder:text-ink-400 outline-none transition-all focus:border-steel-400 focus:ring-2 focus:ring-teal-500/20 disabled:bg-ink-50"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {clearable && selected && !disabled && (
            <button type="button" tabIndex={-1} aria-label="Clear" onMouseDown={(e) => { e.preventDefault(); onChange(''); setText(''); setTyping(false); inputRef.current?.focus(); }}
              className="grid h-7 w-7 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700"><X className="h-3.5 w-3.5" /></button>
          )}
          <button type="button" tabIndex={-1} aria-label="Show list" onMouseDown={(e) => { e.preventDefault(); setOpen((v) => !v); inputRef.current?.focus(); }}
            className="grid h-7 w-7 place-items-center rounded-lg text-ink-400 hover:bg-ink-100"><ChevronDown className="h-4 w-4" /></button>
        </div>
      </div>
      {open && rect && createPortal(
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          style={{ position: 'fixed', left: rect.left, top: rect.top, width: rect.width }}
          className="z-[70] max-h-64 overflow-y-auto rounded-2xl border border-ink-200 bg-white p-1 shadow-xl"
        >
          {showingRecents && <li className="flex items-center gap-1.5 px-3 pb-1 pt-2 text-2xs font-semibold uppercase tracking-wide text-ink-400" aria-hidden="true"><Clock className="h-3 w-3" />Recently viewed</li>}
          {shown.length === 0 && <li className="px-3 py-2.5 text-sm text-ink-500">No match for “{text.trim()}”</li>}
          {shown.map((o, i) => (
            <li
              key={o.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.value === value}
              onMouseDown={(e) => { e.preventDefault(); choose(o); }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer rounded-xl px-3 py-2 text-sm ${i === active ? 'bg-navy-700 text-white' : 'text-ink-800'} ${o.value === value && i !== active ? 'font-semibold' : ''}`}
            >
              <span>{o.label}</span>
              {o.hint && <span className={`ml-2 text-xs ${i === active ? 'text-navy-100' : 'text-ink-500'}`}>{o.hint}</span>}
            </li>
          ))}
          {showingRecents && <li className="px-3 pb-2 pt-1.5 text-xs text-ink-400" aria-hidden="true">Type to search every company…</li>}
        </ul>,
        document.body,
      )}
    </div>
  );
}
