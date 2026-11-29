import { useState } from 'react';
import { Modal } from '@/widgets/Modal';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { useToast } from '@/widgets/Toast';
import { inventoryRepository, type InventoryItem } from '@/repositories/inventoryRepository';

/** Add a new stock item, or edit one. (Stock itself only changes through stock in / out, so the log stays trustworthy.) */
export function ItemDialog({ item, onClose, onSaved }: { item: InventoryItem | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [code, setCode] = useState(item?.item_code ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [category, setCategory] = useState(item?.category ?? '');
  const [unit, setUnit] = useState(item?.unit ?? 'Nos');
  const [location, setLocation] = useState(item?.location ?? '');
  const [min, setMin] = useState(String(item?.min_stock ?? ''));
  const [opening, setOpening] = useState('');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    if (!name.trim() || !code.trim()) { setError('Enter the item code and name.'); return; }
    setSaving(true);
    try {
      await inventoryRepository.saveItem({
        id: item?.id, item_code: code, name, category, unit, location, notes,
        min_stock: Number(min) || 0, opening_stock: item ? undefined : Number(opening) || 0,
      });
      toast.notify(item ? 'Item updated' : 'Item added');
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setSaving(false);
    }
  }

  return (
    <Modal title={item ? `Edit ${item.name}` : 'Add stock item'} onClose={onClose} size="lg">
      <div className="grid gap-3 sm:grid-cols-2" onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') void save(); }}>
        <TextField label="Item code" autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. SS316-PLT-10" />
        <TextField label="Item name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. SS316 plate 10 mm" />
        <TextField label="Category" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Plates, Fasteners, Motors…" />
        <TextField label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Nos, Kg, Mtr" />
        <TextField label="Storage location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Rack / bin" />
        <TextField label="Minimum stock (alert level)" type="number" min={0} value={min} onChange={(e) => setMin(e.target.value)} />
        {!item && <TextField label="Opening stock" type="number" min={0} value={opening} onChange={(e) => setOpening(e.target.value)} />}
        <div className={item ? 'sm:col-span-2' : ''}><TextField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </div>
      {error && <p className="mt-3 text-sm text-danger-600" role="alert">{error}</p>}
      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button loading={saving} onClick={() => void save()}>{item ? 'Save changes' : 'Add item'}</Button>
      </div>
    </Modal>
  );
}
