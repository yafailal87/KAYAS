import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Icon } from '@/app/shell/crm/icons';
import { linkIcon } from '@/app/shell/crm/navigation-icons';
import { buildConfigurationSections, type ConfigurationSectionId } from '@/app/shell/nav-model';
import { workspaceFeatures } from '@/app/shell/workspace-features';
import { currentRenderAuthState } from '@/modules/platform-security/auth/request-state';
import { PageHeader } from '@/ui';

const sectionIcons: Record<ConfigurationSectionId, string> = {
  concrete: 'box',
  pricing: 'trend',
  references: 'layers',
  rules: 'settings',
  billing: 'file',
};

/** @permission At least one available Configuration screen, filtered by its existing guard. */
export default async function ConfigurationPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const state = await currentRenderAuthState();
  if (state.kind !== 'authenticated') notFound();
  const t = await getTranslations();
  const sections = buildConfigurationSections(
    state.user.role,
    locale,
    (key) => t(key as never),
    await workspaceFeatures(state.user.role),
    state.user.publicEditor,
  );
  if (!sections.length) notFound();

  return (
    <div data-testid="configuration-overview">
      <PageHeader title={t('shell.nav.configuration')} />
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sections.map(({ id, label, links }) => (
          <section key={id} className="module-surface m-0 overflow-hidden" aria-labelledby={`settings-${id}`}>
            <div className="flex items-center gap-3 border-b border-rule bg-band/60 px-4 py-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface text-forest">
                <Icon name={sectionIcons[id]} />
              </span>
              <h2 id={`settings-${id}`} className="text-base">
                {label}
              </h2>
            </div>
            <ul className="divide-y divide-rule">
              {links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    data-testid={`configuration-${link.testId}`}
                    className="flex min-h-11 items-center gap-3 px-4 py-2.5 hover:bg-band focus-visible:-outline-offset-2"
                  >
                    <span className="text-muted">
                      <Icon name={linkIcon(link.testId, 'configuration')} size={16} />
                    </span>
                    <span className="flex-1">{link.label}</span>
                    <span className="text-forest rtl:rotate-180">
                      <Icon name="right" size={15} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
