import { ComponentProps, FormEvent } from 'react';
import { Button } from '@heroui/react';
import { Plus, Settings } from 'lucide-react';
import { useText } from '@/components/TranslationProvider';
import { Searchbar } from './Searchbar';

type SearchHeaderProps = {
  documentCount?: number | null;
  loading: boolean;
  searchInputProps: ComponentProps<typeof Searchbar>;
  onSubmit: (event: FormEvent) => void;
  onAddDocuments: () => void;
  canEditConfig?: boolean;
  onEditConfig?: () => void;
};

export const SearchHeader = ({
  documentCount,
  loading,
  searchInputProps,
  onSubmit,
  onAddDocuments,
  canEditConfig = false,
  onEditConfig,
}: SearchHeaderProps) => {
  const t = useText('search');
  const collectionsT = useText('collections');

  return (
    <>
      <h1 className="flex shrink-0 items-baseline gap-2 text-2xl font-semibold text-foreground">
        {t('documents')}
        {documentCount != null && (
          <span className="font-semibold text-muted-foreground">
            ({documentCount})
          </span>
        )}
      </h1>

      <div className="mt-4 flex shrink-0 items-center gap-3">
        <form id="search-form" onSubmit={onSubmit} className="min-w-0 flex-1">
          <Searchbar id="searchbar" {...searchInputProps} loading={loading} />
        </form>
        <Button
          color="primary"
          radius="sm"
          className="h-10 min-w-0 px-4 text-sm font-medium"
          startContent={<Plus size={16} aria-hidden="true" />}
          onPress={onAddDocuments}
        >
          {t('addDocuments')}
        </Button>
        <button
          type="button"
          aria-label={collectionsT('editCollectionConfig')}
          title={collectionsT('editCollectionConfig')}
          disabled={!canEditConfig || !onEditConfig}
          onClick={onEditConfig}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Settings size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </>
  );
};
