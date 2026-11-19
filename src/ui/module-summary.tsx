import type { ReactNode } from 'react';

const icons = {
  records: 'M5 4h14v16H5zM9 8h6m-6 4h6m-6 4h4',
  active: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6',
  archived: 'M5 9v11h14V9M3 4h18v5H3zm7 9h4',
  business: 'M4 20h16M6 20V9h5V4h7v16M8 13h1m-1 3h1m5-8h1m-1 4h1m-1 4h1',
  pending: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  money: 'M3 6h18v12H3zM3 10h18M7 14h4',
  warning: 'M12 4 3 20h18zM12 9v4m0 3h.01',
};

export function ModuleSummary({
  items,
}: {
  items: { label: string; value: ReactNode; icon?: keyof typeof icons }[];
}) {
  return (
    <dl className="module-summary" data-testid="module-summary">
      {items.map(({ label, value, icon = 'records' }) => (
        <div className="module-summary-card" key={label}>
          <svg
            aria-hidden="true"
            className="module-summary-icon"
            width={32}
            height={32}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={icons[icon]} />
          </svg>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
