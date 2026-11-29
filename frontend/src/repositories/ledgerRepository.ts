import { apiClient } from '@/network/apiClient';
import type { CompanyLedger, LedgerEntryPayload } from '@/models';

export const ledgerRepository = {
  // One company, one financial year. Opening balance = everything before 1 April of that year,
  // so each new year starts by itself with the previous year's closing balance.
  get(companyId: number, fy?: string): Promise<CompanyLedger> {
    const qs = new URLSearchParams({ company_id: String(companyId) });
    if (fy) qs.set('fy', fy);
    return apiClient.get<CompanyLedger>(`/get_company_ledger.php?${qs.toString()}`);
  },
  addEntry(entry: LedgerEntryPayload): Promise<{ id: number }> {
    return apiClient.post<{ id: number }>('/save_ledger_entry.php', entry);
  },
  async removeEntry(id: number): Promise<void> {
    await apiClient.post('/delete_ledger_entry.php', { id });
  },
};
