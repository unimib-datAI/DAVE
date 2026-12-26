import styled from '@emotion/styled';
import { useRef } from 'react';
import DocumentViewer from '../DocumentViewer/DocumentViewer';

const ViewContainer = styled.div({
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  overflow: 'hidden',
});

const ScrollableContainer = styled.div({
  flex: 1,
  overflowY: 'auto',
  overflowX: 'hidden',
});

const DocumentContainer = styled.div({
  display: 'flex',
  flexDirection: 'column',
  padding: '20px',
  minHeight: '100%',
});

const View = () => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  return (
    <ViewContainer>
      <ScrollableContainer ref={scrollContainerRef}>
        <DocumentContainer>
          <DocumentViewer scrollContainerRef={scrollContainerRef} />
        </DocumentContainer>
      </ScrollableContainer>
    </ViewContainer>
  );
};

export default View;
