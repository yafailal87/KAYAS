import Link from 'next/link';
import type { ReactNode } from 'react';

export function RecordTrigger({
  href,
  onClick,
  children,
  testId,
}: {
  children: ReactNode;
  testId?: string;
} & ({ href: string; onClick?: never } | { href?: never; onClick: () => void })) {
  const props = {
    className: 'record-trigger',
    'aria-haspopup': 'dialog' as const,
    'data-record-trigger': true,
    'data-testid': testId,
  };
  return href ? (
    <Link {...props} href={href} scroll={false} prefetch={false}>
      {children}
    </Link>
  ) : (
    <button {...props} type="button" onClick={onClick}>
      {children}
    </button>
  );
}
