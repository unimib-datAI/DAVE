import { Slider } from '@/components/Slider';
import { useForm } from '@/hooks';
import { Button, Switch, Tooltip } from '@heroui/react';
import { Select } from 'antd';
import { Message, ThinkingMessage } from './Message';
import { AgentStepProgress } from './AgentStepProgress';
// import { Button } from '@/components';
import {
  GenerateOptions,
  useChat,
  Message as ChatMessage,
} from '@/hooks/use-chat';
import { FileText, RotateCcw, Lock, PanelRightOpen } from 'lucide-react';
import { ScrollArea } from '@/components/ScrollArea';
import { Checkbox } from '@/components/Checkbox';
import { useMutation, useQuery } from '@/utils/trpc';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/router';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/Tabs';
import { MostSimilarDocumentsListSkeleton } from './MostSimilarDocumentsListSkeleton';
import Link from 'next/link';
import { DocumentWithChunk } from '@/server/routers/search';
import { ButtonSend } from './ButtonSend';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useAtom } from 'jotai';
import {
  filteredDocumentIdsAtom,
  globalAnonymizationAtom,
  searchNarrowedAtom,
} from '@/utils/atoms';
import {
  useConversationRated,
  useChatDispatch,
} from '@/modules/chat/ChatProvider';
import { current } from 'immer';
import { Radio } from 'antd';
import { useText } from '@/components/TranslationProvider';
import RateConversation from '@/components/RateConversation/RateConversation';
import { activeCollectionAtom } from '@/atoms/collection';
import { chatDraftAtom } from '@/atoms/chatDraft';
import { llmSettingsAtom, DEFAULT_SYSTEM_PROMPT } from '@/atoms/llmSettings';
import { Fragment, useCallback, useRef, useState, useEffect } from 'react';
import { SourcesPanel, SourcesPanelContext } from './SourcesPanel';
import {
  CHAT_MODES,
  GRAPH_ENABLED,
  isGraphMode,
  isServerSideMode,
  type ChatMode,
} from '@/lib/chatMode';

type Form = GenerateOptions & {
  message: string;
  retrievalMethod: string;
  useDocumentContext: boolean;
  useCurrentDocumentContext: boolean;
  force_rag: boolean;
  mode: ChatMode;
};

function urlToPathArray(url: string) {
  // const urlObj = new URL(url);
  return url.split('/').filter(Boolean); // Split on / and remove empty strings
  // Concatenate hostname with pathnames
}

type ResourcesProps = {
  documents: DocumentWithChunk[];
  isLoading?: boolean;
};

const Resources = ({ documents, isLoading }: ResourcesProps) => {
  const t = useText('chat');
  return (
    <>
      {!isLoading ? (
        <MostSimilarDocumentsListSkeleton />
      ) : (
        <div className="flex flex-col gap-2">
          <span className="text-base tracking-tighter font-semibold">
            {t('resources')}
          </span>
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-col rounded-md border-[1px] border-solid border-slate-200 p-2"
            >
              <div className="flex flex-row items-center gap-2">
                <FileText size={14} />
                <span className="text-gray-400 text-xs whitespace-nowrap text-ellipsis overflow-hidden">
                  {urlToPathArray(`/documents/${doc.id}`).join(' > ')}
                </span>
              </div>
              <Link href={`/documents/${doc.id}`}>
                <span className="underline text-blue-500 text-xs">
                  {doc.title}
                </span>
              </Link>
              <div className="text-xs">{doc.preview}</div>
            </div>
          ))}
        </div>
      )}
    </>
  );
};

type ChatPanel = {
  devMode?: boolean;
  canDevMode?: boolean;
};

