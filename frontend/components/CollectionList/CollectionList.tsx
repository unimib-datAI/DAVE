import Link from 'next/link';
import { ReactNode } from 'react';
import { Download, Folder, Pencil, Trash2 } from 'lucide-react';
import { Collection } from '@/atoms/collection';
import { useText } from '@/components/TranslationProvider';

type CollectionListProps = {
  collections: Collection[];
};

type ActionButtonProps = {
  label: string;
  children: ReactNode;
};

const ActionButton = ({ label, children }: ActionButtonProps) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
  >
    {children}
  </button>
);

const CollectionRow = ({ collection }: { collection: Collection }) => {
  const t = useText('collections');
  const documentCount = collection.documentCount ?? 0;
  const countLabel =
    documentCount === 1
      ? t('documentCountSingular', { n: documentCount })
      : t('documentsCount', { n: documentCount });

  return (
    <li
      id={`collection-${collection.id}`}
      className="group relative border-b border-border"
    >
      <Link
        href={`/collections/${collection.id}`}
        passHref
        className="flex items-start gap-4 border-l-4 border-transparent py-5 pl-4 pr-28 transition-colors group-hover:border-primary group-hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        <Folder
          className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
          strokeWidth={1.75}
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold leading-snug text-foreground">
            {collection.name}
          </h2>
          <p className="mt-1 whitespace-pre-line text-sm leading-snug text-foreground">
            {collection.description || t('descriptionPlaceholder')}
          </p>
          <span className="mt-2.5 inline-flex items-center rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors group-hover:bg-accent">
            {countLabel}
          </span>
        </div>
      </Link>
      <div className="invisible absolute right-4 top-5 flex items-center gap-1 opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
        <ActionButton label={t('delete')}>
          <Trash2 size={18} strokeWidth={1.75} />
        </ActionButton>
        <ActionButton label={t('download')}>
          <Download size={18} strokeWidth={1.75} />
        </ActionButton>
        <ActionButton label={t('edit')}>
          <Pencil size={18} strokeWidth={1.75} />
        </ActionButton>
      </div>
    </li>
  );
};

const CollectionList = ({ collections }: CollectionListProps) => (
  <ul className="mt-10 border-t border-border">
    {collections.map((collection) => (
      <CollectionRow key={collection.id} collection={collection} />
    ))}
  </ul>
);

export default CollectionList;
