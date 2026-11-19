import { clientsHref } from '@/i18n/client-paths';
import { canFinance } from '@/modules/finance/domain/permissions';
import { can, type Permission, type Role } from '@/modules/platform-security/domain/permissions';

/** One link of the navigation. `path` is relative to the locale ('' = home). */
interface NavDef {
  path: string;
  labelKey: string;
  testId: string;
  /** Permission needed to see the link; a function for the few role-only pages. */
  allowed: Permission | ((role: Role) => boolean);
  feature?: keyof WorkspaceFeatures;
}
interface SectionDef<Id extends string = string> {
  id: Id;
  items: NavDef[];
}
interface GroupDef {
  id: 'dashboard' | 'sales' | 'purchases' | 'finance' | 'production' | 'configuration' | 'administration';
  items: NavDef[];
  folders?: SectionDef[];
}

export type WorkspaceFeatures = { cancellations: boolean; documents: boolean; finance: boolean };
export type ConfigurationSectionId = 'concrete' | 'pricing' | 'references' | 'rules' | 'billing';

const CONFIGURATION: SectionDef<ConfigurationSectionId>[] = [
  {
    id: 'concrete',
    items: [
      {
        path: '/master-data/concrete-types',
        labelKey: 'masterData.concreteTypes.link',
        testId: 'concrete-types-link',
        allowed: 'recettes.read',
      },
      {
        path: '/master-data/recettes',
        labelKey: 'masterData.recettes.link',
        testId: 'recettes-link',
        allowed: 'recettes.read',
      },
      {
        path: '/master-data/components',
        labelKey: 'configuration.components',
        testId: 'components-link',
        allowed: 'components.read',
      },
    ],
  },
  {
    id: 'pricing',
    items: [
      {
        path: '/master-data/selling-prices',
        labelKey: 'masterData.sellingPrices.link',
        testId: 'selling-prices-link',
        allowed: 'selling_prices.read',
      },
      {
        path: '/master-data/purchase-prices',
        labelKey: 'masterData.purchasePrices.link',
        testId: 'purchase-prices-link',
        allowed: 'purchase_prices.read',
      },
      {
        path: '/credit-limits',
        labelKey: 'creditLimits.link',
        testId: 'credit-limits-link',
        allowed: 'credit_limit.write',
      },
      {
        path: '/costs',
        labelKey: 'costs.link',
        testId: 'costs-link',
        allowed: 'costs.manage',
      },
    ],
  },
  {
    id: 'references',
    items: [
      {
        path: '/master-data/plants',
        labelKey: 'masterData.plants.link',
        testId: 'plants-link',
        allowed: 'plants.read',
      },
      {
        path: '/master-data/zones',
        labelKey: 'configuration.deliveryZones',
        testId: 'zones-link',
        allowed: 'zones.read',
      },
      {
        path: '/company',
        labelKey: 'ledger.company.title',
        testId: 'company-link',
        allowed: 'company.read',
      },
    ],
  },
  {
    id: 'rules',
    items: [
      {
        path: '/configuration/rules',
        labelKey: 'configuration.businessRules',
        testId: 'business-rules-link',
        allowed: 'parameters.read',
      },
      {
        path: '/configuration/stock',
        labelKey: 'configuration.stockThresholds',
        testId: 'stock-settings-link',
        allowed: (role) => can(role, 'stock.read') && can(role, 'stock.threshold'),
      },
    ],
  },
  {
    id: 'billing',
    items: [
      {
        path: '/configuration/invoicing',
        labelKey: 'configuration.invoiceSettings',
        testId: 'invoice-settings-link',
        allowed: (role) =>
          can(role, 'documents.read') && (can(role, 'documents.policy') || can(role, 'documents.sequence')),
        feature: 'documents',
      },
      {
        path: '/configuration/cancellations',
        labelKey: 'configuration.cancellationSettings',
        testId: 'cancellation-settings-link',
        allowed: (role) => can(role, 'cancellations.read') && can(role, 'cancellations.policy'),
        feature: 'cancellations',
      },
      {
        path: '/configuration/finance',
        labelKey: 'configuration.financeSettings',
        testId: 'finance-settings-link',
        allowed: (role) => canFinance(role, 'finance.write'),
        feature: 'finance',
      },
    ],
  },
];

