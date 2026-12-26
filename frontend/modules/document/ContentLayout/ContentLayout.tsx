import styled from "@emotion/styled"
import { PropsWithChildren } from "react";
import { LeftSidebar } from "./LeftSidebar";

const Container = styled.div({
  flex: 1,
  minHeight: 0,
  display: 'flex',
  flexDirection: 'row'
})

const Content = styled.div({
  flexGrow: 1,
  display: 'flex',
  flexDirection: 'column',
  background: '#FAFAFA',
});


const ContentLayout = ({ children }: PropsWithChildren<{}>) => {
  return (
    <Container>
      <LeftSidebar />
      <Content>
        {children}
      </Content>
    </Container>
  )
}

export default ContentLayout;