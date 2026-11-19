import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { getRequestClock } from '@/app/request-clock';
import type { DockPreviewData, DockPreviewKind } from '@/app/shell/crm/dock-preview';
import { routing, type Locale } from '@/i18n/routing';
import { getPool } from '@/lib/db/pools';
import { allowRead } from '@/lib/read-limit';
import { getEnv } from '@/lib/server-env';
import { addDaysIso, getInvoiceQueue } from '@/modules/ledger';
import { getDispatchDay, getOfficeDispatch, getVolumeAnalytics } from '@/modules/operations';
import { clockText } from '@/modules/operations/domain/dispatch';
import {
  authorize,
  can,
  listMyNotifications,
  type Permission,
  type SessionUser,
  unreadCount,
} from '@/modules/platform-security';
import { currentAuthState } from '@/modules/platform-security/next';

const querySchema = z.object({
  kind: z.enum(['planning', 'invoices', 'volumes', 'notifications']),
  locale: z.enum(routing.locales),
});
const permissions = {
  planning: 'dispatch.read',
  invoices: 'invoices.queue',
  volumes: 'analytics.read',
  notifications: 'notifications.read',
} as const satisfies Record<DockPreviewKind, Permission>;
const previewLimit = 5;

interface PreviewContext {
  user: SessionUser;
  pool: ReturnType<typeof getPool>;
  locale: Locale;
}

const isoDate = (value: string) => new Date(`${value}T00:00:00Z`);
const formatCount = (value: number, locale: Locale) => new Intl.NumberFormat(locale).format(value);
const volume = (litres: number, locale: Locale) =>
  `${new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(litres / 1000)} ${locale === 'fr' ? 'm³' : 'م³'}`;

async function planningPreview({ user, pool, locale }: PreviewContext, office: boolean) {
  const [clock, t] = await Promise.all([
    getRequestClock(),
    getTranslations({ locale, namespace: 'operations' }),
  ]);
  const today = clock.today();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    isoDate(today),
  );
  const summary = (count: number) => `${date} · ${t('dispatch.rotations')} ${formatCount(count, locale)}`;
  const empty = t('officeDispatch.none');

  if (office) {
    const result = await getOfficeDispatch(pool, user, today);
    if (!result.ok) return null;
    return {
      summary: summary(result.value.length),
      empty,
      items: result.value.slice(0, previewLimit).map((trip) => ({
        id: trip.tripId,
        title: `${trip.truckCode} · ${trip.clientName}`,
        detail: [
          clockText(trip.loadMin),
          trip.siteLabel ?? trip.zoneName,
          trip.step ? t(`trips.step.${trip.step}`) : t('officeDispatch.planned'),
        ]
          .filter(Boolean)
          .join(' · '),
        value: volume(trip.volumeL, locale),
      })),
    } satisfies DockPreviewData;
  }

  const result = await getDispatchDay(pool, user, today, { today });
  if (!result.ok) return null;
  return {
    summary: summary(result.value.saved.length),
    empty,
    items: result.value.saved.slice(0, previewLimit).map((trip) => ({
      id: trip.key,
      title: `${trip.truckCode} · ${trip.orderCode}`,
      detail: [clockText(trip.loadMin), trip.driverName].filter(Boolean).join(' · '),
      value: volume(trip.volumeL, locale),
    })),
  } satisfies DockPreviewData;
}

async function invoicesPreview({ user, pool, locale }: PreviewContext): Promise<DockPreviewData> {
  const [clients, t] = await Promise.all([
    getInvoiceQueue(pool, user),
    getTranslations({ locale, namespace: 'ledger.invoiceQueue' }),
  ]);
  const loads = clients.flatMap((client) =>
    client.deliveries.map((delivery) => ({ delivery, clientName: client.clientName })),
  );
  loads.sort((a, b) => b.delivery.deliveredAt.localeCompare(a.delivery.deliveredAt));
  return {
    summary: `${t('summary', { count: loads.length })} · ${volume(
      clients.reduce((sum, client) => sum + client.totalVolumeL, 0),
      locale,
    )}`,
    empty: t('none'),
    items: loads.slice(0, previewLimit).map(({ delivery, clientName }) => ({
      id: delivery.deliveryId,
      title: `${delivery.blNo} · ${clientName}`,
      detail: delivery.typeLabel,
      value: volume(delivery.volumeL, locale),
    })),
  };
}