const FINANCE: SectionDef[] = [
  {
    id: 'financialPosition',
    items: [
      {
        path: '/cash',
        labelKey: 'ledger.cash.link',
        testId: 'cash-link',
        allowed: 'cash.view',
      },
      {
        path: '/accounts',
        labelKey: 'ledger.accounts.link',
        testId: 'accounts-link',
        allowed: 'money_accounts.read',
      },
      {
        path: '/forecast',
        labelKey: 'ledger.forecast.link',
        testId: 'forecast-link',
        allowed: (role) => can(role, 'forecast.client') || can(role, 'forecast.supplier'),
      },
      {
        path: '/finance',
        labelKey: 'shell.nav.financeWorkspace',
        testId: 'finance-link',
        allowed: (role) => canFinance(role, 'finance.read'),
        feature: 'finance',
      },
    ],
  },
  {
    id: 'payments',
    items: [
      {
        path: '/instruments',
        labelKey: 'ledger.instruments.link',
        testId: 'instruments-link',
        allowed: (role) => can(role, 'instruments.read_in') || can(role, 'instruments.read_out'),
      },
      {
        path: '/avoirs',
        labelKey: 'ledger.avoirs.link',
        testId: 'avoirs-link',
        allowed: 'avoirs.read',
      },
      {
        path: '/aging',
        labelKey: 'ledger.aging.link',
        testId: 'aging-link',
        allowed: (role) => can(role, 'aging.client') || can(role, 'aging.supplier'),
      },
      {
        path: '/reminders',
        labelKey: 'ledger.reminders.link',
        testId: 'reminders-link',
        allowed: 'reminders.read',
      },
    ],
  },
  {
    id: 'accounting',
    items: [
      {
        path: '/statements',
        labelKey: 'ledger.statements.link',
        testId: 'statements-link',
        allowed: (role) => can(role, 'statements.client') || can(role, 'statements.supplier'),
      },
      {
        path: '/finance/accounting',
        labelKey: 'shell.nav.financeExcel',
        testId: 'finance-accounting-link',
        allowed: (role) => canFinance(role, 'finance.export'),
        feature: 'finance',
      },
      {
        path: '/accounting',
        labelKey: 'ledger.accounting.link',
        testId: 'accounting-link',
        allowed: 'accounting.export',
      },
      {
        path: '/opening',
        labelKey: 'ledger.opening.link',
        testId: 'opening-link',
        allowed: 'opening.read',
      },
    ],
  },
  {
    id: 'obligations',
    items: [
      {
        path: '/deadlines',
        labelKey: 'ledger.deadlines.link',
        testId: 'deadlines-link',
        allowed: 'due_items.read',
      },
    ],
  },
];

