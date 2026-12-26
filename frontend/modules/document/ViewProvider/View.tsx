import styled from '@emotion/styled';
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
  return (
    <ViewContainer>
      <ScrollableContainer>
        <DocumentContainer>
          <DocumentViewer />
        </DocumentContainer>
      </ScrollableContainer>
    </ViewContainer>
  );
};

export default View;