async function volumesPreview({ user, pool, locale }: PreviewContext): Promise<DockPreviewData | null> {
  const [clock, t] = await Promise.all([
    getRequestClock(),
    getTranslations({ locale, namespace: 'operations.analytics' }),
  ]);
  const to = clock.today();
  const from = addDaysIso(to, -89);
  const result = await getVolumeAnalytics(pool, user, { from, to, period: 'month', dimension: 'type' });
  if (!result.ok) return null;

  const totals = new Map<string, { title: string; litres: number }>();
  let total = 0;
  for (const row of result.value.volume) {
    const type = totals.get(row.key);
    totals.set(row.key, { title: row.label, litres: (type?.litres ?? 0) + row.volumeL });
    total += row.volumeL;
  }
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const period = formatter.formatRange(isoDate(from), isoDate(to));
  return {
    summary: `${period} · ${volume(total, locale)}`,
    empty: t('none'),
    items: [...totals]
      .sort(([, a], [, b]) => b.litres - a.litres)
      .slice(0, previewLimit)
      .map(([id, type]) => ({ id, title: type.title, value: volume(type.litres, locale) })),
  };
}

async function notificationsPreview({ user, pool, locale }: PreviewContext): Promise<DockPreviewData> {
  const [items, unread, t] = await Promise.all([
    listMyNotifications(pool, user, previewLimit),
    unreadCount(pool, user),
    getTranslations({ locale, namespace: 'notifications' }),
  ]);
  return {
    summary: t('bell', { count: unread }),
    empty: t('empty'),
    items: items.map((item) => ({
      id: item.id,
      title: t(`kind.${item.kind}`),
      detail: Object.values(item.params)
        .filter((part) => part !== null)
        .slice(0, 3)
        .join(' · '),
      unread: !item.read,
    })),
  };
}

const json = (body: DockPreviewData | { error: string }, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

/** The preview reads the same role-scoped records as the full modules and returns only the visible summary. */
// @permission dispatch.read | dispatch.read_office | invoices.queue | analytics.read | notifications.read
export async function GET(request: Request): Promise<Response> {
  const site = request.headers.get('sec-fetch-site');
  if (site === 'cross-site' || site === 'same-site') return json({ error: 'FORBIDDEN' }, 403);
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return json({ error: 'INVALID' }, 400);
  const { kind, locale } = query.data;
  if (kind === 'notifications' && !getEnv().NOTIFICATIONS_ENABLED) return json({ error: 'NOT_FOUND' }, 404);

  const pool = getPool('app');
  const state = await currentAuthState();
  const office =
    kind === 'planning' &&
    state.kind === 'authenticated' &&
    !can(state.user.role, 'dispatch.read') &&
    can(state.user.role, 'dispatch.read_office');
  const permission = office ? 'dispatch.read_office' : permissions[kind];
  const allowed = await authorize(permission, { getState: async () => state, appPool: pool });
  if (!allowed.ok) return json({ error: allowed.reason }, allowed.reason === 'UNAUTHENTICATED' ? 401 : 403);
  if (!allowRead(`workspace-preview:${allowed.user.id}`, Date.now())) return json({ error: 'TOO_MANY' }, 429);

  const context = { pool, user: allowed.user, locale };
  const loaders = {
    planning: () => planningPreview(context, office),
    invoices: () => invoicesPreview(context),
    volumes: () => volumesPreview(context),
    notifications: () => notificationsPreview(context),
  } satisfies Record<DockPreviewKind, () => Promise<DockPreviewData | null>>;
  const preview = await loaders[kind]();
  return preview ? json(preview) : json({ error: 'UNAVAILABLE' }, 503);
}
