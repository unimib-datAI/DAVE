import { cn } from '@/lib/utils';
import { darken, lighten } from 'polished';
import { PropsWithChildren } from 'react';

type TypePillProps = PropsWithChildren<{
  color: string;
  className?: string;
}>;

const TypePill = ({ color, className, children }: TypePillProps) => (
  <span
    className={cn(
      'inline-block max-w-full truncate rounded-md px-1.5 py-0.5 text-sm font-bold uppercase',
      className
    )}
    style={{
      backgroundColor: lighten(0.1, color),
      color: darken(0.5, color),
    }}
  >
    {children}
  </span>
);

export default TypePill;
