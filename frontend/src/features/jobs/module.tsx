import { Factory } from 'lucide-react';
import type { AppModule } from '@/app/moduleTypes';
import { JobsPage } from './JobsPage';

/** Production Jobs: running jobs, status, dispatch dates, client / order. Staff-assignable (see erp_catalog() in api/auth_common.php). */
export const jobsModule: AppModule = {
  id: 'jobs',
  label: 'Production Jobs',
  nav: [{ to: '/jobs', label: 'Job Runnings', icon: Factory, order: 46, access: 'jobs.view' }],
  routes: [{ path: '/jobs', element: <JobsPage />, title: 'Job Runnings & Production Status', access: 'jobs.view' }],
};
