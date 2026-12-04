import { useText } from '@/components';
import styled from '@emotion/styled';
import {
  selectDocumentClusters,
  useSelector,
} from '../DocumentProvider/selectors';
import ClusterList from './ClusterGroupsList';
import EditClusters from './EditClusters';
import { useState, useEffect } from 'react';

const Container = styled.div({
  display: 'flex',
  flexDirection: 'column',
  gap: '10px',
  height: '100%',
  minHeight: 0,
});

// Only the list scrolls: the "Edit clusters" button below it stays in view
// however many clusters are expanded
const ScrollingList = styled.div({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  '::-webkit-scrollbar': {
    height: '4px',
    width: '2px',
  },
  '::-webkit-scrollbar-thumb': {
    background: 'rgba(0,0,0,0.1)',
  },
});

const ContentTitle = styled.div({
  display: 'flex',
  flexDirection: 'column',
  padding: '10px',
});

const SidebarClusters = () => {
  const t = useText('document');
  const [isOpen, setIsOpen] = useState(false);
  const clusterGroups = useSelector(selectDocumentClusters);
  const [clusterGroupsState, setClusterGroupsState] = useState(clusterGroups);

  // Update local state when selector value changes
  useEffect(() => {
    setClusterGroupsState(clusterGroups);
  }, [clusterGroups]);

  return clusterGroups ? (
    <Container>
      <ContentTitle>
        <strong>{t('leftSidebar.clustersContent.title')}</strong>
        <span
          style={{
            fontSize: '14px',
            lineHeight: '1',
            color: 'rgba(0,0,0,0.5)',
          }}
        >
          {t('leftSidebar.clustersContent.description')}
        </span>
      </ContentTitle>
      {clusterGroupsState && (
        <>
          <ScrollingList>
            <ClusterList clusterGroups={clusterGroupsState} />
          </ScrollingList>

          <EditClusters
            // @ts-ignore
            onEdit={(newGroups) => {
              setClusterGroupsState(newGroups);
            }}
            clusterGroups={clusterGroupsState}
          />
        </>
      )}
    </Container>
  ) : null;
};

export default SidebarClusters;
