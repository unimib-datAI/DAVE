import { Skeleton } from '@/components/Skeleton';
import { cn } from '@/lib/utils';
import { DocumentWithChunk } from '@/server/routers/search';
import { Tooltip } from '@heroui/react';
import { AnimatePresence, Variants, motion } from 'framer-motion';
import { ChevronDown, FileText, Quote } from 'lucide-react';
import Link from 'next/link';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useText } from '@/components/TranslationProvider';
import { useAnnotationTooltipIntent } from '@/components/NER/useAnnotationTooltipIntent';
import { useMemo, useState } from 'react';
import { splitSentences } from '@/utils/stringUtilities';

type CitedChunkDocument = {
  id: string | number;
  title: string;
};

type ChunkDocumentMap = Record<string, CitedChunkDocument>;

let nextCitationTooltipId = 1;

type MessageProps = {
  role: 'system' | 'assistant' | 'user';
  content: string;
  isDoneStreaming?: boolean;
  context?: DocumentWithChunk[];
  usrMessage?: string; // For backward compatibility
  wasAnonymized?: boolean; // Anonymization state at generation time
  citations?: { [sentenceIndex: number]: string[] };
  chunkMap?: { [chunkId: string]: string };
  chunkIndexMap?: { [chunkId: string]: number };
};

function CitationBadge({
  chunkText,
  document,
}: {
  chunkText: string;
  document?: CitedChunkDocument;
}) {
  const t = useText('chat');
  const [tooltipId] = useState(() => nextCitationTooltipId++);
  const { isOpen, triggerHandlers, contentHandlers } =
    useAnnotationTooltipIntent({
      id: tooltipId,
      enabled: true,
      delay: 300,
      closeDelay: 150,
    });

  return (
    <Tooltip
      placement="bottom"
      trigger="focus"
      isOpen={isOpen}
      showArrow={false}
      offset={6}
      classNames={{
        base: 'citation-tooltip !bg-transparent !p-0 !shadow-none',
        content: '!bg-transparent !p-0 !shadow-none !rounded-none',
      }}
      content={
        <div
          className="flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-xl border border-border bg-background p-3.5 shadow-lg"
          onPointerEnter={contentHandlers.onPointerEnter}
          onPointerLeave={contentHandlers.onPointerLeave}
        >
          <div className="flex items-center gap-2">
            <FileText
              size={16}
              className="shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            {document ? (
              <Link
                href={`/documents/${document.id}`}
                className="truncate text-sm font-semibold text-foreground underline underline-offset-2"
              >
                {document.title || t('document')}
              </Link>
            ) : (
              <span className="truncate text-sm font-semibold text-foreground">
                {t('document')}
              </span>
            )}
          </div>
          <div className="whitespace-pre-wrap rounded-lg bg-secondary px-4 py-3 text-xs leading-relaxed text-foreground">
            {chunkText}
          </div>
        </div>
      }
    >
      <span
        aria-label={t('citationSource')}
        tabIndex={0}
        className="mx-0.5 inline-flex h-4 w-4 cursor-help select-none items-center justify-center rounded bg-secondary align-middle text-slate-600 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        {...triggerHandlers}
      >
        <Quote
          size={10}
          strokeWidth={0}
          fill="currentColor"
          aria-hidden="true"
        />
      </span>
    </Tooltip>
  );
}

// Render markdown content annotated with inline citation badges.
// Split on paragraph boundaries (\\n\\n) so markdown formatting like **bold**
// Each sentence gets its citation badge rendered immediately after it.
function AnnotatedMarkdown({
  content,
  citations,
  chunkMap,
  chunkIndexMap,
  chunkDocuments,
}: {
  content: string;
  citations: { [sentenceIndex: number]: string[] };
  chunkMap: { [chunkId: string]: string };
  chunkIndexMap: { [chunkId: string]: number };
  chunkDocuments: ChunkDocumentMap;
}) {
  // Must match the split used in use-chat.ts exactly so sentence indices align
  const sentences = splitSentences(content);

  return (
    <>
      {sentences.map((sentence, i) => {
        const globalIdx = i + 1;
        const chunkIds = citations[globalIdx] ?? [];
        const badges = chunkIds.map((chunkId) => (
          <CitationBadge
            key={chunkId}
            chunkText={chunkMap[chunkId] || ''}
            document={chunkDocuments[chunkId]}
          />
        ));

        return (
          <div key={i} className="chat-markdown-sentence">
            <Markdown
              remarkPlugins={[remarkGfm]}
              components={{
                p: ({ children }) => <span>{children}</span>,
              }}
            >
              {sentence}
            </Markdown>
            {badges.length > 0 && (
              <span className="ml-0.5 inline-flex align-middle">{badges}</span>
            )}
          </div>
        );
      })}
    </>
  );
}

