import { AdminShell } from '@/components/admin/admin-shell';
import { redirect } from 'next/navigation';
import { ObservabilityMonitor } from '@/components/admin/observability-monitor';
import { hasAdminSession } from '@/lib/admin-session';

export const dynamic = 'force-dynamic';

export default async function ObservabilityPage() {
  if (!(await hasAdminSession())) redirect('/admin/login');

  return (
    <AdminShell page="observability">
      <ObservabilityMonitor />
    </AdminShell>
  );
}
