import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/widgets/Button';
import { Modal } from '@/widgets/Modal';
import { TextField } from '@/widgets/Field';
import { useToast } from '@/widgets/Toast';
import { priceAddRepository, type PriceComponent } from '@/repositories';

/** Per-component wording, so the dialog says "Add motor" under Motors, "Add MOC" under MOC Prices, and so on. */
const TEXT: Record<PriceComponent, { noun: string; nameLabel: string; example: string; priceLabel: string }> = {
  motors: { noun: 'motor', nameLabel: 'Motor name', example: 'e.g. 15 HP X 1440 RPM', priceLabel: 'Price (₹)' },
  gearboxes: { noun: 'gearbox', nameLabel: 'Gearbox model', example: 'e.g. VF110', priceLabel: 'Price (₹)' },
  stools: { noun: 'stool', nameLabel: 'Capacity', example: 'e.g. 8 KL', priceLabel: 'Price (₹)' },
  seals: { noun: 'seal', nameLabel: 'Capacity', example: 'e.g. 12 KL', priceLabel: 'Price (₹)' },
  materials: { noun: 'MOC', nameLabel: 'Material (MOC)', example: 'e.g. SS 310', priceLabel: 'Rate per kg (₹)' },
};

/** The "Add" button shown in the header of every price component. Adds a new entry, then refreshes that list. */
export function AddPriceButton({ component, onAdded }: { component: PriceComponent; onAdded: () => void }) {
  const t = TEXT[component];
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function close() { setOpen(false); setName(''); setPrice(''); setError(''); setSaving(false); }

  async function save() {
    setError('');
    if (!name.trim()) { setError(`Enter the ${t.nameLabel.toLowerCase()}.`); return; }
    const n = Number(price);
    if (price.trim() === '' || !Number.isFinite(n) || n < 0) { setError('Enter a valid price.'); return; }
    setSaving(true);
    try {
      await priceAddRepository.add(component, name, n);
      toast.notify(`${t.noun[0].toUpperCase()}${t.noun.slice(1)} “${name.trim()}” added`);
      onAdded();
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add it.');
      setSaving(false);
    }
  }

  return (
    <>
      <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Add</Button>
      {open && (
        <Modal title={`Add ${t.noun}`} onClose={close}>
          <div className="space-y-3" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}>
            <TextField label={t.nameLabel} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t.example} maxLength={100} />
            <TextField label={t.priceLabel} type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          {error && <p className="mt-3 text-sm text-danger-600" role="alert">{error}</p>}
          <div className="mt-5 flex justify-end gap-2.5">
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button loading={saving} onClick={() => void save()}>Add {t.noun}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
