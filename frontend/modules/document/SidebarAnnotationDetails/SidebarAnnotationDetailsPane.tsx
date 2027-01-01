import { useText } from '@/components';
import { useDocumentPermissions } from '@/hooks';
import useModal from '@/hooks/use-modal';
import { useMemo } from 'react';
import {
  selectCurrentEntity,
  useDocumentDispatch,
  useSelector,
} from '../DocumentProvider/selectors';
import AnnotationContextPreview from './AnnotationContextPreview';
import { EditAnnotationLinksModal } from './EditAnnotationLinksModal';
import AnnotationLinks from './AnnotationLinks';
import AnnotationTypeSelect from './AnnotationTypeSelect';

const SidebarAnnotationDetailsPane = () => {
  const t = useText('document');
  const annotation = useSelector(selectCurrentEntity);
  const dispatch = useDocumentDispatch();
  const { canUpdate } = useDocumentPermissions();
  const { setVisible, bindings } = useModal();

  const selectedTypes = useMemo(
    () =>
      annotation
        ? Array.from(
            new Set([annotation.type, ...(annotation.features.types ?? [])])
          )
        : [],
    [annotation]
  );

  const handleTypesChange = (types: string[]) => {
    if (!annotation || types.length === 0) return;
    dispatch({
      type: 'editAnnotationTypes',
      payload: {
        annotationId: annotation.id,
        types,
      },
    });
  };

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 px-6 pt-6">
          <h2 className="text-xl font-bold leading-tight text-foreground">
            {t('leftSidebar.annotationDetailsContent.title')}
          </h2>
          <p className="mt-1 text-sm leading-snug text-muted-foreground">
            {t('leftSidebar.annotationDetailsContent.description')}
          </p>
        </div>
        {annotation ? (
          <div className="mt-5 min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="flex flex-col gap-5 px-6 pb-4">
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  {t('leftSidebar.annotationDetailsContent.context')}
                </h3>
                <AnnotationContextPreview annotation={annotation} />
              </section>
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  {t('leftSidebar.annotationDetailsContent.type')}
                </h3>
                <AnnotationTypeSelect
                  selectedTypes={selectedTypes}
                  onChange={handleTypesChange}
                  isDisabled={!canUpdate}
                />
              </section>
              <div className="h-px bg-border" />
              <AnnotationLinks annotation={annotation} />
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center px-6">
            <p className="text-center text-sm text-muted-foreground">
              {t('leftSidebar.annotationDetailsContent.empty')}
            </p>
          </div>
        )}
        <div className="shrink-0 px-6 pb-6 pt-4">
          <button
            type="button"
            disabled={!annotation || !canUpdate}
            title={!canUpdate ? t('noUpdatePermission') : undefined}
            onClick={() => setVisible(true)}
            className="h-11 w-full rounded-xl bg-primary px-4 text-base font-medium text-primary-foreground transition-colors hover:bg-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t('leftSidebar.annotationDetailsContent.editLinks')}
          </button>
        </div>
      </div>
      <EditAnnotationLinksModal setVisible={setVisible} {...bindings} />
    </>
  );
};

export default SidebarAnnotationDetailsPane;
