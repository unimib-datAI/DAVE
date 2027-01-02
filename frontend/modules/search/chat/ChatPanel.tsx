import { Fragment, useState } from 'react';
import { useForm } from '@/hooks';
import { useChat } from '@/hooks/use-chat';
import { useMutation } from '@/utils/trpc';
import { useAtom } from 'jotai';
import { ScrollArea } from '@/components/ScrollArea';
import RateConversation from '@/components/RateConversation/RateConversation';
import { filteredDocumentIdsAtom } from '@/utils/atoms';
import { activeCollectionAtom } from '@/atoms/collection';
import { llmSettingsAtom } from '@/atoms/llmSettings';
import { isServerSideMode } from '@/lib/chatMode';
import { Message, ThinkingMessage } from './Message';
import { AgentStepProgress } from './AgentStepProgress';
import ChatComposer from './ChatComposer';
import { createDefaultForm, resolveFilterIds, type Form } from './chatOptions';

const ChatPanel = () => {
  const {
    state,
    isStreaming,
    isLoading,
    appendMessage,
    restartChat,
    agentSteps,
  } = useChat({
    endpoint: '/generate',
    initialMessages: [],
  });
  const [filteredDocumentIds] = useAtom(filteredDocumentIdsAtom);
  const [activeCollection] = useAtom(activeCollectionAtom);
  const [llmSettings] = useAtom(llmSettingsAtom);
  const isDocumentPage =
    typeof window !== 'undefined' && window.location.href.includes('documents');
  const mostSimilarDocumentsMutation = useMutation([
    'search.mostSimilarDocuments',
  ]);
  const form = useForm<Form>(createDefaultForm(llmSettings, isDocumentPage));
  const [isRatingDismissed, setIsRatingDismissed] = useState(false);

  const handleReset = () => {
    setIsRatingDismissed(false);
    restartChat();
  };

  const handleFormSubmit = async (formValues: Form) => {
    if (formValues.message === '') {
      return;
    }
    const filterIds = resolveFilterIds(
      formValues.contextMode,
      window.location.href,
      filteredDocumentIds
    );

    // When multi-agent mode is enabled the pipeline handles its own retrieval
    // internally (dense / fulltext / hybrid / summary). We skip the pre-fetch
    // here and instead pass filterIds so the pipeline can scope results.
    let context;
    if (isServerSideMode(formValues.mode)) {
      context = undefined; // agent and deep research fetch their own context
    } else {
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
      // Always pass filterIds – use-chat will forward them to the API
      filterIds: filterIds.length > 0 ? filterIds : undefined,
    });
    form.setValue({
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

  const isAgentPipelineVisible =
    lastMessage?.mode === 'agent' && agentSteps.length > 0;
  const agentPipeline = isAgentPipelineVisible ? (
    <AgentStepProgress
      steps={agentSteps}
      isStreaming={isLoading || isStreaming}
    />
  ) : null;

  return (
    <div className="flex flex-row flex-grow min-h-0 overflow-hidden">
      <div className="flex-grow flex flex-col">
        <ScrollArea scrollToBottom className="flex-grow px-6 pt-6">
          <div className="flex flex-col gap-4 max-w-6xl">
            {state.messages.map((message, index) => {
              const isLastMessage = index === state.messages.length - 1;
              const showPromptBeforeResponse =
                isLastMessage &&
                message.role === 'assistant' &&
                isAgentPipelineVisible;
              if (
                message.role !== 'system' &&
                (message.content !== '' || message.role === 'user')
              ) {
                return (
                  <Fragment key={index}>
                    {showPromptBeforeResponse && agentPipeline}
                    <Message
                      {...message}
                      context={message.context ? message.context : []}
                      isDoneStreaming={message.isDoneStreaming ?? true}
                    />
                  </Fragment>
                );
              } else if (showPromptBeforeResponse) {
                return <Fragment key={index}>{agentPipeline}</Fragment>;
              } else {
                return null;
              }
              // Include all non-system messages, even if content is empty for user messages
            })}
            {/* Agent pipeline progress – visible during AND after multi-agent streaming.
                During: shows real-time running/done indicators.
                After: persists above the response until the next query starts. */}
            {isAgentPipelineVisible &&
              lastMessage?.role !== 'assistant' &&
              agentPipeline}
            {isThinking && <ThinkingMessage />}
          </div>
        </ScrollArea>
        <div className="relative shrink-0">
          {!isRatingDismissed &&
            !isLoading &&
            !isStreaming &&
            state.messages.length > 1 && (
              <div className="pointer-events-none absolute bottom-full right-6 z-10 pb-2">
                <div className="pointer-events-auto">
                  <RateConversation
                    state={state}
                    onDismiss={() => setIsRatingDismissed(true)}
                  />
                </div>
              </div>
            )}
          <ChatComposer
            form={form}
            onSubmit={form.onSubmit(handleFormSubmit)}
            chatState={chatState}
            isStreaming={isStreaming}
            isDocumentPage={isDocumentPage}
            onReset={handleReset}
          />
        </div>
      </div>
    </div>
  );
};

export { ChatPanel };
