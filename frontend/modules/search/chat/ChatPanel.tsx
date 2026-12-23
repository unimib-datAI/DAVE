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
import { FileText, RotateCcw, Lock } from 'lucide-react';
import { ScrollArea } from '@/components/ScrollArea';
import { Checkbox } from '@/components/Checkbox';
import { useMutation } from '@/utils/trpc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/Tabs';
import { MostSimilarDocumentsListSkeleton } from '../documents/MostSimilarDocumentsListSkeleton';
import Link from 'next/link';
import { DocumentWithChunk } from '@/server/routers/search';
import { ButtonSend } from './ButtonSend';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useAtom } from 'jotai';
import { filteredDocumentIdsAtom } from '@/utils/atoms';
import {
  useConversationRated,
  useChatDispatch,
} from '@/modules/chat/ChatProvider';
import { current } from 'immer';
import { Radio } from 'antd';
import { useText } from '@/components/TranslationProvider';
import RateConversation from '@/components/RateConversation/RateConversation';
import { activeCollectionAtom } from '@/atoms/collection';
import { llmSettingsAtom, DEFAULT_SYSTEM_PROMPT } from '@/atoms/llmSettings';
import { useState, useEffect } from 'react';
import { isServerSideMode, type ChatMode } from '@/lib/chatMode';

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
  const {
    state,
    isStreaming,
    isLoading,
    appendMessage,
    restartChat,
    agentSteps,
  } = useChat({
    endpoint: '/generate',
    initialMessages: [
      {
        role: 'assistant',
        content: t('initialMessage'),
        isDoneStreaming: true,
      },
    ],
  });
  const [filteredDocumentIds] = useAtom(filteredDocumentIdsAtom);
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

  const { register, value, onSubmit, setValue } = useForm<Form>({
    temperature: llmSettings.defaultTemperature ?? 0.7,
    max_new_tokens: llmSettings.defaultMaxTokens ?? 8192,
    top_p: llmSettings.defaultTopP ?? 0.95,
    token_repetition_penalty_max: llmSettings.defaultFrequencyPenalty ?? 1.15,
    system:
      llmSettings.defaultSystemPrompt ||
      process.env.NEXT_PUBLIC_SYSTEM_PROMPT ||
      DEFAULT_SYSTEM_PROMPT,
    message: '',
    useDocumentContext: true,
    retrievalMethod: 'full',
    useCurrentDocumentContext: false,
    top_k: llmSettings.defaultTopK ?? 40,
    thinking_effort: llmSettings.defaultThinkingEffort ?? 'medium',
    force_rag: false,
    mode: 'agent', // the multi-agent pipeline is the default chat mode
    thinking: 'off',
  });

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
    if (isServerSideMode(formValues.mode)) {
      context = undefined; // agent and deep research fetch their own context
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
      devMode,
      // Always pass filterIds – use-chat will forward them to the API
      filterIds: filterIds.length > 0 ? filterIds : undefined,
    });
    setValue({
      message: '',
    });
  };

  // Show the indicator from submit until the first assistant token arrives
  const lastMessage = state.messages[state.messages.length - 1];
  const isThinking =
    isLoading ||
    (isStreaming &&
      (!lastMessage ||
        lastMessage.role !== 'assistant' ||
        lastMessage.content === ''));

  const chatState = mostSimilarDocumentsMutation.isLoading
    ? 'searching'
    : isStreaming
    ? 'generating'
    : 'idle';

  return (
    <div className="flex flex-row flex-grow min-h-0 overflow-hidden">
      <div className="flex-grow flex flex-col">
        <ScrollArea scrollToBottom className="flex-grow px-6 pt-6">
          <div
            className={cn('flex flex-col gap-4', {
              'max-w-6xl': !devMode,
            })}
          >
            {state.messages.map((message, index) => {
              if (
                message.role !== 'system' &&
                (message.content !== '' || message.role === 'user')
              ) {
                return (
                  <Message
                    key={index}
                    {...message}
                    context={message.context ? message.context : []}
                    isDoneStreaming={message.isDoneStreaming ?? true}
                  />
                );
              } else {
                return null;
              }
              // Include all non-system messages, even if content is empty for user messages
            })}
            {isThinking && <ThinkingMessage />}
            {/* Agent pipeline progress – visible during AND after multi-agent streaming.
                During: shows real-time running/done indicators.
                After: persists as a compact summary until the next query starts. */}
            {isServerSideMode(value.mode) && agentSteps.length > 0 && (
              <AgentStepProgress
                steps={agentSteps}
                isStreaming={isLoading || isStreaming}
              />
            )}
            {/* Display rating component only when there are more than 1 messages, and when  streaming the message */}
            {!isLoading && !isStreaming && state.messages.length > 1 && (
              <RateConversation state={state} />
            )}
          </div>
        </ScrollArea>
        <div className="flex flex-col  p-6">
          <form
            className="flex flex-row gap-2"
            onSubmit={onSubmit(handleFormSubmit)}
            onClick={(e) => e.stopPropagation()}
          >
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
            <Tooltip
              content={t('modeTooltip')}
              placement="top"
              isDisabled={modeOpen}
              closeDelay={0}
              className="max-w-xs pointer-events-none"
            >
              <div className="flex-shrink-0">
                <Select
                  id="chat-mode-select"
                  aria-label={t('mode')}
                  size="large"
                  style={{ width: 160 }}
                  value={value.mode ?? 'agent'}
                  disabled={chatState !== 'idle'}
                  onChange={(mode: ChatMode) => setValue({ mode })}
                  onOpenChange={setModeOpen}
                  // Same as the thinking select: the chat window closes on a
                  // mousedown outside its DOM node.
                  getPopupContainer={(trigger) =>
                    trigger.parentElement || document.body
                  }
                  placement="topLeft"
                  options={[
                    { value: 'standard', label: t('modeStandard') },
                    { value: 'agent', label: t('modeAgent') },
                    { value: 'deep', label: t('modeDeep') },
                  ]}
                />
              </div>
            </Tooltip>
            <Tooltip
              content={t('thinkingTooltip')}
              placement="top"
              isDisabled={thinkingOpen}
              closeDelay={0}
              className="max-w-xs pointer-events-none"
            >
              <div className="flex-shrink-0">
                <Select
                  id="chat-thinking-select"
                  aria-label={t('thinking')}
                  size="large"
                  style={{ width: 150 }}
                  value={value.thinking ?? 'off'}
                  disabled={
                    chatState !== 'idle' || isServerSideMode(value.mode)
                  }
                  onChange={(thinking) => setValue({ thinking })}
                  onOpenChange={setThinkingOpen}
                  // The chat window closes on any mousedown outside its DOM node, and
                  // antd renders the dropdown on document.body by default.
                  getPopupContainer={(trigger) =>
                    trigger.parentElement || document.body
                  }
                  placement="topLeft"
                  options={[
                    { value: 'off', label: t('thinkingOff') },
                    { value: 'low', label: t('thinkingLow') },
                    { value: 'medium', label: t('thinkingMedium') },
                    { value: 'high', label: t('thinkingHigh') },
                  ]}
                />
              </div>
            </Tooltip>
            {(window.location.href.includes('documents') ||
              window.location.href.includes('search')) && (
              <Tooltip
                content={
                  window.location.href.includes('documents')
                    ? t('useCurrentDocumentContext')
                    : t('useCurrentSearchResultsContext')
                }
                placement="top"
              >
                <Switch
                  id="chat-context-switch"
                  onChange={(newstate) => {
                    // Create a new object for setting value
                    setValue({
                      useCurrentDocumentContext: Boolean(
                        newstate.target.checked
                      ),
                    });
                  }}
                />
              </Tooltip>
            )}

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
          </form>
        </div>
      </div>
      <AnimatePresence>
        {devMode && (
          <motion.div
            initial={{ width: '0px', translateX: '100%' }}
            animate={{ width: '400px', translateX: 0 }}
            exit={{ width: '0px', translateX: '100%' }}
            className="flex-shrink-0 flex flex-col h-full"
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
                            if (!isNaN(val) && val >= 256 && val <= 32768) {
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
                      max={32768}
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
  );
};

export { ChatPanel };
