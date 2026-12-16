import { cn } from '@/lib/utils';
import { Spinner } from '@heroui/react';
import { Search } from 'lucide-react';
import { HTMLAttributes, forwardRef } from 'react';
import { useText } from '@/components/TranslationProvider';

type SearchbarProps = HTMLAttributes<HTMLInputElement> & {
  loading?: boolean;
};

const Searchbar = forwardRef<HTMLInputElement, SearchbarProps>((props, ref) => {
  const t = useText('search');
  const { loading, className, id: _id, ...inputProps } = props;

  return (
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
      />
      <button
        type="submit"
        className="sr-only"
        aria-label={t('searchDocuments')}
      />
      {loading && <Spinner size="sm" />}
    </div>
  );
});

Searchbar.displayName = 'Searchbar';

export { Searchbar };
