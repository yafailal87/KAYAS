import Link from 'next/link';
import type { ComponentProps } from 'react';
import { Button, buttonClass, type ButtonProps } from './button';
import { cn } from './cn';

type CreateLinkProps = Omit<ComponentProps<typeof Link>, 'children' | 'aria-label' | 'title'>;
type CreateActionProps = Omit<ButtonProps, 'children' | 'aria-label' | 'title' | 'small' | 'variant'> & {
  href?: never;
};

/** Icon-only record creation with a localized accessible name and tooltip. */
export function CreateButton({
  label,
  className,
  ...props
}: { label: string; 'data-testid'?: string } & (CreateLinkProps | CreateActionProps)) {
  const controlClass = cn('create-button', className);
  const icon = (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M8 3.5v9m-4.5-4.5h9" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
    </svg>
  );
  if (props.href !== undefined) {
    return (
      <Link
        {...props}
        aria-label={label}
        title={label}
        className={cn(buttonClass('primary', true), controlClass)}
      >
        {icon}
      </Link>
    );
  }
  return (
    <Button small {...props} aria-label={label} title={label} className={controlClass}>
      {icon}
    </Button>
  );
}
