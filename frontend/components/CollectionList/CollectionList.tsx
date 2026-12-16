import Link from 'next/link';
import { useRouter } from 'next/router';
import { ReactNode } from 'react';
import { Download, File, Folder, List, Pencil, Trash2 } from 'lucide-react';
import { Collection } from '@/atoms/collection';
import { useText } from '@/components/TranslationProvider';
import { cn } from '@/lib/utils';

type CollectionListProps = {
  collections: Collection[];
  canDelete?: boolean;
  canEdit?: boolean;
  onDelete?: (collection: Collection) => void;
  onEdit?: (collection: Collection) => void;
};

type ActionButtonProps = {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  children: ReactNode;
};

const ActionButton = ({
  label,
  onClick,
  disabled,
  children,
}: ActionButtonProps) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={(event) => {
      event.stopPropagation();
      onClick?.();
    }}
    disabled={disabled}
    className="inline-flex h-9 w-9 items-center justify-center rounded-md text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
  >
    {children}
  </button>
);

type CollectionRowProps = {
  collection: Collection;
  canDelete: boolean;
  canEdit: boolean;
  onDelete?: (collection: Collection) => void;
  onEdit?: (collection: Collection) => void;
  onDownload: (collection: Collection) => void;
};

const CollectionRow = ({
  collection,
  canDelete,
  canEdit,
  onDelete,
  onEdit,
  onDownload,
}: CollectionRowProps) => {
  const t = useText('collections');
  const documentCount = collection.documentCount ?? 0;
  const countLabel =
    documentCount === 1
      ? t('documentCountSingular', { n: documentCount })
      : t('documentsCount', { n: documentCount });

  return (
    <li
      id={`collection-${collection.id}`}
      className="group relative border-b border-border last:border-b-0"
    >
      <Link
        href={`/collections/${collection.id}`}
        passHref
        className="flex flex-col gap-3 border-l-4 border-transparent py-7 pl-5 pr-32 transition-colors group-hover:border-primary group-hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        <div className="flex items-center gap-3">
          <Folder
            className="h-6 w-6 shrink-0 text-muted-foreground"
            strokeWidth={1.75}
          />
          <h2 className="min-w-0 truncate text-lg font-semibold leading-snug text-foreground">
            {collection.name}
          </h2>
        </div>
        <div className="flex flex-col gap-2 pl-9">
          <div className="flex items-start gap-2">
            <List
              className="mt-1 h-4 w-4 shrink-0 text-muted-foreground"
              strokeWidth={1.75}
            />
            <p
              className={cn(
                'whitespace-pre-line text-base leading-relaxed',
                collection.description
                  ? 'text-foreground'
                  : 'text-muted-foreground'
              )}
            >
              {collection.description || t('descriptionPlaceholder')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <File
              className="h-4 w-4 shrink-0 text-muted-foreground"
              strokeWidth={1.75}
            />
            <span className="text-base text-muted-foreground">
              {countLabel}
            </span>
          </div>
        </div>
      </Link>
      <div className="invisible absolute right-5 top-7 flex items-center gap-2 opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
        <ActionButton
          label={t('delete')}
          onClick={() => onDelete?.(collection)}
          disabled={!canDelete || !onDelete}
        >
          <Trash2 size={20} strokeWidth={1.75} />
        </ActionButton>
        <ActionButton
          label={t('download')}
          onClick={() => onDownload(collection)}
        >
          <Download size={20} strokeWidth={1.75} />
        </ActionButton>
        <ActionButton
          label={t('edit')}
          onClick={() => onEdit?.(collection)}
          disabled={!canEdit || !onEdit}
        >
          <Pencil size={20} strokeWidth={1.75} />
        </ActionButton>
      </div>
    </li>
  );
};

const CollectionList = ({
  collections,
  canDelete = false,
  canEdit = false,
  onDelete,
  onEdit,
}: CollectionListProps) => {
  const router = useRouter();

  const handleDownload = (collection: Collection) => {
    const anchor = document.createElement('a');
    anchor.href = `${router.basePath}/api/collection/${encodeURIComponent(
      collection.id
    )}/download`;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  return (
    <ul>
      {collections.map((collection) => (
        <CollectionRow
          key={collection.id}
          collection={collection}
          canDelete={canDelete}
          canEdit={canEdit}
          onDelete={onDelete}
          onEdit={onEdit}
          onDownload={handleDownload}
        />
      ))}
    </ul>
  );
};

export default CollectionList;