// ── Context sources dropdown ──────────────────────────────────────────────────
function ContextSources({ context }: { context: DocumentWithChunk[] }) {
  const t = useText('chat');
  const [isOpen, setIsOpen] = useState(false);

  const documentsLabel =
    context.length === 1
      ? t('contextSourcesDocument', { n: context.length })
      : t('contextSourcesDocuments', { n: context.length });

  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="flex cursor-pointer items-center gap-1.5 self-start rounded-sm text-left text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <motion.span
          animate={{ rotate: isOpen ? -180 : 0 }}
          transition={{ duration: 0.2 }}
          className="inline-flex flex-shrink-0 text-foreground"
        >
          <ChevronDown size={14} />
        </motion.span>
        <span className="text-sm text-foreground">{t('contextSources')}</span>
        <span className="text-sm text-muted-foreground">
          ({documentsLabel})
        </span>
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="context-sources"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-1 pb-1 pl-5 pt-2">
              {context.map((doc, i) => (
                <Link
                  key={`${doc.id}-${i}`}
                  href={`/documents/${doc.id || ''}`}
                  className="-mx-2 flex items-center gap-2 self-start rounded-md px-2 py-1 text-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <FileText
                    size={14}
                    className="flex-shrink-0 text-muted-foreground"
                  />
                  <span className="text-sm">{doc.title || t('document')}</span>
                </Link>
              ))}
              <button
                type="button"
                className="self-start cursor-pointer rounded-sm text-sm text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('details')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Renders markdown that contains inline [n] citation markers produced by the
 * multi-agent CitationAgent.
 *
 * Strategy: replace every standalone [n] (not already part of a markdown link)
 * with a markdown link [n](#cite-n). react-markdown renders that as an <a> tag;
 * our custom `a` component intercepts hrefs starting with "#cite-" and renders
 * a tooltip badge showing the chunk text instead.
 */
function CitedMarkdown({
  content,
  chunkMap,
  chunkIndexMap,
  chunkDocuments,
}: {
  content: string;
  chunkMap: { [chunkId: string]: string };
  chunkIndexMap: { [chunkId: string]: number };
  chunkDocuments: ChunkDocumentMap;
}) {
  // Build reverse map: display number → chunk ID
  const indexToChunkId = useMemo(() => {
    const map: Record<number, string> = {};
    for (const [id, n] of Object.entries(chunkIndexMap)) {
      map[n] = id;
    }
    return map;
  }, [chunkIndexMap]);

  // Convert standalone [n] → [n](#cite-n) so react-markdown treats them as links.
  // The negative-lookahead (?!\() ensures we don’t touch real markdown links like [text](url).
  const processedContent = useMemo(
    () => content.replace(/\[(\d+)\](?!\()/g, (_, n) => `[${n}](#cite-${n})`),
    [content]
  );

  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      components={{
        // Intercept #cite-n links and render as inline citation badges.
        // All other links render normally.
        a({
          href,
          children,
          ...props
        }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
          children?: React.ReactNode;
        }) {
          if (href?.startsWith('#cite-')) {
            const n = parseInt(href.replace('#cite-', ''), 10);
            const chunkId = indexToChunkId[n];
            const chunkText = chunkId ? chunkMap[chunkId] ?? '' : '';
            return (
              <CitationBadge
                chunkText={chunkText}
                document={chunkId ? chunkDocuments[chunkId] : undefined}
              />
            );
          }
          return (
            <a href={href} {...props}>
              {children}
            </a>
          );
        },
      }}
    >
      {processedContent}
    </Markdown>
  );
}

const SkeletonMessage = () => {
  return (
    <div className="flex flex-row gap-2">
      <Skeleton className="h-8 w-8 rounded-full" />
      <div className="flex flex-col gap-2 flex-grow">
        <Skeleton className="w-5/6 h-2" />
        <Skeleton className="w-2/6 h-2" />
        <Skeleton className="w-4/6 h-2" />
        <Skeleton className="w-3/6 h-2" />
      </div>
    </div>
  );
};

const ThinkingMessage = () => {
  const t = useText('chat');
  return (
    <div
      data-testid="chat-thinking-indicator"
      className="flex items-center gap-2 text-sm text-muted-foreground"
    >
      <span>{t('thinking')}</span>
      <span className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-muted-foreground"
            animate={{ opacity: [0.3, 1, 0.3] }}
            transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
          />
        ))}
      </span>
    </div>
  );
};

