export type Period = 'week' | 'month' | 'year';

export const periods: readonly Period[] = ['week', 'month', 'year'];

export const labels = {
  fr: {
    welcome: 'Bienvenue, KAYAS SARL',
    revenue: 'Chiffre d’affaires HT',
    count: 'Total commandes',
    clients: 'Nouveaux clients facturés',
    conversion: 'Devis convertis',
    trend: 'Tendance des ventes',
    newClient: 'Nouveau client',
    existing: 'Client existant',
    breakdown: 'Répartition du chiffre d’affaires',
    breakdownAmount: 'Facturation HT par produit',
    analysis: 'Voir les volumes livrés par produit',
    recent: 'Commandes récentes',
    search: 'Rechercher une commande…',
    newOrder: 'Nouvelle commande',
    export: 'Exporter CSV',
    selectAll: 'Sélectionner les commandes visibles',
    all: 'Tous les statuts',
    reset: 'Réinitialiser le graphique',
    empty: 'Aucune commande trouvée.',
    noData: 'Aucune donnée pour cette période.',
    open: 'Voir la commande',
    selected: 'Exporter la sélection',
    periodLabel: 'Période des indicateurs',
    exportFailed: 'Impossible d’exporter les commandes.',
    filters: 'Filtrer par statut',
    date: 'Date de fin',
    prior: 'vs. période précédente',
    operations: 'Suivi opérationnel',
    status: ['Livrée', 'En cours', 'Planifiée', 'Annulée'],
    columns: [
      'ID',
      'CLIENT',
      'PRODUIT',
      'STATUT',
      'VOLUME (m³)',
      'PRIX UNIT. HT (MAD/m³)',
      'TOTAL TTC (MAD)',
    ],
    periods: { week: 'Hebdomadaire', month: 'Mensuel', year: 'Annuel' },
  },
  ar: {
    welcome: 'مرحباً، KAYAS SARL',
    revenue: 'رقم المعاملات دون الضريبة',
    count: 'إجمالي الطلبيات',
    clients: 'عملاء جدد تمت فوترتهم',
    conversion: 'عروض تحولت إلى طلبيات',
    trend: 'اتجاه المبيعات',
    newClient: 'عميل جديد',
    existing: 'عميل حالي',
    breakdown: 'توزيع رقم المعاملات',
    breakdownAmount: 'الفوترة حسب المنتج دون الضريبة',
    analysis: 'عرض الكميات المسلمة حسب المنتج',
    recent: 'الطلبيات الأخيرة',
    search: 'البحث عن طلبية…',
    newOrder: 'طلبية جديدة',
    export: 'تصدير CSV',
    selectAll: 'تحديد الطلبيات الظاهرة',
    all: 'جميع الحالات',
    reset: 'إعادة ضبط الرسم البياني',
    empty: 'لا توجد طلبيات مطابقة.',
    noData: 'لا توجد بيانات لهذه الفترة.',
    open: 'عرض الطلبية',
    selected: 'تصدير المحدد',
    periodLabel: 'فترة المؤشرات',
    exportFailed: 'تعذر تصدير الطلبيات.',
    filters: 'تصفية حسب الحالة',
    date: 'تاريخ النهاية',
    prior: 'مقارنة بالفترة السابقة',
    operations: 'متابعة العمليات',
    status: ['تم التسليم', 'قيد التنفيذ', 'مبرمجة', 'ملغاة'],
    columns: [
      'الرقم',
      'العميل',
      'المنتج',
      'الحالة',
      'الحجم (م³)',
      'سعر الوحدة دون الضريبة',
      'الإجمالي بالضريبة',
    ],
    periods: { week: 'أسبوعي', month: 'شهري', year: 'سنوي' },
  },
};

export function dashboardLabels(locale: string) {
  return locale === 'fr' ? labels.fr : labels.ar;
}

export function formatNumber(locale: string, value: number, decimals = 0) {
  return new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'ar-MA', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatDate(locale: string, date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'ar-MA', { ...options, timeZone: 'UTC' }).format(
    new Date(date),
  );
}