const GROUPS: GroupDef[] = [
  {
    id: 'dashboard',
    items: [{ path: '', labelKey: 'shell.nav.dashboard', testId: 'home-link', allowed: () => true }],
  },
  {
    id: 'sales',
    items: [
      {
        path: '/clients',
        labelKey: 'masterData.clients.link',
        testId: 'clients-link',
        allowed: 'parties.read',
      },
      {
        path: '/orders',
        labelKey: 'ledger.orderList.link',
        testId: 'orders-link',
        allowed: 'orders.read_money',
      },
      {
        path: '/analytics',
        labelKey: 'operations.analytics.link',
        testId: 'analytics-link',
        allowed: 'analytics.read',
      },
    ],
    folders: [
      {
        id: 'quotesAndOrders',
        items: [
          {
            path: '/quotes',
            labelKey: 'ledger.quotes.link',
            testId: 'quotes-link',
            allowed: 'quotes.read',
          },
          {
            path: '/quotes/new',
            labelKey: 'ledger.quotes.newLink',
            testId: 'quotes-new-link',
            allowed: 'quotes.write',
          },
          {
            path: '/orders/new',
            labelKey: 'ledger.orders.link',
            testId: 'orders-new-link',
            allowed: 'orders.write',
          },
          {
            path: '/orders/chain',
            labelKey: 'ledger.orderChain.link',
            testId: 'order-chain-link',
            allowed: 'orders.chain',
          },
        ],
      },
      {
        id: 'billingAndCollections',
        items: [
          {
            path: '/invoices/queue',
            labelKey: 'ledger.invoiceQueue.link',
            testId: 'invoice-queue-link',
            allowed: 'invoices.queue',
          },
          {
            path: '/invoices/new',
            labelKey: 'ledger.invoices.newLink',
            testId: 'invoices-new-link',
            allowed: 'invoices.write',
          },
          {
            path: '/payments/new',
            labelKey: 'ledger.payments.link',
            testId: 'payments-new-link',
            allowed: 'instruments.write',
          },
        ],
      },
      {
        id: 'documentsAndApprovals',
        items: [
          {
            path: '/documents',
            labelKey: 'library.link',
            testId: 'documents-link',
            allowed: 'documents.read',
          },
          {
            path: '/documents/requests',
            labelKey: 'documentRequests.link',
            testId: 'document-requests-link',
            allowed: (role) =>
              can(role, 'documents.request') ||
              can(role, 'documents.decide') ||
              can(role, 'documents.policy'),
          },
          {
            path: '/disclosures',
            labelKey: 'ledger.disclosure.link',
            testId: 'disclosures-link',
            allowed: 'disclosure.request',
          },
          {
            path: '/approvals',
            labelKey: 'ledger.approvals.link',
            testId: 'approvals-link',
            allowed: 'approvals.read',
          },
        ],
      },
    ],
  },
  {
    id: 'purchases',
    items: [],
    folders: [
      {
        id: 'suppliersAndPurchases',
        items: [
          {
            path: '/master-data/suppliers',
            labelKey: 'masterData.suppliers.link',
            testId: 'suppliers-link',
            allowed: 'parties.read',
          },
          {
            path: '/purchases',
            labelKey: 'ledger.purchases.link',
            testId: 'purchases-link',
            allowed: 'purchases.read_money',
          },
          {
            path: '/purchases/new',
            labelKey: 'ledger.purchases.newLink',
            testId: 'purchases-new-link',
            allowed: 'purchases.write',
          },
        ],
      },
      {
        id: 'supplierBilling',
        items: [
          {
            path: '/supplier-invoices',
            labelKey: 'ledger.supplierInvoices.link',
            testId: 'supplier-invoices-link',
            allowed: 'supplier_invoices.read',
          },
          {
            path: '/supplier-invoices/new',
            labelKey: 'ledger.supplierInvoices.newLink',
            testId: 'supplier-invoices-new-link',
            allowed: 'supplier_invoices.write',
          },
        ],
      },
      {
        id: 'expensesAndPayments',
        items: [
          {
            path: '/charges',
            labelKey: 'ledger.charges.link',
            testId: 'charges-link',
            allowed: (role) => can(role, 'charges.read') || can(role, 'charges.decide'),
          },
          {
            path: '/payment-requests',
            labelKey: 'ledger.paymentRequests.link',
            testId: 'payment-requests-link',
            allowed: (role) => can(role, 'payments.prepare') || can(role, 'payments.decide'),
          },
        ],
      },
    ],
  },
  {
    id: 'finance',
    folders: FINANCE,
    items: [
      {
        path: '/invoices',
        labelKey: 'ledger.invoices.link',
        testId: 'invoices-link',
        allowed: 'invoices.read',
      },
    ],
  },
  {
    id: 'production',
    items: [],
    folders: [
      {
        id: 'planningAndDeliveries',
        items: [
          {
            path: '/dispatch',
            labelKey: 'operations.dispatch.link',
            testId: 'dispatch-link',
            allowed: 'dispatch.read',
          },
          {
            path: '/loads',
            labelKey: 'operations.loads.link',
            testId: 'loads-link',
            allowed: 'deliveries.read',
          },
          {
            path: '/trips',
            labelKey: 'operations.trips.link',
            testId: 'trips-link',
            allowed: 'trips.read',
          },
          {
            path: '/dispatch/office',
            labelKey: 'operations.officeDispatch.link',
            testId: 'dispatch-office-link',
            allowed: 'dispatch.read_office',
          },
        ],
      },
      {
        id: 'stockAndSupply',
        items: [
          {
            path: '/stock',
            labelKey: 'operations.stock.link',
            testId: 'stock-link',
            allowed: 'stock.read',
          },
          {
            path: '/stock/projection',
            labelKey: 'dashboard.stockRisk.link',
            testId: 'stock-projection-link',
            allowed: 'stock.read',
          },
          {
            path: '/reorders',
            labelKey: 'operations.reorders.link',
            testId: 'reorders-link',
            allowed: 'reorder.read',
          },
          {
            path: '/receipts',
            labelKey: 'operations.receipts.link',
            testId: 'receipts-link',
            allowed: 'receipts.read',
          },
          {
            path: '/transfers',
            labelKey: 'transfers.link',
            testId: 'transfers-link',
            allowed: 'transfers.read',
          },
        ],
      },
      {
        id: 'fleetAndFuel',
        items: [
          {
            path: '/master-data/trucks',
            labelKey: 'masterData.trucks.link',
            testId: 'trucks-link',
            allowed: 'trucks.read',
          },
          {
            path: '/pumps',
            labelKey: 'pumps.link',
            testId: 'pumps-link',
            allowed: 'pumps.read',
          },
          {
            path: '/pump-check',
            labelKey: 'pumpCheck.link',
            testId: 'pump-check-link',
            allowed: 'pump_check.read',
          },
          {
            path: '/fuel',
            labelKey: 'operations.fuel.link',
            testId: 'fuel-link',
            allowed: 'fuel.read',
          },
        ],
      },
      {
        id: 'incidentsAndFeedback',
        items: [
          {
            path: '/anomalies',
            labelKey: 'anomalies.link',
            testId: 'anomalies-link',
            allowed: 'reports.anomalies',
          },
          {
            path: '/cancellations',
            labelKey: 'cancellations.link',
            testId: 'cancellations-link',
            allowed: 'cancellations.read',
          },
          {
            path: '/emergencies',
            labelKey: 'field.board.link',
            testId: 'emergencies-link',
            allowed: 'field.emergencies',
          },
          {
            path: '/surveys',
            labelKey: 'surveys.link',
            testId: 'surveys-link',
            allowed: 'surveys.read',
          },
        ],
      },
      {
        id: 'reportingAndClose',
        items: [
          {
            path: '/reports/consumption',
            labelKey: 'operations.report.link',
            testId: 'consumption-report-link',
            allowed: 'reports.consumption',
          },
          {
            path: '/day-close',
            labelKey: 'dayClose.link',
            testId: 'day-close-link',
            allowed: 'dayclose.read',
          },
        ],
      },
    ],
  },
  {
    id: 'configuration',
    items: [],
  },
  {
    id: 'administration',
    items: [
      {
        path: '/history',
        labelKey: 'historyImport.link',
        testId: 'history-import-link',
        allowed: 'history.view',
      },
      {
        path: '/history/staging',
        labelKey: 'historyImport.stagingLink',
        testId: 'history-import-staging-link',
        allowed: 'history.admin',
      },
      {
        path: '/admin/users',
        labelKey: 'admin.link',
        testId: 'admin-link',
        allowed: 'users.manage',
      },
      {
        path: '/admin/field',
        labelKey: 'field.admin.link',
        testId: 'field-admin-link',
        allowed: 'field.admin',
      },
      {
        path: '/parameters',
        labelKey: 'parameters.link',
        testId: 'parameters-link',
        allowed: 'parameters.read',
      },
      {
        path: '/fuel-check',
        labelKey: 'fuelCheck.link',
        testId: 'fuel-check-link',
        allowed: 'fuel_check.read',
      },
      {
        path: '/margins',
        labelKey: 'margins.link',
        testId: 'margins-link',
        allowed: 'bl_margins.read',
      },
      {
        path: '/checklist',
        labelKey: 'checklist.link',
        testId: 'checklist-link',
        allowed: 'checklist.manage',
      },
      {
        path: '/historique',
        labelKey: 'history.link',
        testId: 'history-link',
        allowed: 'audit.read_own',
      },
      {
        path: '/security',
        labelKey: 'auth.security.link',
        testId: 'security-link',
        allowed: () => true,
      },
    ],
  },
];

