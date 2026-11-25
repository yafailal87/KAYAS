import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getRequestClock } from '@/app/request-clock';
import { getPool } from '@/lib/db/pools';
import { listTripBlPhotos } from '@/modules/field';
import { addDaysIso, isRealDate } from '@/modules/ledger';
import { listDeliveryExceptions, listTrips } from '@/modules/operations';
import { TripBoard } from '@/modules/operations/ui/trip-board';
import { canActor } from '@/modules/platform-security';
import { requirePagePermission } from '@/modules/platform-security/next';
import { Button, Input, PageHeader } from '@/ui';
import { TripLive } from '@/modules/operations/ui/trip-live';
import { DeliveryExceptions } from '@/modules/operations/ui/delivery-exceptions';
import {
  confirmTripDeliveredAction,
  confirmTripStageAction,
  correctTripStageAction,
  recordTripStepAction,
} from './actions';

/** The day's rotations on a phone: one tap per step (loaded, departed, arrived, unloading started and finished, back). */
export default async function TripsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requirePagePermission(locale, 'trips.read');
  const [query, clock] = await Promise.all([searchParams, getRequestClock()]);
  const today = clock.today();
  const date = query.date && isRealDate(query.date) ? query.date : today;
  const pool = getPool('app');
  // The photos of signed BLs the drivers sent for this day (a link each; the file is opened through its own checked route).
  const [trips, photos, exceptions, t] = await Promise.all([
    listTrips(pool, user, date),
    canActor(user, 'driver_bl_photos.read') ? listTripBlPhotos(pool, user, date) : [],
    listDeliveryExceptions(pool, user, { from: addDaysIso(date, -7), to: date }),
    getTranslations('operations.trips'),
  ]);
  if (!trips.ok)
    return (
      <div>
        <PageHeader title={t('title')} />
        <p className="text-sm text-danger" role="alert">
          {t('errors.INVALID')}
        </p>
      </div>
    );
  return (
    <div className="space-y-6">
      <PageHeader title={t('title')} />
      <form method="get" className="form-band flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="field-label">{t('date')}</span>
          <Input type="date" name="date" defaultValue={date} dir="ltr" data-testid="trips-date" />
        </label>
        <Button type="submit" variant="secondary">
          {t('show')}
        </Button>
      </form>
      <TripLive date={date} />
      <TripBoard
        trips={trips.value}
        canTrack={canActor(user, 'trips.track')}
        canCorrect={canActor(user, 'trips.correct')}
        date={date}
        record={recordTripStepAction}
        correct={correctTripStageAction}
        confirmDelivered={confirmTripDeliveredAction}
        confirmStage={confirmTripStageAction}
      />
      {exceptions.ok && <DeliveryExceptions items={exceptions.value} />}
      {photos.length > 0 && (
        <section data-testid="bl-photos" className="space-y-1">
          <h2 className="text-lg font-semibold">{t('blPhotos')}</h2>
          <ul className="text-sm">
            {photos.map((p) => (
              <li key={p.id}>
                <a
                  href={`/${locale}/trips/bl-photo/${p.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                  data-testid={`bl-photo-${p.id}`}
                >
                  <bdi dir="ltr">{p.orderCode}</bdi> · {t('blPhotoN', { n: p.seq })}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
