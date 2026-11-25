import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { getPool } from '@/lib/db/pools';
import { isRealDate } from '@/modules/ledger';
import {
  getDelayStats,
  getDispatchDay,
  getTimingBoard,
  listDrivers,
  listTruckDefaultDrivers,
} from '@/modules/operations';
import { TimingBoardPanel } from '@/modules/operations/ui/timing-board';
import { DispatchBoard } from '@/modules/operations/ui/dispatch-board';
import { DriverForm } from '@/modules/operations/ui/driver-form';
import { formatM3 } from '@/modules/operations/ui/format';
import { TruckDefaults } from '@/modules/operations/ui/truck-defaults';

/** 2026-10-23 → 23/10/2026 */
const formatDate = (iso: string): string => iso.split('-').reverse().join('/');
import { canActor } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { Button, EmptyState, Input, PageHeader, StatusPill, Table, Td, Th } from '@/ui';
import {
  createDriverAction,
  postponeTripAction,
  reassignTripAction,
  saveDispatchAction,
  setTripEstimateAction,
  setTruckDefaultDriverAction,
} from './actions';

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The day's dispatch: each order of the day cut into truck rotations, with truck, driver and times. Quantities and times only. */
export default async function DispatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ date?: string; saved?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'dispatch.read');
  const [query, clock] = await Promise.all([searchParams, getRequestClock()]);
  const today = clock.today();
  const date = query.date && isRealDate(query.date) ? query.date : today;
  const pool = getPool('app');
  const [day, t] = await Promise.all([
    getDispatchDay(pool, user, date, { today }),
    getTranslations('operations'),
  ]);
  if (!day.ok)
    return (
      <div>
        <PageHeader title={t('dispatch.title')} />
        <p className="text-sm text-danger" role="alert">
          {t('dispatch.errors.INVALID')}
        </p>
      </div>
    );
  const canWrite = canActor(user, 'dispatch.write');
  const canDrivers = canActor(user, 'drivers.write');
  // T5: the timing of the day, for the roles that may read it (the database refuses every other role, and a plant manager sees his plant).
  const timingRoles: readonly string[] = ['owner', 'app_admin', 'plant_manager'];
  const canReadTiming = timingRoles.includes(user.role);
  const [drivers, truckDefaults, timing, stats] = await Promise.all([
    listDrivers(pool, user),
    listTruckDefaultDrivers(pool, user),
    canReadTiming ? getTimingBoard(pool, user, date, clock.now().getTime()) : null,
    canReadTiming ? getDelayStats(pool, user, addDays(date, -13), date) : null,
  ]);
  const routeLabels: Record<string, string> = {};
  for (const truck of timing?.trucks ?? [])
    for (const b of truck.trips)
      routeLabels[`${b.trip.plantId ?? ''}|${b.trip.zoneId ?? ''}`] = b.trip.zoneName ?? '—';

  return (
    <div className="space-y-10">
      <PageHeader title={t('dispatch.title')} />
      <form
        method="get"
        className="form-band flex flex-wrap items-end gap-2"
        data-testid="dispatch-date-form"
      >
        <label className="block">
          <span className="field-label">{t('dispatch.date')}</span>
          <Input type="date" name="date" defaultValue={date} dir="ltr" data-testid="dispatch-date" />
        </label>
        <Button type="submit" variant="secondary">
          {t('dispatch.show')}
        </Button>
      </form>

      <section aria-labelledby="day-orders-title">
        <h2 id="day-orders-title" className="mb-3 text-xl">
          {t('dispatch.ordersTitle')}
        </h2>
        {day.value.orders.length === 0 ? (
          <EmptyState title={t('dispatch.noOrders')} data-testid="dispatch-no-orders" />
        ) : (
          <Table data-testid="dispatch-orders">
            <thead>
              <tr>
                <Th>{t('loads.order')}</Th>
                <Th>{t('loads.type')}</Th>
                <Th>{t('loads.place')}</Th>
                <Th numeric>{t('dispatch.oneWay')}</Th>
                <Th numeric>{t('loads.remaining')}</Th>
              </tr>
            </thead>
            <tbody>
              {day.value.orders.map((o) => (
                <tr key={o.orderId} data-testid={`day-order-${o.orderCode}`}>
                  <Td>
                    <bdi dir="ltr">{o.orderCode}</bdi>
                    <br />
                    <bdi dir="ltr" className="text-sm text-muted">
                      {o.clientCode}
                    </bdi>
                    {o.dueDate && (
                      <StatusPill status="late">
                        {t('dispatch.overdue', { date: formatDate(o.dueDate) })}
                      </StatusPill>
                    )}
                  </Td>
                  <Td>
                    <bdi dir="ltr">{o.typeLabel}</bdi>
                  </Td>
                  <Td>{[o.siteLabel, o.zoneName].filter(Boolean).join(' · ') || '—'}</Td>
                  <Td numeric>{o.oneWayMin === null ? '—' : <bdi dir="ltr">{o.oneWayMin} min</bdi>}</Td>
                  <Td numeric>
                    <bdi dir="ltr">{formatM3(o.remainingL)} m³</bdi>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      {query.saved && /^\d{1,3}$/.test(query.saved) && (
        <p role="status" className="text-sm font-semibold" data-testid="dispatch-message">
          {t('dispatch.saved', { count: Number(query.saved) })}
        </p>
      )}

      {timing && (
        <TimingBoardPanel
          key={`timing-${date}-${timing.trucks.map((x) => x.trips.map((b) => b.trip.tripId + Object.keys(b.trip.steps).length).join(',')).join(';')}`}
          trucks={timing.trucks}
          estimates={timing.estimates}
          routeLabels={routeLabels}
          movable={{
            trucks: day.value.trucks.filter((k) => k.available).map((k) => ({ id: k.id, code: k.code })),
            drivers: day.value.drivers.map((d) => ({ id: d.id, code: d.code, name: d.name })),
          }}
          canAct={canWrite && canReadTiming}
          stats={stats}
          reassign={reassignTripAction}
          postpone={postponeTripAction}
          setEstimate={setTripEstimateAction}
        />
      )}

      <DispatchBoard
        key={`${date}-${day.value.saved.map((s) => s.key).join(',')}`}
        day={day.value}
        canWrite={canWrite}
        save={saveDispatchAction}
      />

      <section aria-labelledby="drivers-title">
        <h2 id="drivers-title" className="mb-3 text-xl">
          {t('dispatch.driversTitle')}
        </h2>
        {drivers.length === 0 ? (
          <p className="text-sm text-muted" data-testid="drivers-none">
            {t('dispatch.driversNone')}
          </p>
        ) : (
          <ul className="text-sm" data-testid="drivers-list">
            {drivers.map((d) => (
              <li key={d.id} className="row-item" data-testid={`driver-${d.code}`}>
                <bdi dir="ltr">{d.code}</bdi> · {d.name}
              </li>
            ))}
          </ul>
        )}
        {canDrivers && (
          <div className="mt-3">
            <DriverForm create={createDriverAction} />
          </div>
        )}
      </section>

      <section aria-labelledby="defaults-title">
        <h2 id="defaults-title" className="mb-1 text-xl">
          {t('dispatch.defaultsTitle')}
        </h2>
        <p className="mb-3 text-sm text-muted">{t('dispatch.defaultsIntro')}</p>
        <TruckDefaults
          trucks={truckDefaults.filter((k) => k.truckStatus === 'active')}
          drivers={drivers.filter((d) => d.status === 'active')}
          canWrite={canDrivers}
          save={setTruckDefaultDriverAction}
        />
      </section>
    </div>
  );
}
