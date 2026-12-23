import { cn } from '@/lib/utils';
import { Spinner } from '@heroui/react';
import { Search } from 'lucide-react';
import { HTMLAttributes, forwardRef, useState } from 'react';
import { useText } from '@/components/TranslationProvider';
import SearchHelpModal from './SearchHelpModal';

type SearchbarProps = HTMLAttributes<HTMLInputElement> & {
  loading?: boolean;
};

const Searchbar = forwardRef<HTMLInputElement, SearchbarProps>((props, ref) => {
  const t = useText('search');
  const { loading, className, id: _id, onKeyDown, ...inputProps } = props;
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  return (
    <>
      <div
        className={cn(
          'flex h-10 w-full items-center gap-2 rounded-md bg-secondary px-3 focus-within:ring-2 focus-within:ring-primary',
          className
        )}
      >
        <Search
          className="h-4 w-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          {...inputProps}
          id="search-input"
          ref={ref}
          type="search"
          className="h-full w-full appearance-none bg-transparent p-0 text-sm leading-10 text-foreground outline-none placeholder:text-muted-foreground"
          spellCheck="false"
          placeholder={t('searchDocuments')}
          onKeyDown={(event) => {
            onKeyDown?.(event);
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button
          type="submit"
          className="sr-only"
          aria-label={t('searchDocuments')}
        />
        {loading && <Spinner size="sm" />}
        <button
          type="button"
          aria-label={t('searchHelpButtonLabel')}
          title={t('searchHelpButtonLabel')}
          onClick={() => setIsHelpOpen(true)}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-lg font-medium leading-none text-muted-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          ?
        </button>
      </div>
      <SearchHelpModal
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
      />
    </>
  );
});

Searchbar.displayName = 'Searchbar';

export { Searchbar };
