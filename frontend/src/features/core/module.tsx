import { Building2, Database, LayoutDashboard, RefreshCw } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import type { AppModule } from '@/app/moduleTypes';
import { useAuth } from '@/auth/AuthContext';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { StaffHomePage } from '@/features/home/StaffHomePage';
import { UpdatePricesPage } from '@/features/pricing/UpdatePricesPage';
import { BomPage } from '@/features/pricing/BomPage';
import { CompanyListPage } from '@/features/companies/CompanyListPage';
import { CompanyQuotationsPage } from '@/features/companies/CompanyQuotationsPage';
import { NotFoundPage } from './NotFoundPage';

/** Admin sees the business dashboard (sales, prices ...); staff see a plain list of the screens they were given. */
function HomeRoute() {
  const { isAdmin } = useAuth();
  return isAdmin ? <DashboardPage /> : <StaffHomePage />;
}

/** Companies list. A company's quotations open for admins and for staff who were given the Quotations screen. */
function CompaniesRoute() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return <CompanyListPage onOpenCompany={can('quotations.view') ? (id) => navigate(`/companies/${id}`) : undefined} />;
}

/** Screens every module relies on: home, companies, prices, BOM upload. */
export const coreModule: AppModule = {
  id: 'core',
  label: 'Core',
  nav: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, order: 10, end: true, access: 'any' },
    { to: '/companies', label: 'Companies', icon: Building2, order: 70, access: 'companies.view' },
    { to: '/pricing', label: 'Update Prices', icon: RefreshCw, order: 80 },
    { to: '/bom', label: 'BOM Upload', icon: Database, order: 90 },
  ],
  routes: [
    { path: '/', element: <HomeRoute />, title: 'Dashboard', access: 'any' },
    { path: '/pricing', element: <UpdatePricesPage />, title: 'Update Prices' },
    // old per-list pages now live inside Update Prices — keep old links working
    { path: '/pricing/materials', element: <Navigate to="/pricing?tab=materials" replace /> },
    { path: '/pricing/motors', element: <Navigate to="/pricing?tab=motors" replace /> },
    { path: '/pricing/gearboxes', element: <Navigate to="/pricing?tab=gearboxes" replace /> },
    { path: '/pricing/stools', element: <Navigate to="/pricing?tab=stools" replace /> },
    { path: '/bom', element: <BomPage />, title: 'BOM Upload' },
    { path: '/companies', element: <CompaniesRoute />, title: 'Companies', access: 'companies.view' },
    { path: '/companies/:id', element: <CompanyQuotationsPage />, title: 'Company', access: 'quotations.view' },
    { path: '/settings', element: <Navigate to="/" replace />, access: 'any' },   // the Settings page was removed; old links land on the dashboard
    { path: '*', element: <NotFoundPage />, access: 'any' },
  ],
};