export interface NavLink {
  href: string;
  label: string;
  testId: string;
}
export interface NavFolder {
  id: string;
  label: string;
  linkIds: string[];
}

export interface NavGroup {
  id: GroupDef['id'];
  /** The tab label. The dashboard group is a single page: its label is that page's. */
  label: string;
  links: NavLink[];
  folders?: NavFolder[];
}

function allowed(item: NavDef, role: Role, features: WorkspaceFeatures): boolean {
  if (item.feature && !features[item.feature]) return false;
  return typeof item.allowed === 'function' ? item.allowed(role) : can(role, item.allowed);
}

function navLink(item: NavDef, locale: string, t: (key: string) => string): NavLink {
  return {
    href: item.path === '/clients' ? clientsHref(locale) : `/${locale}${item.path}`,
    label: t(item.labelKey),
    testId: item.testId,
  };
}

function buildSections<Id extends string>(
  definitions: SectionDef<Id>[],
  labelPrefix: string,
  role: Role,
  locale: string,
  t: (key: string) => string,
  features: WorkspaceFeatures,
) {
  return definitions
    .map((section) => ({
      id: section.id,
      label: t(`${labelPrefix}.${section.id}`),
      links: section.items
        .filter((item) => allowed(item, role, features))
        .map((item) => navLink(item, locale, t)),
    }))
    .filter((section) => section.links.length > 0);
}

