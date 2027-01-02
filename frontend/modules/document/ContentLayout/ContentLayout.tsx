import styled from "@emotion/styled"
import { PropsWithChildren, useState } from "react";
import { LLMButton } from "@/modules/search/chat/LLMButton";
import { LeftSidebar } from "./LeftSidebar";
import {
  DOCUMENT_CHAT_PANEL_WIDTH,
  RightChatSidebar,
} from "./RightChatSidebar";

const Container = styled.div({
  position: 'relative',
  flex: 1,
  minHeight: 0,
  display: 'flex',
  overflow: 'hidden',
  background: 'var(--background-secondary)',
})

const ContentLayout = ({ children }: PropsWithChildren<{}>) => {
  const [isChatOpen, setIsChatOpen] = useState(false);

  return (
    <Container>
      <LeftSidebar
        rightOffset={isChatOpen ? DOCUMENT_CHAT_PANEL_WIDTH : 0}
      >
        {children}
      </LeftSidebar>
      <RightChatSidebar isOpen={isChatOpen} />
      <LLMButton
        placement="document"
        isPanelOpen={isChatOpen}
        panelWidth={DOCUMENT_CHAT_PANEL_WIDTH}
        onTogglePanel={() => setIsChatOpen((open) => !open)}
      />
      <LLMButton />
    </Container>
  )
}

export default ContentLayout;
