import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppLayout } from '@/widgets/AppLayout';
import { ToastProvider } from '@/widgets/Toast';
import { WizardProvider } from '@/features/quotation/WizardContext';
import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { RequireAccess } from '@/auth/RequireAccess';
import { LoginPage } from '@/features/auth/LoginPage';
import { DocumentEmailProvider } from '@/shared/email/DocumentEmailProvider';
import { navItems, routes } from '@/app/modules';

// The shell. Pages, sidebar entries and top-bar titles all come from the module registry (app/modules.ts);
// who may see what comes from the login (auth/) and each module's `access` setting.
function Gate() {
  const { status } = useAuth();
  if (status === 'loading') {
    return <div className="min-h-screen grid place-items-center bg-ink-100 text-sm text-ink-500">Loading…</div>;
  }
  if (status !== 'ready') return <LoginPage />;
  return (
    <WizardProvider>
      <DocumentEmailProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout nav={navItems} routes={routes} />}>
            {routes.map((r) => (
              <Route key={r.path} path={r.path} element={<RequireAccess access={r.access}>{r.element}</RequireAccess>} />
            ))}
          </Route>
        </Routes>
      </BrowserRouter>
      </DocumentEmailProvider>
    </WizardProvider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </ToastProvider>
  );
}
