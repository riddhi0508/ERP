import { useState } from 'react';
import { Settings2, Building2, Save, Server, HelpCircle } from 'lucide-react';
import { Card, SectionTitle } from '@/widgets/Card';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { useToast } from '@/widgets/Toast';
import { companyRepository } from '@/repositories';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? '';

export function SettingsPage() {
  const toast = useToast();
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [location, setLocation] = useState('');
  const [pincode, setPincode] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      // Saves the company via company_api.php?action=insert (form-encoded).
      await companyRepository.insert({
        company_name: company,
        company_address: address,
        pincode,
        location,
        company_email: email,
        company_phone: phone,
      });
      toast.notify('Company saved to company_list');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error';
      toast.notify(`Failed to save company: ${msg}`, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 animate-fade-in max-w-3xl mx-auto">
      <Card className="p-5 sm:p-6">
        <SectionTitle
          title="Company Profile"
          subtitle="Appears on generated quotations & PDF headers"
          icon={<Building2 className="h-5 w-5" />}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
          <TextField label="Company Name" value={company} onChange={(e) => setCompany(e.target.value)} className="sm:col-span-2" />
          <TextField label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <TextField label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextField label="Address" value={address} onChange={(e) => setAddress(e.target.value)} className="sm:col-span-2" />
          <TextField label="Location" value={location} onChange={(e) => setLocation(e.target.value)} />
          <TextField label="Pincode" value={pincode} onChange={(e) => setPincode(e.target.value)} />
        </div>
        <div className="flex justify-end mt-5">
          <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={save}>
            Save Profile
          </Button>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle
          title="Backend Connection"
          subtitle="PHP API integration status"
          icon={<Server className="h-5 w-5" />}
        />
        <div className="mt-4 space-y-3">
          <Row label="API Base URL" value={apiBaseUrl} status={apiBaseUrl ? 'ok' : 'warning'} />
          <Row label="Material API" value="get_materials.php · update_material.php" status="ok" />
          <Row label="Motor API" value="get_motor.php · update_motor.php" status="ok" />
          <Row label="Gearbox API" value="get_gearbox.php · update_gearbox.php" status="ok" />
          <Row label="Stool API" value="get_stool.php · update_stool.php" status="ok" />
          <Row label="Company API" value="company_api.php" status="ok" />
          <Row label="Quotation API" value="save_quotation.php" status="ok" />
          <Row label="BOM Template" value="get_anfd_3kl.php (ANFD/3kl only)" status="warning" />
        </div>
        <p className="text-xs text-ink-500 mt-4 flex items-start gap-2">
          <HelpCircle className="h-4 w-4 shrink-0 mt-0.5" />
          Set <code className="font-mono text-ink-700">VITE_API_BASE_URL</code> in your <code className="font-mono text-ink-700">.env</code> to point at the folder containing your PHP files. BOM templates are currently only implemented for ANFD · Monoblock · 3kl — other configs fall back to manual entry.
        </p>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle
          title="Preferences"
          subtitle="Application behaviour"
          icon={<Settings2 className="h-5 w-5" />}
        />
        <div className="mt-4 space-y-3">
          <Toggle label="Live BOM recalculation" defaultOn />
          <Toggle label="Auto-save quotations" defaultOn />
          <Toggle label="Confirm before price updates" />
        </div>
      </Card>
    </div>
  );
}

function Row({ label, value, status }: { label: string; value: string; status: 'ok' | 'warning' | 'pending' }) {
  const dot = status === 'ok' ? 'bg-success-500' : status === 'warning' ? 'bg-warning-500' : 'bg-ink-300';
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-ink-100 last:border-0">
      <span className="text-sm text-ink-700">{label}</span>
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-ink-600">{value}</span>
        <span className={`h-2 w-2 rounded-full ${dot}`} />
      </div>
    </div>
  );
}

function Toggle({ label, defaultOn = false }: { label: string; defaultOn?: boolean }) {
  const [on, setOn] = useState(defaultOn);
  return (
    <button
      onClick={() => setOn((v) => !v)}
      className="flex items-center justify-between w-full py-2"
    >
      <span className="text-sm text-ink-700">{label}</span>
      <span
        className={[
          'relative h-6 w-11 rounded-full transition-colors',
          on ? 'bg-teal-500' : 'bg-ink-200',
        ].join(' ')}
      >
        <span
          className={[
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
            on ? 'left-[22px]' : 'left-0.5',
          ].join(' ')}
        />
      </span>
    </button>
  );
}

export function NotFoundPage() {
  return (
    <div className="grid place-items-center py-24 text-center">
      <div>
        <p className="text-6xl font-bold text-navy-800">404</p>
        <p className="text-ink-500 mt-2">The page you're looking for doesn't exist.</p>
        <Button className="mt-5" onClick={() => (window.location.href = '/')}>Back to Dashboard</Button>
      </div>
    </div>
  );
}
