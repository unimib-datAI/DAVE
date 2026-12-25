import { ToolbarLayout, useText } from '@/components';
import { ReactElement, useEffect } from 'react';
import { NextPageWithLayout } from '../_app';
import DocumentProvider from '@/modules/document/DocumentProvider/DocumentProvider';
import ToolbarContent from '@/modules/document/ToolbarContent/ToolbarContent';
import DocumentToolbar from '@/modules/document/DocumentToolbar/DocumentToolbar';
import { ContentLayout } from '@/modules/document/ContentLayout';
import {
  selectViews,
  selectDocumentData,
  useDocumentDispatch,
  useSelector,
} from '@/modules/document/DocumentProvider/selectors';
import ViewProvider from '@/modules/document/ViewProvider/ViewProvider';
import { MultiPane } from '@/components/MultiPane';
import dynamic from 'next/dynamic';
import withLocale from '@/components/TranslationProvider/withLocale';
import { useRouter } from 'next/router';
import { LLMButton } from '@/modules/search/chat/LLMButton';

const SidebarAnnotationDetails = dynamic(
  () =>
    import(
      '../../modules/document/SidebarAnnotationDetails/SidebarAnnotationDetails'
    )
);
const NewAnnotationSetModal = dynamic(
  () =>
    import('../../modules/document/NewAnnotationSetModal/NewAnnotationSetModal')
);

const Document: NextPageWithLayout = () => {
  const views = useSelector(selectViews);
  const doc = useSelector(selectDocumentData);
  const router = useRouter();
  const dispatch = useDocumentDispatch();
  const t = useText('document');
  useEffect(() => {
    const { annotationSetId, annotationId } = router.query;
    if (annotationSetId != null) {
      dispatch({
        type: 'changeAnnotationSet',
        payload: {
          viewIndex: 0,
          annotationSet: `entities_${annotationSetId}` as string,
        },
      });
    }

    if (annotationId != null) {
      // the document view scrolls to the highlighted annotation
      dispatch({
        type: 'highlightAnnotation',
        payload: { annotationId: Number(annotationId) },
      });
    }
  }, [router.query]);

  return (
    <>
      <h1
        id="document-title"
        data-testid="document-title"
        style={{ display: 'none' }}
      >
        {doc?.features?.title || doc?.features?.name || doc?.id}
      </h1>
      <MultiPane>
        {views.map((view, index) => (
          <ViewProvider key={index} viewIndex={index} isLoading={false} />
        ))}
      </MultiPane>
      <SidebarAnnotationDetails />
      <NewAnnotationSetModal />
    </>
  );
};

Document.getLayout = function getLayout(page: ReactElement) {
  return (
    <>
      <DocumentProvider>
        <ToolbarLayout borderless toolbarLeft={<ToolbarContent />}>
          <div className="flex h-[calc(100vh-var(--toolbar-height))] flex-col overflow-hidden">
            <DocumentToolbar />
            <ContentLayout>{page}</ContentLayout>
          </div>
        </ToolbarLayout>
      </DocumentProvider>
      <LLMButton />
    </>
  );
};

export const getServerSideProps = withLocale(() => {
  return {
    props: {},
  };
});

export default Document;
