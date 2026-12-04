import { cn } from '@/lib/utils';
import { Spinner } from '@heroui/react';
import { AnimatePresence, motion } from 'framer-motion';
import { SearchIcon, ArrowRight } from 'lucide-react';
import { HTMLAttributes, forwardRef, useState } from 'react';
import { useText } from '@/components/TranslationProvider';

type SearchbarProps = HTMLAttributes<HTMLInputElement> & {
  loading?: boolean;
};

const Searchbar = forwardRef<HTMLInputElement, SearchbarProps>((props, ref) => {
  const [focused, setFocused] = useState(false);
  const t = useText('search');

  return (
    <div className={cn('relative flex flex-col', props.className)}>
      <AnimatePresence>
        {focused && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            className="bg-gradient-colors absolute -inset-1  rounded-full"
          />
        )}
      </AnimatePresence>
      <div
        id="searchbar-container"
        className={cn(
          // positioned, so that it is drawn above the focus glow and not under it
          'relative flex flex-row items-center border-[1px] border-solid  border-slate-200 rounded-full py-1 px-3 w-full gap-4 bg-background'
        )}
      >
        <SearchIcon />
        <input
          {...props}
          id="search-input"
          ref={ref}
          className="text-slate-800 caret-slate-900 resize-none bg-transparent w-full h-full border-none"
          spellCheck="false"
          placeholder={t('searchDocuments')}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        <button
          id="search-submit-btn"
          type="submit"
          aria-label={t('searchDocuments')}
          // keep the input focused, so that nothing changes under the pointer
          onMouseDown={(event) => event.preventDefault()}
          className={cn(
            'flex flex-col items-center justify-center bg-slate-950 text-white border-none rounded-full h-9 w-9 cursor-pointer transition-all',
            {
              'opacity-20': !focused,
            }
          )}
        >
          {props.loading ? (
            <Spinner color="current" size="sm" />
          ) : (
            <ArrowRight />
          )}
        </button>
      </div>
    </div>
  );
});

Searchbar.displayName = 'Searchbar';

export { Searchbar };
