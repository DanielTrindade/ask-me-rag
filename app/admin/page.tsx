import { AdminShell } from '@/components/admin/admin-shell';
import { redirect } from 'next/navigation';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { AdminSourcesPanel } from '@/components/admin/admin-sources-panel';
import { hasAdminSession } from '@/lib/admin-session';
import { t } from '@/lib/i18n';

// The session check reads a cookie per request; without this the build
// prerenders the page and freezes the logged-out redirect as a static 307.
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!(await hasAdminSession())) {
    redirect('/admin/login');
  }

  return (
    <AdminShell page="documents">
      <VStack gap={8}>
        <VStack gap={2}>
          <Heading className="admin-title" level={1} type="display-3">
            {t('pt', 'admin.title')}
          </Heading>
          <Text as="p" color="secondary">
            {t('pt', 'admin.subtitle')}
          </Text>
        </VStack>

        <AdminSourcesPanel
          locale="pt"
          help={
            <Card variant="muted" padding={5}>
              <details className="admin-help">
                <summary>{t('pt', 'admin.helpTitle')}</summary>
                <VStack className="admin-help-content" gap={5}>
                  <VStack gap={2}>
                    <Heading level={3}>{t('pt', 'admin.securityTitle')}</Heading>
                    <Text as="p" color="secondary">
                      {t('pt', 'admin.securityBody')}
                    </Text>
                  </VStack>
                  <VStack gap={2}>
                    <Heading level={3}>{t('pt', 'admin.flowTitle')}</Heading>
                    <Text as="p" color="secondary">
                      {t('pt', 'admin.flowBody')}
                    </Text>
                  </VStack>
                </VStack>
              </details>
            </Card>
          }
        />
      </VStack>
    </AdminShell>
  );
}
