import { useState } from 'react';
import { Modal } from '@/widgets/Modal';
import { Button } from '@/widgets/Button';
import { TextField } from '@/widgets/Field';
import { SelectField } from '@/widgets/FormControls';
import { useToast } from '@/widgets/Toast';
import { inventoryRepository, type InventoryItem, type MoveType } from '@/repositories/inventoryRepository';

const LABEL: Record<MoveType, string> = { in: 'Stock in (received)', out: 'Stock out (issued)', adjust: 'Adjust to counted stock' };

/** Record stock in, stock out, or a corrected physical count. The server refuses to take out more than is in stock. */
export function StockMoveDialog({ item, initialType, onClose, onSaved }: { item: InventoryItem; initialType: MoveType; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [type, setType] = useState<MoveType>(initialType);
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const n = Number(amount);
  const after = Number.isFinite(n) && amount !== '' ? (type === 'in' ? item.current_stock + n : type === 'out' ? item.current_stock - n : n) : null;

  async function save() {
    setError('');
    if (amount === '' || !Number.isFinite(n)) { setError('Enter the quantity.'); return; }
    setSaving(true);
    try {
      const r = await inventoryRepository.move({ item_id: item.id, move_type: type, qty: n, reference, remark });
      toast.notify(`${item.name}: stock is now ${r.balance} ${item.unit}`);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setSaving(false);
    }
  }

  return (
    <Modal title={item.name} onClose={onClose}>
      <p className="text-sm text-ink-600 mb-3">In stock now: <strong className="text-ink-900">{item.current_stock} {item.unit}</strong></p>
      <div className="space-y-3" onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') void save(); }}>
        <SelectField label="What happened" value={type} onChange={(v) => setType(v as MoveType)} options={(Object.keys(LABEL) as MoveType[]).map((k) => ({ value: k, label: LABEL[k] }))} />
        <TextField label={type === 'adjust' ? `Counted stock (${item.unit})` : `Quantity (${item.unit})`} autoFocus type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <TextField label="Reference (PO / job / challan no.)" value={reference} onChange={(e) => setReference(e.target.value)} />
        <TextField label={type === 'adjust' ? 'Reason (required)' : 'Remark (optional)'} value={remark} onChange={(e) => setRemark(e.target.value)} />
        {after !== null && <p className={`text-xs ${after < 0 ? 'text-danger-600' : 'text-ink-500'}`}>Stock after this entry: {after} {item.unit}{after >= 0 && after <= item.min_stock ? ' — at or below the minimum' : ''}</p>}
      </div>
      {error && <p className="mt-3 text-sm text-danger-600" role="alert">{error}</p>}
      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button loading={saving} onClick={() => void save()}>Save</Button>
      </div>
    </Modal>
  );
}
