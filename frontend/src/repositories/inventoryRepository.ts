import { apiClient } from '@/network/apiClient';

export type StockStatus = 'ok' | 'low' | 'out';
export type MoveType = 'in' | 'out' | 'adjust';

export interface InventoryItem {
  id: number;
  item_code: string;
  name: string;
  category: string;
  unit: string;
  location: string;
  current_stock: number;
  min_stock: number;
  notes: string;
  is_active: boolean;
  status: StockStatus;
}
export interface InventorySummary { items: number; low: number; out: number; movements_today: number }
export interface StockMovement {
  id: number; item_id: number; item_code: string; item_name: string; unit: string;
  move_type: MoveType; qty: number; balance_after: number; reference: string; job_id: number | null; job_no: string | null;
  remark: string; by_name: string | null; created_at: string;
}
export interface ItemPayload {
  id?: number; item_code: string; name: string; category: string; unit: string; location: string; min_stock: number; notes: string; opening_stock?: number;
}

export const inventoryRepository = {
  summary: () => apiClient.get<InventorySummary>('/inventory_api.php?action=summary'),
  list: (f: { search?: string; status?: string; category?: string } = {}) => {
    const qs = new URLSearchParams({ action: 'list' });
    if (f.search) qs.set('search', f.search);
    if (f.status) qs.set('status', f.status);
    if (f.category) qs.set('category', f.category);
    return apiClient.get<{ items: InventoryItem[]; categories: string[] }>(`/inventory_api.php?${qs}`);
  },
  movements: (itemId?: number, limit = 150) =>
    apiClient.get<StockMovement[]>(`/inventory_api.php?action=movements&limit=${limit}${itemId ? `&item_id=${itemId}` : ''}`),
  saveItem: (p: ItemPayload) => apiClient.post<{ id: number }>('/inventory_api.php?action=save_item', p),
  archive: (id: number, is_active: boolean) => apiClient.post<Record<string, never>>('/inventory_api.php?action=archive_item', { id, is_active }),
  move: (p: { item_id: number; move_type: MoveType; qty: number; reference: string; remark: string }) =>
    apiClient.post<{ balance: number }>('/inventory_api.php?action=move', p),
};
