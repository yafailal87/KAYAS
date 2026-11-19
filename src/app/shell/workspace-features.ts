import { cache } from 'react';
import { getPool } from '@/lib/db/pools';
import { getEnv } from '@/lib/server-env';
import { canFinance, financeEnabled } from '@/modules/finance';
import type { Role } from '@/modules/platform-security';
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
