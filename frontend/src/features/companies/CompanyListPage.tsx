import { useMemo, useState } from 'react';
import { Building2, Plus, Pencil, Phone, Mail, MapPin, Receipt, X } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { SearchField, TextField } from '@/widgets/Field';
import { ShimmerGrid } from '@/widgets/Shimmer';
import { EmptyState, ErrorState } from '@/widgets/State';
import { useToast } from '@/widgets/Toast';
import { useAuth } from '@/auth/AuthContext';
import { useAsyncList } from '@/features/pricing/useAsyncList';
import { companyRepository } from '@/repositories';
import type { Company } from '@/models';

// Browse / add / edit companies against company_api.php. Parity with
// lib/company_list_page.dart, which had no React equivalent before.

const emptyForm: Omit<Company, 'company_id'> = {
  company_name: '',
  company_address: '',
  pincode: '',
  location: '',
  company_email: '',
  company_phone: '',
  gst_number: '',
};

// 2-digit state code · 10-character PAN · entity digit · "Z" · check character (same rule as company_api.php)
const GSTIN_PATTERN = /^(0[1-9]|[1-2][0-9]|3[0-8]|9[79])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function CompanyListPage({ onOpenCompany }: { onOpenCompany?: (companyId: number) => void } = {}) {
  const toast = useToast();
  const { can } = useAuth();
  const canAdd = can('companies.create');
  const canEdit = can('companies.edit');
  const { items, loading, error, reload, setItem } = useAsyncList<Company>(
    () => companyRepository.list(),
    (a, b) => a.company_id === b.company_id,
  );
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Company | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (c) =>
        c.company_name.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q),
    );
  }, [items, query]);

  function openAdd() {
    setForm(emptyForm);
    setAdding(true);
  }

  function openEdit(c: Company) {
    setForm({
      company_name: c.company_name,
      company_address: c.company_address,
      pincode: c.pincode,
      location: c.location,
      company_email: c.company_email,
      company_phone: c.company_phone,
      gst_number: c.gst_number ?? '',
    });
    setEditing(c);
  }

  function closeDialog() {
    setAdding(false);
    setEditing(null);
  }

  async function submit() {
    if (!form.company_name.trim()) {
      toast.notify('Company name is required', 'error');
      return;
    }
    const gst = (form.gst_number ?? '').trim().toUpperCase();
    if (gst && !GSTIN_PATTERN.test(gst)) {
      toast.notify('GST number must be 15 characters, e.g. 24AOHPP7393E1ZO', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const updated: Company = { ...editing, ...form, gst_number: gst };
        await companyRepository.update(updated);
        setItem(updated);
        toast.notify(`${updated.company_name} updated`);
      } else {
        await companyRepository.insert({ ...form, gst_number: gst });
        toast.notify(`${form.company_name} added`);
        reload();
      }
      closeDialog();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      toast.notify(`Failed to save company: ${msg}`, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (error) return <ErrorState message="Couldn't load companies from the server." onRetry={reload} />;
  if (loading)
    return (
      <div className="space-y-5">
        <div className="shimmer h-20 rounded-2xl" />
        <ShimmerGrid count={6} />
      </div>
    );

  return (
    <div className="space-y-5 animate-fade-in">
      <Card className="p-5">
        <SectionTitle
          title="Company List"
          subtitle="Customers and vendors shared by every module"
          icon={<Building2 className="h-5 w-5" />}
          action={
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block w-56">
                <SearchField value={query} onChange={setQuery} placeholder="Search company or location…" />
              </div>
              {canAdd && (
                <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
                  Add Company
                </Button>
              )}
            </div>
          }
        />
        <div className="sm:hidden mt-3">
          <SearchField value={query} onChange={setQuery} placeholder="Search company or location…" />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            title="No companies found"
            description={query ? `Nothing matches "${query}".` : 'Add your first customer to get started.'}
            action={canAdd ? { label: 'Add Company', onClick: openAdd } : undefined}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => (
            <Card
              key={c.company_id}
              className={onOpenCompany ? 'p-4 cursor-pointer transition-shadow hover:shadow-nav' : 'p-4'}
              onClick={onOpenCompany ? () => onOpenCompany(c.company_id) : undefined}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink-900 truncate">{c.company_name}</p>
                  <p className="text-xs text-ink-500 mt-0.5 flex items-center gap-1">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{c.location || '—'}{c.pincode ? ` · ${c.pincode}` : ''}</span>
                  </p>
                </div>
                {canEdit && (
                <button
                  onClick={(e) => { e.stopPropagation(); openEdit(c); }}
                  className="grid place-items-center h-8 w-8 rounded-lg text-ink-400 hover:text-navy-700 hover:bg-ink-100 transition-colors shrink-0"
                  aria-label="Edit company"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                )}
              </div>
              <div className="mt-3 pt-3 border-t border-ink-100 space-y-1.5 text-xs text-ink-600">
                <p className="flex items-center gap-1.5"><Phone className="h-3 w-3 text-ink-400 shrink-0" /> {c.company_phone || '—'}</p>
                <p className="flex items-center gap-1.5"><Mail className="h-3 w-3 text-ink-400 shrink-0" /> {c.company_email || '—'}</p>
                <p className="flex items-center gap-1.5"><Receipt className="h-3 w-3 text-ink-400 shrink-0" /> GST: {c.gst_number || '—'}</p>
              </div>
            </Card>
          ))}
        </div>
      )}

      {(adding || editing) && (
        <CompanyFormDialog
          title={editing ? 'Edit Company' : 'Add Company'}
          form={form}
          saving={saving}
          onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
          onSubmit={submit}
          onCancel={closeDialog}
        />
      )}
    </div>
  );
}

interface CompanyFormDialogProps {
  title: string;
  form: Omit<Company, 'company_id'>;
  saving: boolean;
  onChange: (patch: Partial<Omit<Company, 'company_id'>>) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

function CompanyFormDialog({ title, form, saving, onChange, onSubmit, onCancel }: CompanyFormDialogProps) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy-900/40 backdrop-blur-sm px-4 animate-fade-in">
      <div className="w-full max-w-md rounded-3xl bg-white shadow-nav p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-ink-900">{title}</h3>
          <button onClick={onCancel} className="grid place-items-center h-8 w-8 rounded-lg text-ink-400 hover:bg-ink-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3.5">
          <TextField label="Company Name" value={form.company_name} onChange={(e) => onChange({ company_name: e.target.value })} />
          <TextField label="Address" value={form.company_address} onChange={(e) => onChange({ company_address: e.target.value })} />
          <div className="grid grid-cols-2 gap-3.5">
            <TextField label="Location" value={form.location} onChange={(e) => onChange({ location: e.target.value })} />
            <TextField label="Pincode" value={form.pincode} onChange={(e) => onChange({ pincode: e.target.value })} />
          </div>
          <TextField label="Email" type="email" value={form.company_email} onChange={(e) => onChange({ company_email: e.target.value })} />
          <TextField label="Phone" value={form.company_phone} onChange={(e) => onChange({ company_phone: e.target.value })} />
          <TextField
            label="GST Number"
            value={form.gst_number ?? ''}
            maxLength={15}
            placeholder="e.g. 24AOHPP7393E1ZO"
            onChange={(e) => onChange({ gst_number: e.target.value.toUpperCase().replace(/\s/g, '') })}
          />
        </div>
        <div className="flex items-center justify-end gap-2.5 mt-6">
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button loading={saving} onClick={onSubmit}>Save</Button>
        </div>
      </div>
    </div>
  );
}