const ChatPanel = ({ devMode, canDevMode }: ChatPanel) => {
  const t = useText('chat');
  const tu = useText('ui');
  const {
    state,
    isStreaming,
    isLoading,
    appendMessage,
    restartChat,
    agentSteps,
  } = useChat({
    endpoint: '/generate',
    // No greeting: the chat starts empty and the user asks first.
    initialMessages: [],
  });
  const [filteredDocumentIds] = useAtom(filteredDocumentIdsAtom);
  const [searchNarrowed] = useAtom(searchNarrowedAtom);
  const [activeCollection] = useAtom(activeCollectionAtom);
  // A tooltip above a select would cover its dropdown, which opens upwards:
  // the tooltip is switched off while the dropdown is open.
  const [modeOpen, setModeOpen] = useState(false);
  const [thinkingOpen, setThinkingOpen] = useState(false);
  const [llmSettings] = useAtom(llmSettingsAtom);

  // Local state for input fields
  const [tempInput, setTempInput] = useState(
    (llmSettings.defaultTemperature ?? 0.7).toString()
  );
  const [maxTokensInput, setMaxTokensInput] = useState(
    (llmSettings.defaultMaxTokens ?? 8192).toString()
  );
  const [topPInput, setTopPInput] = useState(
    (llmSettings.defaultTopP ?? 0.95).toString()
  );
  const [topKInput, setTopKInput] = useState(
    (llmSettings.defaultTopK ?? 40).toString()
  );
  const [freqPenaltyInput, setFreqPenaltyInput] = useState(
    (llmSettings.defaultFrequencyPenalty ?? 1.15).toString()
  );

  // Parse predefined questions from environment variable
  const predefinedQuestions =
    typeof process.env.NEXT_PUBLIC_QUESTIONS === 'string'
      ? process.env.NEXT_PUBLIC_QUESTIONS.split('-|').filter(
          (q) => q.trim() !== ''
        )
      : [];
  const conversationRated = useConversationRated();
  const dispatch = useChatDispatch();
  const mostSimilarDocumentsMutation = useMutation([
    'search.mostSimilarDocuments',
  ]);
  const graphContextMutation = useMutation(['hippo.chatContext']);
  const { data: session } = useSession();
  const token = (session as any)?.accessToken as string | undefined;
  const [isAnonymized] = useAtom(globalAnonymizationAtom);
  // The "Standard + Graph RAG" mode is offered only once the active
  // collection's graph is built.
  const collectionId = activeCollection?.id;
  const { data: graphStatus } = useQuery(
    ['hippo.status', { id: collectionId ?? '', token }],
    { enabled: GRAPH_ENABLED && Boolean(collectionId), refetchOnWindowFocus: false }
  );
  const graphReady = graphStatus?.state === 'done';

  const [draft, setDraft] = useAtom(chatDraftAtom);
  const { register, value, onSubmit, setValue } = useForm<Form>({
    temperature: llmSettings.defaultTemperature ?? 0.7,
    max_new_tokens: llmSettings.defaultMaxTokens ?? 8192,
    top_p: llmSettings.defaultTopP ?? 0.95,
    token_repetition_penalty_max: llmSettings.defaultFrequencyPenalty ?? 1.15,
    system:
      llmSettings.defaultSystemPrompt ||
      process.env.NEXT_PUBLIC_SYSTEM_PROMPT ||
      DEFAULT_SYSTEM_PROMPT,
    message: draft.message,
    useDocumentContext: true,
    retrievalMethod: 'full',
    useCurrentDocumentContext: false,
    top_k: llmSettings.defaultTopK ?? 40,
    thinking_effort: llmSettings.defaultThinkingEffort ?? 'medium',
    force_rag: false,
    mode: draft.mode,
    thinking: draft.thinking,
  });

  useEffect(() => {
    setDraft({ message: value.message, mode: value.mode, thinking: value.thinking });
  }, [value.message, value.mode, value.thinking, setDraft]);

  const fieldTemperature = register('temperature');
  const fieldMaxNewTokens = register('max_new_tokens');
  const fieldTopP = register('top_p');
  const fieldTopk = register('top_k');
  const fieldThinkingEffort = register('thinking_effort');
  const fieldFrequencyPenalty = register('token_repetition_penalty_max');
  const fieldUseDocumentContext = register('useDocumentContext');
  const fieldRetrievalMethod = register('retrievalMethod');
  const useCurrentDocumentContext = register('useCurrentDocumentContext');
  const fieldForceRag = register('force_rag');

  // Switched to a collection without a built graph: fall back to standard RAG
  // visibly, rather than silently answering without the graph.
  useEffect(() => {
    if (isGraphMode(value.mode) && graphStatus && !graphReady) {
      setValue({ mode: 'standard' });
    }
  }, [value.mode, graphStatus, graphReady, setValue]);

  const handleFormSubmit = async (formValues: Form) => {
    if (formValues.message === '') {
      return;
    }
    const useDocumentContext = !devMode || formValues.useDocumentContext;
    const currentUrl = window.location.href;
    let filterIds: string[] = [];
    if (currentUrl.includes('search') && formValues.useCurrentDocumentContext) {
      // Scope to whatever the /search page currently shows, already reduced
      // to the applied facet filters (or every loaded document when none
      // are applied) - kept in sync via filteredDocumentIdsAtom.
      filterIds = filteredDocumentIds;
    } else if (
      currentUrl.includes('documents') &&
      formValues.useCurrentDocumentContext
    ) {
      const urlObj = new URL(currentUrl);
      const documentId = urlObj.pathname.split('/').pop();
      if (documentId) filterIds = [documentId];
    }
    // filterIds = [
    //   '4cc9b4d17a4e1da6320148b6aa4a55b8dd22af1d2cee4a5b8a70abff4c100c91',
    //   'aaf5b3db91bbee9b924bb43b5155b8d83ea351cf680219871cc163b4efec16b8',
    //   '6256c9c52e31f2e5967d457aa9e3dda502cb6cd7b8bb9df6015862ef9f9cd97f',
    // ];

    // When multi-agent mode is enabled the pipeline handles its own retrieval
    // internally (dense / fulltext / hybrid / summary). We skip the pre-fetch
    // here and instead pass filterIds so the pipeline can scope results.
    let context;
    let graphFacts: string[] | undefined;
    if (isServerSideMode(formValues.mode)) {
      context = undefined; // agent and deep research fetch their own context
    } else if (useDocumentContext && isGraphMode(formValues.mode) && graphReady && collectionId) {
      // 'graph': standard retrieval + the graph's passages and facts, in one
      // call. 'graphOnly': the graph's passages and facts alone.
      const res = await graphContextMutation.mutateAsync({
        id: collectionId,
        token,
        query: formValues.message,
        filter_ids: filterIds,
        retrievalMethod: formValues.retrievalMethod,
        force_rag: formValues.force_rag,
        anonymized: isAnonymized,
        graphOnly: formValues.mode === 'graphOnly',
      });
      context = res.documents;
      graphFacts = res.facts;
    } else if (useDocumentContext) {
      context = await mostSimilarDocumentsMutation.mutateAsync({
        query: formValues.message,
        filter_ids: filterIds,
        retrievalMethod: formValues.retrievalMethod,
        force_rag: formValues.force_rag,
        collectionId: activeCollection ? activeCollection.id : undefined,
      });
    }

    appendMessage({
      ...formValues,
      context,
      graphFacts,
      devMode,
      // Always pass filterIds – use-chat will forward them to the API
      filterIds: filterIds.length > 0 ? filterIds : undefined,
    });
    setValue({
      message: '',
    });
  };

  // The latest question: the agent steps are shown right under it.
  const lastUserIndex = state.messages.map((m) => m.role).lastIndexOf('user');

  // Sources panel (right): one question's documents and passages. It follows
  // the latest question that has sources; a question's "sources" button or a
  // citation [n] in its answer opens it on that question (and that passage).
  const [sources, setSources] = useState<{ index: number; chunkId?: string; nonce: number } | null>(null);
  // null until the user opens or closes it: then shown only if there is room.
  const [sourcesChoice, setSourcesOpen] = useState<boolean | null>(null);
  const openSources = useCallback((index: number, chunkId?: string) => {
    setSources((s) => ({ index, chunkId, nonce: (s?.nonce ?? 0) + 1 }));
    setSourcesOpen(true);
  }, []);
  const latestSourcesIndex = (() => {
    for (let i = state.messages.length - 1; i >= 0; i--) {
      const m = state.messages[i];
      if (m.role === 'user' && Array.isArray(m.context) && m.context.length > 0) return i;
    }
    return -1;
  })();
  const latestSourcesKey =
    latestSourcesIndex >= 0
      ? `${latestSourcesIndex}:${state.messages[latestSourcesIndex].context?.length ?? 0}`
      : '';
  useEffect(() => {
    if (latestSourcesIndex < 0) {
      setSources(null);
      return;
    }
    setSources((s) => ({ index: latestSourcesIndex, nonce: (s?.nonce ?? 0) + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestSourcesKey]);
  // Panel width: dragged from its left edge, remembered in this browser.
  const SOURCES_WIDTH_KEY = 'dave.chat.sourcesWidth';
  const DEFAULT_SOURCES_WIDTH = 400;
  const rowRef = useRef<HTMLDivElement | null>(null);
  // In a narrow chat panel the side panels lie over the conversation.
  const [narrow, setNarrow] = useState(true);
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const observer = new ResizeObserver(([entry]) => {
      // 0 while the chat panel is hidden: keep the last layout
      if (entry.contentRect.width > 0) setNarrow(entry.contentRect.width < 760);
    });
    observer.observe(row);
    return () => observer.disconnect();
  }, []);
  const sourcesOpen = sourcesChoice ?? !narrow;
  const [sourcesWidth, setSourcesWidth] = useState(DEFAULT_SOURCES_WIDTH);
  const [resizing, setResizing] = useState(false);
  useEffect(() => {
    try {
      const saved = parseInt(window.localStorage.getItem(SOURCES_WIDTH_KEY) ?? '', 10);
      if (Number.isFinite(saved) && saved > 0) setSourcesWidth(saved);
    } catch {
      // storage unavailable: keep the default
    }
  }, []);
  const clampSourcesWidth = (w: number) => {
    const total = rowRef.current?.clientWidth ?? 1200;
    return Math.round(Math.min(Math.max(w, 280), Math.max(280, total * 0.7)));
  };
  const saveSourcesWidth = (w: number) => {
    try {
      window.localStorage.setItem(SOURCES_WIDTH_KEY, String(w));
    } catch {
      // storage unavailable: the width lasts for this session only
    }
  };
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setResizing(true);
    let last = sourcesWidth;
    const move = (ev: PointerEvent) => {
      const right = rowRef.current?.getBoundingClientRect().right ?? window.innerWidth;
      last = clampSourcesWidth(right - ev.clientX);
      setSourcesWidth(last);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      setResizing(false);
      saveSourcesWidth(last);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };
  const resizeByKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 80 : 20;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const w = clampSourcesWidth(sourcesWidth + (e.key === 'ArrowLeft' ? step : -step));
    setSourcesWidth(w);
    saveSourcesWidth(w);
  };

  const sourcesMessage = sources ? state.messages[sources.index] : undefined;
  const sourcesDocs =
    sourcesMessage && Array.isArray(sourcesMessage.context) ? sourcesMessage.context : [];
  const sourcesAnswer = sources ? state.messages[sources.index + 1] : undefined;
  // The panel stays mounted across pages: follow the router.
  const path = useRouter().asPath.split('?')[0];
  const pageScope = path.includes('documents')
    ? 'document'
    : path.includes('search')
    ? 'search'
    : null;
  // "Only this document / the documents shown": on by default on a document
  // page, and on the search page once an actual search is done (text or facet
  // filters) - not for the plain listing of every document. Set again when
  // that changes; the user can still switch it by hand.
  useEffect(() => {
    if (!pageScope) return;
    setValue({ useCurrentDocumentContext: pageScope === 'document' ? true : searchNarrowed });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageScope, searchNarrowed]);
  const hasMessages = state.messages.some((m) => m.role === 'user' || m.role === 'assistant');

  const modeHelp: Record<ChatMode, string> = {
    standard: t('modeHelpStandard'),
    graph: t('modeHelpGraph'),
    graphOnly: t('modeHelpGraphOnly'),
    auto: t('modeHelpAuto'),
    agent: t('modeHelpAgent'),
    tools: t('modeHelpTools'),
    deep: t('modeHelpDeep'),
    llac: t('modeHelpLlac'),
  };
  const modeLabel: Record<ChatMode, string> = {
    standard: t('modeStandard'),
    graph: t('modeGraph'),
    graphOnly: t('modeGraphOnly'),
    auto: t('modeAuto'),
    agent: t('modeAgent'),
    tools: t('modeTools'),
    deep: t('modeDeep'),
    llac: t('modeLlac'),
  };

  // Show the indicator from submit until the first assistant token arrives
  const lastMessage = state.messages[state.messages.length - 1];
  const isThinking =
    isLoading ||
    (isStreaming &&
      (!lastMessage ||
        lastMessage.role !== 'assistant' ||
        lastMessage.content === ''));

  const chatState =
    mostSimilarDocumentsMutation.isLoading || graphContextMutation.isLoading
    ? 'searching'
    : isStreaming
    ? 'generating'
    : 'idle';

  return (
    <SourcesPanelContext.Provider value={openSources}>
    <div
      ref={rowRef}
      className={cn('relative flex flex-row flex-grow min-h-0 overflow-hidden', resizing && 'select-none cursor-col-resize')}
    >
      <div className="flex-grow flex flex-col min-w-0">
        <ScrollArea scrollToBottom className="flex-grow px-6 pt-6">
          <div
            className={cn('flex flex-col gap-4', {
              'max-w-6xl': !devMode,
            })}
          >
            {state.messages.map((message, index) => {
              // Agent pipeline progress of the latest question: right under it,
              // so the answer streams below the steps. Open while it runs,
              // folded into a one-line summary when done, until the next question.
              const steps =
                index === lastUserIndex &&
                isServerSideMode(value.mode) &&
                agentSteps.length > 0 ? (
                  <AgentStepProgress
                    key={`steps-${index}`}
                    steps={agentSteps}
                    isStreaming={isLoading || isStreaming}
                  />
                ) : null;
              if (
                message.role !== 'system' &&
                (message.content !== '' || message.role === 'user')
              ) {
                return (
                  <Fragment key={index}>
                    <Message
                      {...message}
                      context={message.context ? message.context : []}
                      isDoneStreaming={message.isDoneStreaming ?? true}
                      sourcesIndex={
                        message.role === 'user'
                          ? index
                          : state.messages.slice(0, index).map((m) => m.role).lastIndexOf('user')
                      }
                    />
                    {steps}
                  </Fragment>
                );
              }
              return steps;
              // Include all non-system messages, even if content is empty for user messages
            })}
            {!hasMessages && !isThinking && (
              <div className="flex flex-col items-center justify-center text-center gap-2 py-16 px-6 text-slate-400 select-none">
                <FileText size={28} className="text-slate-300" />
                <p className="text-base font-medium text-slate-500 m-0">{t('emptyChatTitle')}</p>
                <p className="text-sm max-w-md m-0">{t('emptyChatHint')}</p>
              </div>
            )}
            {isThinking && <ThinkingMessage />}
            {/* Display rating component only when there are more than 1 messages, and when  streaming the message */}
            {!isLoading && !isStreaming && state.messages.length > 1 && (
              <RateConversation state={state} />
            )}
          </div>
        </ScrollArea>
        <div className="flex flex-col  p-6">
          <form
            className="flex flex-col gap-3"
            onSubmit={onSubmit(handleFormSubmit)}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Toolbar: each control shows its name; hovering explains the current choice */}
            <div className="flex flex-wrap items-center gap-2">
              <Tooltip
                content={modeHelp[(value.mode ?? 'agent') as ChatMode]}
                placement="top"
                isDisabled={modeOpen}
                closeDelay={0}
                className="max-w-xs pointer-events-none"
              >
                <div className="flex items-center h-9 rounded-lg border border-slate-200 bg-white pl-3 hover:border-slate-300">
                  <span className="text-xs font-medium text-slate-500 whitespace-nowrap">{t('mode')}</span>
                  <Select
                    id="chat-mode-select"
                    aria-label={t('mode')}
                    variant="borderless"
                    style={{ width: 190 }}
                    value={value.mode ?? 'agent'}
                    disabled={chatState !== 'idle'}
                    onChange={(mode: ChatMode) => setValue({ mode })}
                    onOpenChange={setModeOpen}
                    // Keeps the dropdown inside the chat window.
                    getPopupContainer={(trigger) => trigger.parentElement || document.body}
                    placement="topLeft"
                    popupMatchSelectWidth={340}
                    // Native scrolling: the virtual list assumes short rows of
                    // equal height and stutters with these multi-line options.
                    virtual={false}
                    labelRender={(o) => (
                      <span className="font-medium text-slate-800">
                        {modeLabel[o.value as ChatMode] ?? o.label}
                      </span>
                    )}
                    options={(
                      ['standard', 'graph', 'graphOnly', 'auto', 'agent', 'tools', 'deep', 'llac'] as ChatMode[]
                    ).filter((m) => CHAT_MODES.includes(m)).map((m) => {
                      const needsGraph = m === 'graph' || m === 'graphOnly';
                      return {
                        value: m,
                        disabled: needsGraph && !graphReady,
                        label: (
                          <div className="flex flex-col py-0.5 whitespace-normal">
                            <span className="text-sm font-medium">{modeLabel[m]}</span>
                            <span className="text-[11px] leading-snug text-slate-500">
                              {needsGraph && !graphReady ? t('modeGraphUnavailable') : modeHelp[m]}
                            </span>
                          </div>
                        ),
                      };
                    })}
                  />
                </div>
              </Tooltip>

              <Tooltip
                content={isServerSideMode(value.mode) ? t('reasoningHelpAgent') : t('reasoningHelp')}
                placement="top"
                isDisabled={thinkingOpen}
                closeDelay={0}
                className="max-w-xs pointer-events-none"
              >
                <div
                  className={cn(
                    'flex items-center h-9 rounded-lg border border-slate-200 bg-white pl-3 hover:border-slate-300',
                    isServerSideMode(value.mode) && 'opacity-60'
                  )}
                >
                  <span className="text-xs font-medium text-slate-500 whitespace-nowrap">{t('reasoning')}</span>
                  <Select
                    id="chat-thinking-select"
                    aria-label={t('reasoning')}
                    variant="borderless"
                    style={{ width: 112 }}
                    value={value.thinking ?? 'off'}
                    disabled={chatState !== 'idle' || isServerSideMode(value.mode)}
                    onChange={(thinking) => setValue({ thinking })}
                    onOpenChange={setThinkingOpen}
                    getPopupContainer={(trigger) => trigger.parentElement || document.body}
                    placement="topLeft"
                    labelRender={(o) => <span className="font-medium text-slate-800">{o.label}</span>}
                    options={[
                      { value: 'off', label: t('thinkingOff') },
                      { value: 'low', label: t('thinkingLow') },
                      { value: 'medium', label: t('thinkingMedium') },
                      { value: 'high', label: t('thinkingHigh') },
                    ]}
                  />
                </div>
              </Tooltip>

              {/* LLAC answers from its own regulations, not from DAVE documents */}
              {pageScope && value.mode !== 'llac' && (
                <Tooltip
                  content={
                    !value.useCurrentDocumentContext
                      ? t('limitHelpOff')
                      : pageScope === 'document'
                      ? t('limitHelpOnDocument')
                      : t('limitHelpOnSearch')
                  }
                  placement="top"
                  closeDelay={0}
                  className="max-w-xs pointer-events-none"
                >
                  <div className="flex items-center gap-2 h-9 rounded-lg border border-slate-200 bg-white px-3 hover:border-slate-300">
                    <Switch
                      id="chat-context-switch"
                      size="sm"
                      aria-label={
                        pageScope === 'document'
                          ? t('useCurrentDocumentContext')
                          : t('useCurrentSearchResultsContext')
                      }
                      isSelected={Boolean(value.useCurrentDocumentContext)}
                      onChange={(newstate) => {
                        setValue({
                          useCurrentDocumentContext: Boolean(newstate.target.checked),
                        });
                      }}
                    >
                      <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
                        <span className="text-slate-500">{t('contextPrefix')} </span>
                        {pageScope === 'document' ? t('limitToDocument') : t('limitToSearch')}
                      </span>
                    </Switch>
                  </div>
                </Tooltip>
              )}
            </div>

            <div className="flex flex-row gap-2">
            <div className="flex flex-row items-center border-[1px] border-solid border-slate-200 rounded-md p-2 w-full gap-2">
              <input
                disabled={chatState !== 'idle'}
                id="chat-input"
                className="text-slate-800 resize-none bg-transparent w-full h-full border-none text-sm outline-none focus:outline-none focus:ring-0"
                spellCheck="false"
                placeholder={t('typeQuestionPlaceholder')}
                {...register('message')}
              />
            </div>
            <ButtonSend
              id="chat-send-btn"
              state={chatState}
              type="submit"
              className="bg-slate-900 text-white flex-shrink-0 whitespace-nowrap"
            >
              {t('send')}
            </ButtonSend>

            <Tooltip content={t('resetChat')}>
              <Button
                id="chat-reset-btn"
                color="primary"
                disabled={isStreaming}
                type="button"
                onPress={restartChat}
                className="bg-slate-900 text-white"
              >
                <RotateCcw />
              </Button>
            </Tooltip>
            </div>
          </form>
        </div>
      </div>
      {/* Shown even without sources; only the user closes it */}
      {sourcesOpen ? (
        <div
          className={cn(
            'flex-shrink-0 h-full min-h-0',
            narrow ? 'absolute inset-y-0 right-0 z-20 bg-white shadow-xl' : 'relative'
          )}
          style={{ width: narrow ? 'min(92%, 400px)' : sourcesWidth }}
        >
          {/* Drag (or arrow keys) to resize; double-click resets the width */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={tu('resizeSources')}
            aria-valuenow={sourcesWidth}
            tabIndex={0}
            onPointerDown={startResize}
            onKeyDown={resizeByKey}
            onDoubleClick={() => {
              setSourcesWidth(DEFAULT_SOURCES_WIDTH);
              saveSourcesWidth(DEFAULT_SOURCES_WIDTH);
            }}
            className={cn(
              'group absolute left-0 top-0 z-10 h-full w-2 -translate-x-1/2 cursor-col-resize touch-none flex justify-center focus-visible:outline-none',
            )}
          >
            <div
              className={cn(
                'h-full w-px bg-orange-200 transition-colors group-hover:w-0.5 group-hover:bg-orange-400 group-focus-visible:w-0.5 group-focus-visible:bg-orange-500',
                resizing && 'w-0.5 bg-orange-500'
              )}
            />
          </div>
          <SourcesPanel
            question={sourcesMessage?.content}
            docs={sourcesDocs}
            graphFacts={sourcesMessage?.graphFacts}
            chunkIndexMap={sourcesAnswer?.role === 'assistant' ? sourcesAnswer.chunkIndexMap : undefined}
            focusChunkId={sources?.chunkId}
            focusNonce={sources?.nonce ?? 0}
            effectiveAnonymization={sourcesMessage?.wasAnonymized ?? isAnonymized}
            onClose={() => setSourcesOpen(false)}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setSourcesOpen(true)}
          aria-label={t('openSources')}
          title={t('openSources')}
          className="flex-shrink-0 flex flex-col items-center gap-2 w-9 h-full pt-4 border-l border-orange-200 bg-orange-50 text-orange-500 hover:text-orange-700 hover:bg-orange-100 cursor-pointer"
        >
          <PanelRightOpen size={16} />
          <span className="text-xs font-medium [writing-mode:vertical-rl]">{t('sourcesPanelTitle')}</span>
        </button>
      )}
      <AnimatePresence>
        {devMode && (
          <motion.div
            initial={{ width: '0px', translateX: '100%' }}
            animate={{ width: '400px', translateX: 0 }}
            exit={{ width: '0px', translateX: '100%' }}
            className={cn(
              'flex-shrink-0 flex flex-col h-full',
              narrow && 'absolute inset-y-0 right-0 z-30 max-w-full bg-white shadow-xl'
            )}
            style={{ borderLeft: '1px solid rgba(0,0,0,0.1)' }}
          >
            {!canDevMode ? (
              <div className="flex flex-col items-center justify-center h-full gap-4 p-8">
                <Lock size={48} className="text-slate-300" />
                <div className="text-center">
                  <p className="font-semibold text-slate-700 text-sm">
                    {t('devModeNotAllowed')}
                  </p>
                  <p className="text-sm text-slate-500 mt-1">
                    {t('devModeNotAllowedDescription')}
                  </p>
                </div>
              </div>
            ) : (
              <ScrollArea className="h-full p-6">
                <div className="flex flex-col gap-8">
                  {/* Predefined Questions Select */}
                  {predefinedQuestions.length > 0 && (
                    <div className="flex flex-col gap-3">
                      <Tooltip
                        className="w-full"
                        placement="left"
                        content={t('selectPredefinedQuestionTooltip')}
                      >
                        <div className="flex flex-row justify-between w-full">
                          <span className="text-sm font-semibold">
                            {t('predefinedQuestions')}
                          </span>
                        </div>
                      </Tooltip>
                      <div onClick={(e) => e.stopPropagation()}>
                        <Select
                          id="predefined-questions-select"
                          style={{ width: '100%' }}
                          placeholder={t('selectQuestion')}
                          disabled={isStreaming}
                          onClick={(e) => {
                            e.stopPropagation();
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                          }}
                          onChange={(value) => {
                            if (value) {
                              setValue({ message: value });
                              // Focus on the input field after selecting a question
                              const inputField = document.querySelector(
                                'input[name="message"]'
                              );
                              if (inputField) {
                                (inputField as HTMLInputElement).focus();
                              }
                            }
                          }}
                          options={predefinedQuestions.map((question) => ({
                            value: question,
                            label: question,
                          }))}
                        />
                      </div>
                    </div>
                  )}
                  <div className="flex flex-col gap-3">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('temperatureTooltip')}
                    >
                      <div className="flex flex-row justify-between w-full">
                        <span className="text-sm font-semibold">
                          {t('temperature')}
                        </span>
                        <input
                          type="text"
                          className="text-sm w-16 px-1 border rounded"
                          value={tempInput}
                          onChange={(e) => {
                            setTempInput(e.target.value);
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val) && val >= 0 && val <= 1) {
                              fieldTemperature.onChange(val);
                            }
                          }}
                        />
                      </div>
                    </Tooltip>
                    <Slider
                      onValueChange={(value) => {
                        setTempInput(value[0].toString());
                        fieldTemperature.onChange(value);
                      }}
                      value={[fieldTemperature.value]}
                      max={1}
                      min={0}
                      step={0.1}
                    />
                  </div>
                  <div className="flex flex-col gap-3">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('maxNewTokensTooltip')}
                    >
                      <div className="flex flex-row justify-between w-full">
                        <span className="text-sm font-semibold">
                          {t('maxNewTokens')}
                        </span>
                        <input
                          type="text"
                          className="text-sm w-20 px-1 border rounded"
                          value={maxTokensInput}
                          onChange={(e) => {
                            setMaxTokensInput(e.target.value);
                            const val = parseInt(e.target.value);
                            if (!isNaN(val) && val >= 256 && val <= 131072) {
                              fieldMaxNewTokens.onChange(val);
                            }
                          }}
                        />
                      </div>
                    </Tooltip>

                    <Slider
                      onValueChange={(value) => {
                        setMaxTokensInput(value[0].toString());
                        fieldMaxNewTokens.onChange(value);
                      }}
                      value={[fieldMaxNewTokens.value]}
                      max={131072}
                      min={256}
                      step={256}
                    />
                  </div>
                  <div className="flex flex-col gap-3">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('topPTooltip')}
                    >
                      <div className="flex flex-row justify-between w-full">
                        <span className="text-sm font-semibold">
                          {t('topP')}
                        </span>
                        <input
                          type="text"
                          className="text-sm w-16 px-1 border rounded"
                          value={topPInput}
                          onChange={(e) => {
                            setTopPInput(e.target.value);
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val) && val >= 0 && val <= 1) {
                              fieldTopP.onChange(val);
                            }
                          }}
                        />
                      </div>
                    </Tooltip>
                    <Slider
                      onValueChange={(value) => {
                        setTopPInput(value[0].toString());
                        fieldTopP.onChange(value);
                      }}
                      value={[fieldTopP.value]}
                      max={1}
                      min={0}
                      step={0.1}
                    />
                  </div>
                  <div className="flex flex-col gap-3">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('topKTooltip')}
                    >
                      <div className="flex flex-row justify-between w-full">
                        <span className="text-sm font-semibold">
                          {t('topK')}
                        </span>
                        <input
                          type="text"
                          className="text-sm w-16 px-1 border rounded"
                          value={topKInput}
                          onChange={(e) => {
                            setTopKInput(e.target.value);
                            const val = parseInt(e.target.value);
                            if (!isNaN(val) && val >= 1 && val <= 100) {
                              fieldTopk.onChange(val);
                            }
                          }}
                        />
                      </div>
                    </Tooltip>
                    <Slider
                      onValueChange={(value) => {
                        setTopKInput(value[0].toString());
                        fieldTopk.onChange(value);
                      }}
                      value={[fieldTopk.value]}
                      max={100}
                      min={1}
                      step={1}
                    />
                  </div>
                  <div className="flex flex-col gap-3">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('frequencyPenaltyTooltip')}
                    >
                      <div className="flex flex-row justify-between w-full">
                        <span className="text-sm font-semibold">
                          {t('frequencyPenalty')}
                        </span>
                        <input
                          type="text"
                          className="text-sm w-16 px-1 border rounded"
                          value={freqPenaltyInput}
                          onChange={(e) => {
                            setFreqPenaltyInput(e.target.value);
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val) && val >= -2 && val <= 2) {
                              fieldFrequencyPenalty.onChange(val);
                            }
                          }}
                        />
                      </div>
                    </Tooltip>
                    <Slider
                      onValueChange={(value) => {
                        setFreqPenaltyInput(value[0].toString());
                        fieldFrequencyPenalty.onChange(value);
                      }}
                      value={[fieldFrequencyPenalty.value]}
                      max={2}
                      min={-2}
                      step={0.1}
                    />
                  </div>
                  <div className="flex flex-col gap-3">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('thinkingEffortTooltip')}
                    >
                      <span className="text-sm font-semibold">
                        {t('thinkingEffort')}
                      </span>
                    </Tooltip>
                    <Radio.Group
                      value={fieldThinkingEffort.value}
                      onChange={(e) =>
                        fieldThinkingEffort.onChange(e.target.value)
                      }
                    >
                      <Radio value="off">{t('thinkingOff')}</Radio>
                      <Radio value="low">{t('thinkingLow')}</Radio>
                      <Radio value="medium">{t('thinkingMedium')}</Radio>
                      <Radio value="high">{t('thinkingHigh')}</Radio>
                    </Radio.Group>
                  </div>
                  <div className="flex flex-col gap-3">
                    {/*<Tooltip
                    className="w-full"
                    color="invert"
                    placement="left"
                    content="The model will try to respond only using the context from the document retrieved based on the user query."
                  >
                    <div className="flex flex-row items-center gap-2 w-full">
                      <Checkbox
                        id="terms"
                        checked={fieldUseDocumentContext.value}
                        onCheckedChange={fieldUseDocumentContext.onChange}
                      />
                      <label
                        htmlFor="terms"
                        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                      >
                        Use documents context
                      </label>
                    </div>
                  </Tooltip>*/}
                    <span className="text-sm font-semibold">
                      {t('retrievalMethod')}
                    </span>
                    <Radio.Group
                      value={fieldRetrievalMethod.value}
                      onChange={(value) => {
                        // Create a new event to avoid reference issues
                        const newValue = value.target.value;
                        fieldRetrievalMethod.onChange(newValue);
                      }}
                    >
                      <Radio value="full">{t('hybridRetrieval')}</Radio>
                      <Radio value="hibrid_no_ner">
                        {t('hybridRetrievalNoNer')}
                      </Radio>
                      <Radio value="dense">{t('dense')}</Radio>
                      <Radio value="full-text">{t('fullText')}</Radio>
                      <Radio value="none">{t('none')}</Radio>
                    </Radio.Group>
                  </div>
                  <div className="flex flex-col gap-3">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('forceRagTooltip')}
                    >
                      <div className="flex flex-row items-center gap-2 w-full">
                        <Checkbox
                          id="force-rag"
                          checked={fieldForceRag.value}
                          onCheckedChange={fieldForceRag.onChange}
                        />
                        <label
                          htmlFor="force-rag"
                          className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                        >
                          {t('forceRag')}
                        </label>
                      </div>
                    </Tooltip>
                  </div>
                  <div className="flex flex-col gap-3">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('useMultiAgentTooltip')}
                    >
                      <div className="flex flex-row items-center gap-2 w-full">
                        <Checkbox
                          id="use-multi-agent"
                          checked={value.mode === 'agent'}
                          onCheckedChange={(checked) =>
                            setValue({ mode: checked ? 'agent' : 'standard' })
                          }
                        />
                        <label
                          htmlFor="use-multi-agent"
                          className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                        >
                          {t('useMultiAgentSystem')}
                        </label>
                      </div>
                    </Tooltip>
                  </div>
                  <div className="flex flex-col gap-3 flex-grow">
                    <Tooltip
                      className="w-full"
                      placement="left"
                      content={t('systemPromptTooltip')}
                    >
                      <div className="flex flex-row justify-between w-full">
                        <span className="text-sm font-semibold">
                          {t('systemPrompt')}
                        </span>
                      </div>
                    </Tooltip>
                    <div className="flex flex-row items-center border-[1px] border-solid border-slate-200 rounded-md p-1 w-full gap-2 flex-grow">
                      <textarea
                        disabled={isStreaming}
                        className="text-slate-800 resize-none bg-transparent w-full border-none text-sm h-full"
                        spellCheck="false"
                        rows={10}
                        {...register('system')}
                      />
                    </div>
                  </div>
                </div>
              </ScrollArea>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </SourcesPanelContext.Provider>
  );
};

export { ChatPanel };
