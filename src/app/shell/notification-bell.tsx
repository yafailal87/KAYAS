import { getTranslations } from 'next-intl/server';
import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import { DockNotificationButton } from './crm/workspace-dock';
import type { SessionUser } from '@/modules/platform-security/auth/session-gate';
import { can } from '@/modules/platform-security/domain/permissions';
import { unreadCount } from '@/modules/platform-security/service/notification-service';

/** Provides the alerts shortcut with the signed-in user's unread count. */
export async function NotificationBell({ user, locale }: { user: SessionUser; locale: string }) {
  if (!getEnv().NOTIFICATIONS_ENABLED || !can(user.role, 'notifications.read')) return null;
  const n = await unreadCount(getPool('app'), user);
  const t = await getTranslations('notifications');
  return (
    <DockNotificationButton
      href={`/${locale}/notifications`}
      title={t('bell', { count: n })}
      label={t('dockLabel')}
      count={n}
    />
  );
}
