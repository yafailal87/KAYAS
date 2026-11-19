import { z } from 'zod';
import type { LlmToolSpec } from '@/lib/ai/llm-provider';
import { can, policyRoleOf, type Role } from '@/modules/platform-security';
import { draftToolsFor } from './drafts/registry';
import type { AssistantTool, ReadToolName } from '../domain/tool-types';
import { consumptionVariance } from './tools/consumption-variance';
import { deliveriesToday } from './tools/deliveries-today';
import { findDocument } from './tools/find-document';
import { forecast } from './tools/forecast';
import { nextLoad } from './tools/next-load';
import { openInvoices } from './tools/open-invoices';
import { orderChain } from './tools/order-chain';
import { purchaseStatus } from './tools/purchase-status';
import { stockAndCover } from './tools/stock-and-cover';
import { uninvoicedBls } from './tools/uninvoiced-bls';

/** The catalogue (SPEC-assistant §5). Fixed in code: the model cannot add a tool, and a role sees only its own column. */
export const TOOLS: readonly AssistantTool[] = [
  deliveriesToday,
  stockAndCover,
  uninvoicedBls,
  openInvoices,
  forecast,
  nextLoad,
  orderChain,
  findDocument,
  purchaseStatus,
  consumptionVariance,
];

export const findTool = (name: string): AssistantTool | undefined => TOOLS.find((t) => t.name === name);

const demoRoleTools = new Set<ReadToolName>(['deliveries_today', 'stock_and_cover', 'uninvoiced_bls']);

/** These reads accept a V1 role through its mapped matrix row after checking its own screen permissions. */
export function canUseReadTool(tool: AssistantTool, role: Role): boolean {
  if (tool.roles.includes(role)) return true;
  if (!demoRoleTools.has(tool.name)) return false;
  const policyRole = policyRoleOf(role);
  return (
    policyRole !== null &&
    tool.roles.includes(policyRole) &&
    tool.permissions.some((permission) => can(role, permission))
  );
}

/** The tools a role may be offered: not in the list sent to the model means not callable (defence in depth at call time). */
export const toolsFor = (role: Role): AssistantTool[] => TOOLS.filter((tool) => canUseReadTool(tool, role));

/** What the model is offered: the read tools and the draft tools of the role, each with a closed schema. */
export function toolSpecsFor(role: Role, { readOnly = false }: { readOnly?: boolean } = {}): LlmToolSpec[] {
  const drafts = readOnly ? [] : draftToolsFor(role);
  return [...toolsFor(role), ...drafts].map((t) => ({
    name: t.name,
    description: t.description,
    parameters: z.toJSONSchema(t.params) as Record<string, unknown>,
  }));
}
