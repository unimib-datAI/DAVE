import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ReactNode } from 'react';

type ToolbarHeadingProps = {
  title: ReactNode;
  backLabel?: string;
  backHref?: string;
  onBack?: () => void;
  icon?: ReactNode;
  children?: ReactNode;
};

// Explicit text colors on link states so global anchor styles (antd's
// a:hover blue) don't override the toolbar palette.
const backButtonClass =
  'mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-foreground visited:text-foreground hover:bg-accent hover:text-foreground active:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const ToolbarHeading = ({
  title,
  backLabel = 'Back',
  backHref,
  onBack,
  icon,
  children,
}: ToolbarHeadingProps) => {
  return (
    <div className="flex min-w-0 flex-1 flex-row items-center gap-3">
      {backHref ? (
        <Link
          href={backHref}
          passHref
          aria-label={backLabel}
          title={backLabel}
          className={backButtonClass}
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      ) : onBack ? (
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          title={backLabel}
          className={backButtonClass}
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : null}
      {icon}
      <span
        title={typeof title === 'string' ? title : undefined}
        className="min-w-0 max-w-[500px] truncate text-sm font-semibold text-foreground"
      >
        {title}
      </span>
      {children}
    </div>
  );
};

export default ToolbarHeading;
