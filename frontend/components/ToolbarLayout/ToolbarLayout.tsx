import { PropsWithChildren, ReactNode } from 'react';
import Content from './Content';
import Toolbar from './Toolbar';

type ToolbarLayoutProps = {
  toolbarLeft?: ReactNode;
  toolbarContent?: ReactNode;
  borderless?: boolean;
};

const ToolbarLayout = ({
  toolbarLeft,
  toolbarContent,
  borderless,
  children,
}: PropsWithChildren<ToolbarLayoutProps>) => {
  return (
    <div className="flex flex-col">
      <Toolbar toolbarLeft={toolbarLeft} borderless={borderless}>
        {toolbarContent}
      </Toolbar>
      <Content>{children}</Content>
    </div>
  );
};

export default ToolbarLayout;
