import { PhoneCall } from 'lucide-react';
import type { AppModule } from '@/app/moduleTypes';
import { FollowUpsPage } from './FollowUpsPage';

/** Quotation follow-ups & analytics. Quotations are admin-only, so this module is too (no `access` = admins only). */
export const followUpsModule: AppModule = {
  id: 'followups',
  label: 'Quotation Follow-ups',
  nav: [{ to: '/follow-ups', label: 'Quotation Follow-ups', icon: PhoneCall, order: 35 }],
  routes: [{ path: '/follow-ups', element: <FollowUpsPage />, title: 'Quotation Follow-ups & Analytics' }],
};
