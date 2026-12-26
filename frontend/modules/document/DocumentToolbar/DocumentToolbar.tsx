import { useText } from '@/components';
import { ChevronDown, Eraser, Filter, Highlighter, Save } from 'lucide-react';
import { useDocumentSave } from '../DocumentProvider/DocumentSaveContext';

const iconButtonClass =
  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-40';

const iconProps = {
  size: 18,
  strokeWidth: 2.25,
  'aria-hidden': true,
} as const;

const DocumentToolbar = () => {
  const t = useText('document');
  const { save, saveStatus, canUpdate, dirty } = useDocumentSave();
  const isSaveDisabled = !canUpdate || saveStatus === 'saving' || !dirty;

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
          title={t('toolbar.highlight')}
          className={iconButtonClass}
        >
          <Highlighter {...iconProps} />
        </button>
        <button
          type="button"
          aria-label={t('toolbar.erase')}
          title={t('toolbar.erase')}
          className={iconButtonClass}
        >
          <Eraser {...iconProps} />
        </button>
        <button
          type="button"
          aria-label={t('toolbar.filter')}
          title={t('toolbar.filter')}
          className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Filter {...iconProps} />
          <ChevronDown size={12} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t('toolbar.type')}
          title={t('toolbar.type')}
          className="inline-flex h-8 shrink-0 items-center justify-center rounded-md px-2 text-xs font-bold uppercase tracking-wide text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {t('toolbar.type')}
        </button>
      </div>
    </div>
  );
};

export default DocumentToolbar;
