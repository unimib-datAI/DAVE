import { PropsWithChildren, ReactNode } from 'react';
import Content from './Content';
import Toolbar from './Toolbar';

type ToolbarLayoutProps = {
  toolbarLeft?: ReactNode;
  toolbarContent?: ReactNode;
};

const ToolbarLayout = ({
  toolbarLeft,
  toolbarContent,
  children,
}: PropsWithChildren<ToolbarLayoutProps>) => {
  return (
    <div className="flex flex-col">
      <Toolbar toolbarLeft={toolbarLeft}>{toolbarContent}</Toolbar>
      <Content>{children}</Content>
    </div>
  );
};

export default ToolbarLayout;
