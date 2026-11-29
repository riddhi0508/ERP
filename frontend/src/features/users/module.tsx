import { UserCog } from 'lucide-react';
import type { AppModule } from '@/app/moduleTypes';
import { UsersPage } from './UsersPage';
import { UserEditorPage } from './UserEditorPage';

/** Staff & Access: the admin creates accounts and decides, per person, which screens and actions they get. Admin only. */
export const usersModule: AppModule = {
  id: 'users',
  label: 'Staff & Access',
  nav: [{ to: '/users', label: 'Staff & Access', icon: UserCog, order: 95 }],
  routes: [
    { path: '/users', element: <UsersPage />, title: 'Staff & Access' },
    { path: '/users/:id', element: <UserEditorPage />, title: 'Staff & Access' },
  ],
};
