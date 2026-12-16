import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { AuthPage } from './pages/AuthPage';
import { WorkspacePage } from './pages/WorkspacePage';
import { DomainsPage } from './pages/DomainsPage';
import { ApiDocsPage } from './pages/ApiDocsPage';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminAccountsPage } from './pages/admin/AdminAccountsPage';
import { AdminCatchallPage } from './pages/admin/AdminCatchallPage';
import { AdminDomainsPage } from './pages/admin/AdminDomainsPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';
import type { NavPage } from './types/api';

export function App() {
  const { account, loading } = useAuth();
  const [page, setPage] = useState<NavPage>('workspace');

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 dark:bg-[#090d16] text-slate-500 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
        <span>正在初始化工作台...</span>
      </div>
    );
  }

  if (!account) {
    return <AuthPage />;
  }

  const effectivePage: NavPage =
    page.startsWith('admin-') && !account.is_admin ? 'workspace' : page;

  return (
    <AppShell page={effectivePage} onNavigate={setPage}>
      {effectivePage === 'workspace' && <WorkspacePage />}
      {effectivePage === 'domains' && <DomainsPage />}
      {effectivePage === 'api-docs' && <ApiDocsPage />}
      {effectivePage === 'admin-overview' && <AdminOverviewPage onNavigate={setPage} />}
      {effectivePage === 'admin-accounts' && <AdminAccountsPage />}
      {effectivePage === 'admin-catchall' && <AdminCatchallPage />}
      {effectivePage === 'admin-domains' && <AdminDomainsPage />}
      {effectivePage === 'admin-settings' && <AdminSettingsPage />}
    </AppShell>
  );
}
