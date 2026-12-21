import { AdminShell } from '@/components/admin/admin-shell';
import { LoginForm } from '@/components/admin/login-form';

export default function AdminLoginPage() {
  return (
    <AdminShell page="login">
      <LoginForm />
    </AdminShell>
  );
}