const variants: Variants = {
  visible: (i) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: i * 0.1,
    },
  }),
  hidden: { opacity: 0, y: -50 },
};

const Message = ({
  role,
  content,
  context,
  isDoneStreaming,
  usrMessage,
  citations,
  chunkMap,
  chunkIndexMap,
}: MessageProps) => {
  const chunkDocuments = useMemo(() => {
    const map: ChunkDocumentMap = {};
    for (const doc of context ?? []) {
      for (const chunk of doc.chunks ?? []) {
        map[chunk.id] = { id: doc.id, title: doc.title };
      }
    }
    return map;
  }, [context]);

  // Only return early for assistant messages with empty content
  // For user messages, we want to display them even with empty content
  if (role === 'assistant' && (!content || content.trim() === '')) return null;

  // For user messages, prioritize usrMessage if available
  // For other roles, use the regular content
  // Ensure we handle empty strings properly for user messages
  const displayContent = content;
  // Show context sources below the answer once it has been fully rendered
  const showContext =
    role === 'assistant' &&
    isDoneStreaming &&
    context &&
    Array.isArray(context) &&
    context.length > 0;

  return (
    <div className="w-full">
      {/* Message with avatar */}
      <motion.div
        animate={{ translateY: 0 }}
        initial={{ translateY: 20 }}
        data-testid={
          role === 'user' ? 'chat-message-user' : 'chat-message-assistant'
        }
        className="flex w-full"
      >
        {/* Message content */}
        <div
          className={cn('flex flex-col w-full', {
            'bg-secondary p-4 rounded-xl': role === 'user',
          })}
        >
          <div
            className={cn(
              'text-foreground',
              role === 'assistant' && 'chat-markdown'
            )}
          >
            {role === 'user' ? (
              <div className="whitespace-pre-wrap">
                {displayContent || '...'}
              </div>
            ) : chunkMap &&
              chunkIndexMap &&
              Object.keys(chunkMap).length > 0 &&
              /\[\d+\]/.test(displayContent) ? (
              // Inline [n] citation markers present (multi-agent or standard RAG).
              // Render with CitedMarkdown so each [n] becomes a hoverable tooltip.
              <CitedMarkdown
                content={displayContent}
                chunkMap={chunkMap}
                chunkIndexMap={chunkIndexMap}
                chunkDocuments={chunkDocuments}
              />
            ) : citations && isDoneStreaming && chunkMap && chunkIndexMap ? (
              <AnnotatedMarkdown
                content={displayContent}
                citations={citations}
                chunkMap={chunkMap}
                chunkIndexMap={chunkIndexMap}
                chunkDocuments={chunkDocuments}
              />
            ) : (
              <Markdown remarkPlugins={[remarkGfm]}>{displayContent}</Markdown>
            )}
          </div>
        </div>
      </motion.div>

      {/* Context sources below the assistant answer */}
      {showContext && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="mt-2 mb-4"
        >
          <ContextSources context={context!} />
        </motion.div>
      )}
    </div>
  );
};

export { Message, SkeletonMessage, ThinkingMessage };
