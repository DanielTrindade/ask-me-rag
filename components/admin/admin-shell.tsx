import Link from 'next/link';
import type { ReactNode } from 'react';
import { AppBrand } from '@/components/brand/app-brand';
import { t } from '@/lib/i18n';

type AdminPage = 'login' | 'documents' | 'observability';

export function AdminShell({ page, children }: { page: AdminPage; children: ReactNode }) {
  const login = page === 'login';
  const contentClass = login ? 'login-content' : page === 'observability'
    ? 'admin-content observability-page'
    : 'admin-content';
  return (
    <div className="admin-shell">
      <header className="admin-header">
        <nav aria-label={t('pt', 'nav.primary')}>
          <Link href="/" aria-label="Daniel Trindade"><AppBrand /></Link>
          {!login && (
            <div className="admin-tabs">
              <Link href="/admin" aria-current={page === 'documents' ? 'page' : undefined}>
                Documentos
              </Link>
              <Link href="/admin/observability" aria-current={page === 'observability' ? 'page' : undefined}>
                Observabilidade
              </Link>
            </div>
          )}
          <Link href="/" className="admin-return">{t('pt', 'login.back')}</Link>
          {!login && (
            <form action="/api/admin/logout" method="post">
              <button type="submit">{t('pt', 'admin.logout')}</button>
            </form>
          )}
        </nav>
      </header>
      <main className={contentClass}>
        {children}
      </main>
    </div>
  );
}
