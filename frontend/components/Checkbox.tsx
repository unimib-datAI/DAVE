import * as React from 'react';
import {
  Checkbox as HeroUICheckbox,
  type CheckboxIconProps,
  type CheckboxProps,
} from '@heroui/react';

import { cn } from '@/lib/utils';

const wrapperClasses =
  'bg-muted border border-foreground rounded-[calc(var(--radius)/4)] text-foreground before:hidden after:hidden';
const iconClasses = 'text-foreground';
const iconSizeClasses = {
  sm: 'w-3 h-3',
  md: 'w-[14px] h-[14px]',
  lg: 'w-[18px] h-[18px]',
};

const CheckIcon = ({
  className,
  isIndeterminate,
}: {
  className?: string;
  isIndeterminate?: boolean;
}) => (
  <svg
    aria-hidden="true"
    role="presentation"
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={isIndeterminate ? 3 : 2.5}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {isIndeterminate ? (
      <path d="M6 12h12" />
    ) : (
      <path d="M4.5 12.75l6 6 9-13.5" />
    )}
  </svg>
);

const renderIcon = ({ className, isIndeterminate }: CheckboxIconProps) => (
  <CheckIcon className={className} isIndeterminate={isIndeterminate} />
);

const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ classNames, size = 'md', icon, ...props }, ref) => (
    <HeroUICheckbox
      ref={ref}
      {...props}
      icon={icon ?? renderIcon}
      size={size}
      disableAnimation
      classNames={{
        ...classNames,
        wrapper: cn(wrapperClasses, classNames?.wrapper),
        icon: cn(iconClasses, iconSizeClasses[size], classNames?.icon),
        hiddenInput: cn('dave-checkbox-input', classNames?.hiddenInput),
      }}
    />
  )
);
Checkbox.displayName = 'Checkbox';

export { Checkbox };
export type { CheckboxProps };
