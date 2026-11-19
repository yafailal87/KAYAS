import { cache } from 'react';
import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import { canFinance } from '@/modules/finance/domain/permissions';
import { financeEnabled } from '@/modules/finance/service/request';
import type { Role } from '@/modules/platform-security/domain/permissions';
import type { WorkspaceFeatures } from './nav-model';

export const workspaceFeatures = cache(async (role: Role): Promise<WorkspaceFeatures> => {
  const env = getEnv();
  return {
    cancellations: env.CANCELLATIONS_ENABLED,
    documents: env.DOCUMENTS_V1_ENABLED,
    finance:
      canFinance(role, 'finance.export') && env.FINANCE_ENABLED && (await financeEnabled(getPool('app'))),
  };
});
