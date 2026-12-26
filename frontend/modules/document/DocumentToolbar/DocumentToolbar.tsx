import { useText } from '@/components';
import { cn } from '@/lib/utils';
import { Eraser, Highlighter, Save } from 'lucide-react';
import { useDocumentSave } from '../DocumentProvider/DocumentSaveContext';
import {
  selectDocumentAnnotationMode,
  selectDocumentEraserMode,
  selectDocumentShowTypeLabels,
  useDocumentDispatch,
  useSelector,
} from '../DocumentProvider/selectors';
import TypeFilterMenu from './TypeFilterMenu';

const iconButtonClass =
  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-40';

const iconProps = {
  size: 18,
  strokeWidth: 2.25,
  'aria-hidden': true,
} as const;

const DocumentToolbar = () => {
  const t = useText('document');
  const dispatch = useDocumentDispatch();
  const annotationMode = useSelector(selectDocumentAnnotationMode);
  const eraserMode = useSelector(selectDocumentEraserMode);
  const showTypeLabels = useSelector(selectDocumentShowTypeLabels);
  const { save, saveStatus, canUpdate, dirty } = useDocumentSave();
  const isSaveDisabled = !canUpdate || saveStatus === 'saving' || !dirty;

  const handleToggleAnnotationMode = () => {
    dispatch({
      type: 'setUI',
      payload: {
        annotationMode: !annotationMode,
        eraserMode: false,
      },
    });
  };

  const handleToggleEraserMode = () => {
    dispatch({
      type: 'setUI',
      payload: {
        eraserMode: !eraserMode,
        annotationMode: false,
      },
    });
  };

  const handleToggleTypeLabels = () => {
    dispatch({
      type: 'setUI',
      payload: {
        showTypeLabels: !showTypeLabels,
      },
    });
  };

  return (
    <div className="shrink-0 border-b border-border px-4 py-2">
      <div
        role="toolbar"
        aria-label={t('toolbar.label')}
        className="flex h-10 items-center justify-center gap-1 rounded-lg bg-secondary px-4"
      >
        <button
          type="button"
          aria-label={t('toolbar.save')}
          aria-busy={saveStatus === 'saving'}
          title={!canUpdate ? t('noUpdatePermission') : t('toolbar.save')}
          className={iconButtonClass}
          onClick={save}
          disabled={isSaveDisabled}
        >
          <Save {...iconProps} />
        </button>
        <span
          role="separator"
          aria-orientation="vertical"
          className="mx-2 h-5 w-px shrink-0 bg-primary-200"
        />
        <button
          type="button"
          aria-label={t('toolbar.highlight')}
          aria-pressed={annotationMode}
          title={t('toolbar.highlight')}
          onClick={handleToggleAnnotationMode}
          className={cn(
            iconButtonClass,
            annotationMode &&
              'bg-primary text-primary-foreground hover:bg-primary'
          )}
        >
          <Highlighter {...iconProps} />
        </button>
        <button
          type="button"
          aria-label={t('toolbar.erase')}
          aria-pressed={eraserMode}
          title={t('toolbar.erase')}
          onClick={handleToggleEraserMode}
          className={cn(
            iconButtonClass,
            eraserMode &&
              'bg-primary text-primary-foreground hover:bg-primary'
          )}
        >
          <Eraser {...iconProps} />
        </button>
        <TypeFilterMenu />
        <button
          type="button"
          aria-label={t('toolbar.type')}
          aria-pressed={showTypeLabels}
          title={t('toolbar.type')}
          onClick={handleToggleTypeLabels}
          className={cn(
            'inline-flex h-8 shrink-0 items-center justify-center rounded-md px-2 text-xs font-bold uppercase tracking-wide transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            showTypeLabels
              ? 'text-foreground'
              : 'text-primary-700 line-through decoration-2'
          )}
        >
          {t('toolbar.type')}
        </button>
      </div>
    </div>
  );
};

export default DocumentToolbar;
