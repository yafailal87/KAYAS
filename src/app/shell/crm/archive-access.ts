import { hostedKayasArchiveEnabled } from '@/lib/kayas-archive-profile';
import { localPilotEnabled } from '@/lib/local-pilot';
import { can, type SessionUser } from '@/modules/platform-security';

export function kayasArchiveEnabled(): boolean {
  return localPilotEnabled() || hostedKayasArchiveEnabled();
}

function canUseArchive(user: SessionUser): boolean {
  return (
    !user.reenrolRequired &&
    (localPilotEnabled() ||
      (hostedKayasArchiveEnabled() && user.twoFactorEnabled && !user.localPilotPasswordSession))
  );
}

export function canReadKayasHistory(user: SessionUser): boolean {
  return (
    canUseArchive(user) &&
    can(user.role, 'history.admin') &&
    can(user.role, 'parties.read') &&
    can(user.role, 'statements.client')
  );
}

export function canReadOriginalDocuments(user: SessionUser): boolean {
  return canUseArchive(user) && user.role === 'owner' && can(user.role, 'documents.read');
}
