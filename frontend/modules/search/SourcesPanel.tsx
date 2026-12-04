// Right-hand panel of the chat: the documents and passages a question was
// answered from. It shows one question's sources at a time (the latest by
// default). Citations in an answer open it on their passage: the document's
// passages unfold, the cited one is scrolled into view and highlighted.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, FileText, Share2, X } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { useText } from '@/components/TranslationProvider';
import { DocumentWithChunk } from '@/server/routers/search';

/** Opens the panel on the sources of the user message at `index`, optionally on one passage. */
export type OpenSources = (index: number, chunkId?: string) => void;

export const SourcesPanelContext = createContext<OpenSources | null>(null);

export const useOpenSources = () => useContext(SourcesPanelContext);

// Marks a source that the knowledge graph (chat mode 'graph') added.
export function GraphBadge() {
  const t = useText('chat');
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 text-violet-700 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap">
      <Share2 size={9} />
      {t('graphSourceBadge')}
    </span>
  );
}

function SourceCard({
  doc,
  effectiveAnonymization,
  chunkIndexMap,
  focusChunkId,
  focusNonce,
}: {
  doc: DocumentWithChunk;
  effectiveAnonymization: boolean;
  chunkIndexMap?: { [chunkId: string]: number };
  focusChunkId?: string;
  focusNonce: number;
}) {
  const tu = useText('ui');
  const t = useText('chat');
  const chunks = Array.isArray(doc.chunks) ? doc.chunks : [];
  const holdsFocus = !!focusChunkId && chunks.some((c) => c.id === focusChunkId);
  const [chunksOpen, setChunksOpen] = useState(holdsFocus);
  const focusRef = useRef<HTMLDivElement | null>(null);
  const graphChunks = chunks.filter((c) => c.source === 'graph').length;

  // A citation pointing into this document: unfold it and bring the passage into view.
  useEffect(() => {
    if (holdsFocus) setChunksOpen(true);
  }, [holdsFocus, focusNonce]);
  useEffect(() => {
    if (!holdsFocus || !chunksOpen) return;
    const timer = setTimeout(
      () => focusRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      220
    );
    return () => clearTimeout(timer);
  }, [holdsFocus, chunksOpen, focusNonce]);

  const textOf = (chunk: DocumentWithChunk['chunks'][number]) =>
    effectiveAnonymization ? chunk.text_anonymized || chunk.text || '' : chunk.text || '';

  return (
    <div
      className={cn(
        'flex flex-col flex-shrink-0 bg-white rounded-xl border overflow-hidden',
        holdsFocus ? 'border-amber-400 shadow-sm' : 'border-orange-100'
      )}
    >
      <div className="flex flex-col gap-1 px-3 pt-3 pb-2">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <FileText size={11} />
          <span className="truncate">{doc.external ? 'LLAC' : doc.id ? `documents › ${doc.id}` : ''}</span>
          {(doc.fromGraph || graphChunks > 0) && (
            <span className="ml-auto">
              <GraphBadge />
            </span>
          )}
        </div>
        {doc.external ? (
          <span className="block text-sm font-semibold text-slate-800 leading-snug [overflow-wrap:anywhere]">
            {doc.title}
          </span>
        ) : (
          <Link href={`/documents/${doc.id || ''}`} className="block min-w-0">
            <span className="block text-sm font-semibold text-blue-700 hover:underline leading-snug [overflow-wrap:anywhere]">
              {doc.title || t('document')}
            </span>
          </Link>
        )}
        {doc.preview && (
          <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">{doc.preview}</p>
        )}
      </div>

      {chunks.length > 0 && (
        <div className="border-t border-orange-100">
          <button
            onClick={() => setChunksOpen((o) => !o)}
            aria-expanded={chunksOpen}
            className="flex items-center gap-1.5 w-full px-3 py-2 text-xs font-medium text-orange-700 hover:bg-orange-50 transition-colors text-left cursor-pointer"
          >
            <motion.span
              animate={{ rotate: chunksOpen ? 180 : 0 }}
              transition={{ duration: 0.2 }}
              className="inline-flex"
            >
              <ChevronDown size={12} />
            </motion.span>
            {chunksOpen
              ? t('hidePassages')
              : doc.full_docs
              ? t('fullDocumentSections', { n: chunks.length })
              : `${chunks.length} ${t('relevantPassages')}`}
          </button>

          <AnimatePresence initial={false}>
            {chunksOpen && (
              <motion.div
                key="chunks"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="flex flex-col gap-2 px-3 pt-1 pb-3">
                  {doc.full_docs && (
                    <div className="text-[11px] text-slate-500 italic">{t('fullDocumentNote')}</div>
                  )}
                  {chunks.map((chunk, ci) => {
                    const focused = chunk.id === focusChunkId;
                    const n = chunk.id ? chunkIndexMap?.[chunk.id] : undefined;
                    return (
                      <div
                        key={`${chunk.id || ''}-${ci}`}
                        ref={focused ? focusRef : undefined}
                        className={cn(
                          'text-xs text-slate-700 leading-relaxed rounded-lg px-2.5 py-2 border whitespace-pre-wrap break-words transition-colors',
                          focused
                            ? 'bg-amber-100 border-amber-400 ring-2 ring-amber-200'
                            : chunk.source === 'graph'
                            ? 'bg-violet-50/60 border-violet-100'
                            : 'bg-orange-50/60 border-orange-100'
                        )}
                      >
                        {(n !== undefined || chunk.source === 'graph') && (
                          <div className="flex items-center gap-1.5 mb-1">
                            {n !== undefined && (
                              <span
                                className={cn(
                                  'font-semibold text-[11px]',
                                  focused ? 'text-amber-800' : 'text-orange-400'
                                )}
                              >
                                [{n}]
                              </span>
                            )}
                            {chunk.source === 'graph' && <GraphBadge />}
                          </div>
                        )}
                        {textOf(chunk) || tu('noContent')}
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

export function SourcesPanel({
  question,
  docs,
  graphFacts,
  chunkIndexMap,
  focusChunkId,
  focusNonce,
  effectiveAnonymization,
  onClose,
}: {
  question?: string;
  docs: DocumentWithChunk[];
  graphFacts?: string[];
  chunkIndexMap?: { [chunkId: string]: number };
  focusChunkId?: string;
  focusNonce: number;
  effectiveAnonymization: boolean;
  onClose: () => void;
}) {
  const t = useText('chat');
  const passages = docs.reduce((n, d) => n + (d.chunks?.length ?? 0), 0);
  return (
    <aside className="flex flex-col h-full min-h-0 bg-orange-50/50">
      <div className="flex items-start gap-2 px-4 pt-4 pb-3 border-b border-orange-200 bg-orange-50">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-slate-800">{t('sourcesPanelTitle')}</div>
          <div className="text-[11px] text-slate-400 tabular-nums">
            {docs.length} {docs.length === 1 ? 'source' : 'sources'} · {passages} {t('passages')}
          </div>
          {question && (
            <p className="mt-1 text-xs text-slate-500 line-clamp-2 break-words">{question}</p>
          )}
        </div>
        <button
          onClick={onClose}
          aria-label={t('closeSources')}
          className="rounded-md p-1.5 text-orange-400 hover:text-orange-700 hover:bg-orange-100"
        >
          <X size={16} />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 flex flex-col gap-2">
        {graphFacts && graphFacts.length > 0 && (
          <div className="flex flex-col flex-shrink-0 gap-1 bg-white rounded-xl border border-violet-100 px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Share2 size={12} className="text-violet-600" />
              {t('graphFactsTitle')}
            </div>
            <ul className="list-disc pl-5 text-xs text-slate-600 leading-relaxed">
              {graphFacts.map((f, fi) => (
                <li key={fi}>{f}</li>
              ))}
            </ul>
          </div>
        )}
        {docs.length === 0 ? (
          <p className="text-xs text-slate-400 px-1">{question ? t('noSources') : t('noSourcesYet')}</p>
        ) : (
          docs.map((doc, i) => (
            <SourceCard
              key={`${doc.id}-${i}`}
              doc={doc}
              effectiveAnonymization={effectiveAnonymization}
              chunkIndexMap={chunkIndexMap}
              focusChunkId={focusChunkId}
              focusNonce={focusNonce}
            />
          ))
        )}
      </div>
    </aside>
  );
}