/** The hub and sidebar expose the same settings, using each screen's existing permissions. */
export function buildConfigurationSections(
  role: Role,
  locale: string,
  t: (key: string) => string,
  features: WorkspaceFeatures,
) {
  return buildSections(CONFIGURATION, 'configuration.sections', role, locale, t, features);
}

/** The navigation for a role: only the links it may open, groups with no link left are dropped. `t` resolves a message key. */
export function buildNav(
  role: Role,
  locale: string,
  t: (key: string) => string,
  features: WorkspaceFeatures = { cancellations: false, documents: false, finance: false },
): NavGroup[] {
  return GROUPS.map((group) => {
    const folders =
      group.id === 'configuration'
        ? buildConfigurationSections(role, locale, t, features)
        : buildSections(group.folders ?? [], `shell.nav.${group.id}Folders`, role, locale, t, features);
    const links = group.items
      .filter((item) => allowed(item, role, features))
      .map((item) => navLink(item, locale, t));

    if (group.id === 'configuration' && folders.length > 0) {
      links.push({
        href: `/${locale}/configuration`,
        label: t('configuration.overview'),
        testId: 'configuration-link',
      });
    }

    return {
      id: group.id,
      label: t(`shell.nav.${group.id}`),
      links: [...links, ...folders.flatMap((folder) => folder.links)],
      folders: folders.map(({ id, label, links }) => ({
        id,
        label,
        linkIds: links.map((link) => link.testId),
      })),
    };
  }).filter((group) => group.links.length > 0);
}
