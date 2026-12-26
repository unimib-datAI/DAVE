import styled from "@emotion/styled"
import { PropsWithChildren } from "react";
import { LeftSidebar } from "./LeftSidebar";

const Container = styled.div({
  position: 'relative',
  flex: 1,
  minHeight: 0,
  display: 'flex',
  overflow: 'hidden',
  background: 'var(--background-secondary)',
})

const ContentLayout = ({ children }: PropsWithChildren<{}>) => {
  return (
    <Container>
      <LeftSidebar>{children}</LeftSidebar>
    </Container>
  )
}

export default ContentLayout;
