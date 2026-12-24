import Link from 'next/link';
import { useState } from 'react';
import { useAtom } from 'jotai';
import { AnimatePresence, motion } from 'framer-motion';
import { FileText, Trash2 } from 'lucide-react';
import { activeCollectionAtom } from '@/atoms/collection';
import { FacetedQueryHit } from '@/server/routers/search';
import { useText } from '@/components/TranslationProvider';
import DeleteDocumentModal from './DeleteDocumentModal';

type DocumentListProps = {
  documents: FacetedQueryHit[];
  onDocumentDeleted: (document: FacetedQueryHit) => void;
  getMatchedFilterNames?: (document: FacetedQueryHit) => string[];
};

const DocumentList = ({
  documents,
  onDocumentDeleted,
  getMatchedFilterNames,
}: DocumentListProps) => {
  const t = useText('collections');
  const [activeCollection] = useAtom(activeCollectionAtom);
  const [documentToDelete, setDocumentToDelete] =
    useState<FacetedQueryHit | null>(null);

  return (
    <>
      <ul>
        <AnimatePresence initial={false}>
          {documents.map((document) => {
            const matchedNames = getMatchedFilterNames
              ? Array.from(new Set(getMatchedFilterNames(document)))
              : [];
            return (
              <motion.li
                key={document._id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ layout: { duration: 0.25, ease: 'easeOut' } }}
                className="group relative border-b border-border last:border-b-0"
              >
                <Link
                  passHref
                  href={{
                    pathname: `/documents/${
                      document.mongo_id ? document.mongo_id : document.id
                    }`,
                    query: activeCollection?.id
                      ? { collectionId: activeCollection.id }
                      : undefined,
                  }}
                  className="flex flex-col gap-2 border-l-4 border-transparent py-5 pl-5 pr-12 transition-colors group-hover:border-primary group-hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                >
                  <div className="flex items-center gap-2">
                    <FileText
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                      strokeWidth={1.75}
                    />
                    <h2 className="min-w-0 truncate text-base font-semibold leading-snug text-foreground">
                      {document.name}
                    </h2>
                  </div>
                  <p className="line-clamp-2 pl-6 text-sm leading-relaxed text-foreground">
                    {document.text}
                  </p>
                  {matchedNames.length > 0 && (
                    <div className="flex flex-wrap gap-2 pl-6">
                      {matchedNames.map((name) => (
                        <span
                          key={name}
                          className="inline-flex items-center rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  )}
                </Link>
                <div className="invisible absolute right-5 top-5 flex items-center opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
                  <button
                    type="button"
                    aria-label={t('deleteDocument')}
                    title={t('deleteDocument')}
                    onClick={() => setDocumentToDelete(document)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Trash2 size={20} strokeWidth={1.75} />
                  </button>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      <DeleteDocumentModal
        document={documentToDelete}
        collectionId={activeCollection?.id}
        onClose={() => setDocumentToDelete(null)}
        onDeleted={onDocumentDeleted}
      />
    </>
  );
};

export { DocumentList };
export default DocumentList;
