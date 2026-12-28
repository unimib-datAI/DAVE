import TypePill from '@/components/TypePill';
import { useText } from '@/components';
import { useDocumentPermissions } from '@/hooks';
import { cn } from '@/lib/utils';
import { FiEdit2 } from '@react-icons/all-files/fi/FiEdit2';
import { FiTrash2 } from '@react-icons/all-files/fi/FiTrash2';
import { useMemo, useState } from 'react';
import AddAnnotationTypeModal from '../AnnotationType/AddAnnotationTypeModal';
import { buildHierarchicalTypes } from '../AnnotationType/hierarchy';
import TypeHierarchyConnectors from '../AnnotationType/TypeHierarchyConnectors';
import {
  selectDocumentData,
  selectDocumentTaxonomy,
  useDocumentDispatch,
  useSelector,
} from '../DocumentProvider/selectors';
import DeleteAnnotationTypeModal, {
  DeleteAnnotationTypeTarget,
} from './DeleteAnnotationTypeModal';

const rowActionClasses =
  'inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground';

const SidebarAnnotationSettings = () => {
  const t = useText('document');
  const dispatch = useDocumentDispatch();
  const taxonomy = useSelector(selectDocumentTaxonomy);
  const documentData = useSelector(selectDocumentData);
  const { canUpdate } = useDocumentPermissions();
  const [isAddTypeModalOpen, setIsAddTypeModalOpen] = useState(false);
  const [typeToDelete, setTypeToDelete] =
    useState<DeleteAnnotationTypeTarget | null>(null);

  const types = useMemo(() => buildHierarchicalTypes(taxonomy), [taxonomy]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-col gap-1 px-6 pt-6">
        <h2 className="text-xl font-bold leading-tight text-foreground">
          {t('leftSidebar.settingsContent.title')}
        </h2>
        <p className="text-base leading-snug text-muted-foreground">
          {t('leftSidebar.settingsContent.description')}
        </p>
      </div>
      <div className="mt-4 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-6 py-1">
        {types.length === 0 ? (
          <p className="px-2 py-2 text-sm text-muted-foreground">
            {t('leftSidebar.settingsContent.empty')}
          </p>
        ) : (
          types.map((type) => (
            <div
              key={type.key}
              className={cn(
                'flex w-full shrink-0 items-center rounded-md py-1.5',
                type.depth > 0 && 'px-2'
              )}
            >
              <div className="flex min-w-0 flex-1 items-center">
                <TypeHierarchyConnectors type={type} />
                <TypePill color={type.color} className="min-w-0">
                  {type.label}
                </TypePill>
              </div>
              <div className="ml-2 flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label={`${t(
                    'leftSidebar.settingsContent.renameType'
                  )}: ${type.label}`}
                  title={t('leftSidebar.settingsContent.renameType')}
                  className={rowActionClasses}
                >
                  <FiEdit2 size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`${t(
                    'leftSidebar.settingsContent.deleteType'
                  )}: ${type.label}`}
                  title={
                    canUpdate
                      ? t('leftSidebar.settingsContent.deleteType')
                      : t('noUpdatePermission')
                  }
                  disabled={!canUpdate}
                  onClick={() =>
                    setTypeToDelete({ key: type.key, label: type.label })
                  }
                  className={rowActionClasses}
                >
                  <FiTrash2 size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      <div className="shrink-0 px-6 pb-6 pt-4">
        <button
          type="button"
          disabled={!canUpdate}
          title={!canUpdate ? t('noUpdatePermission') : undefined}
          onClick={() => setIsAddTypeModalOpen(true)}
          className="h-11 w-full rounded-xl bg-secondary px-4 text-base font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t('leftSidebar.settingsContent.addType')}
        </button>
      </div>
      <AddAnnotationTypeModal
        isOpen={isAddTypeModalOpen}
        onClose={() => setIsAddTypeModalOpen(false)}
        onTypeCreated={(type) =>
          dispatch({
            type: 'addTaxonomyType',
            payload: { type },
          })
        }
      />
      <DeleteAnnotationTypeModal
        target={typeToDelete}
        documentName={documentData.name}
        onClose={() => setTypeToDelete(null)}
        onConfirm={(key) =>
          dispatch({
            type: 'deleteTaxonomyType',
            payload: { key },
          })
        }
      />
    </div>
  );
};

export default SidebarAnnotationSettings;
