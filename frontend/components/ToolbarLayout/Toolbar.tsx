import { PropsWithChildren, ReactNode } from 'react';
import { LoginAvatar } from '../LoginAvatar';
import { GlobalAnonymizationToggle } from '../GlobalAnonymizationToggle';

export type ToolbarProps = {
  toolbarLeft?: ReactNode;
};

const Toolbar = ({
  toolbarLeft,
  children,
}: PropsWithChildren<ToolbarProps>) => {
  return (
    <div
      id="toolbar"
      className="fixed inset-x-0 top-0 z-10 flex h-[var(--toolbar-height)] flex-row border-b border-border bg-background"
    >
      <div className="flex min-w-0 flex-1 flex-row items-center justify-between px-4 py-1.5">
        <div className="flex min-w-0 flex-1 flex-row items-center gap-3">
          {toolbarLeft ?? (
            <span className="text-sm font-semibold text-foreground">DAVE</span>
          )}
        </div>

        {children}

        <div className="flex shrink-0 flex-row items-center gap-2">
          <GlobalAnonymizationToggle />
          <LoginAvatar />
        </div>
      </div>
    </div>
  );
};

export default Toolbar;
