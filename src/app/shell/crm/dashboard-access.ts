import type { SessionUser } from '@/modules/platform-security/auth/session-gate';
import { can } from '@/modules/platform-security/domain/permissions';

export function canSeeCrmDashboard(user: SessionUser) {
  return (
    can(user.role, 'orders.read_money') &&
    can(user.role, 'invoices.read') &&
    can(user.role, 'quotes.read') &&
    can(user.role, 'analytics.read') &&
    can(user.role, 'analytics.money')
  );
}
