import { useEffect, useState } from 'react';
import { Rate, message } from 'antd';
import { X } from 'lucide-react';
import { useMutation } from '@/utils/trpc';
import {
  useConversationRated,
  useChatDispatch,
} from '@/modules/chat/ChatProvider';
import { useText } from '@/components/TranslationProvider';

interface RateConversationProps {
  state: Object;
  onDismiss: () => void;
}

const RATING_ICONS = ['😠', '🙁', '😐', '🙂', '😀'];

export default function RateConversation({
  state,
  onDismiss,
}: RateConversationProps) {
  const t = useText('chat');
  const ratedConversation = useConversationRated();
  const dispatch = useChatDispatch();
  const rateConversationMutation = useMutation(['search.rateTheConversation']);
  const [isRatedMessageHidden, setIsRatedMessageHidden] = useState(false);

  useEffect(() => {
    if (!ratedConversation) {
      setIsRatedMessageHidden(false);
      return;
    }
    const timeout = window.setTimeout(
      () => setIsRatedMessageHidden(true),
      3000
    );
    return () => window.clearTimeout(timeout);
  }, [ratedConversation]);

  async function handleRateConversation(value: number) {
    try {
      await rateConversationMutation.mutateAsync({
        conversation: state,
        rating: value,
      });
      dispatch({
        type: 'setConversationRated',
        payload: { rated: true },
      });
      message.success(t('conversationRatedSuccessfully'));
    } catch (error) {
      message.error(t('errorRatingConversation'));
    }
  }

  if (ratedConversation) {
    if (isRatedMessageHidden) return null;
    return (
      <div
        data-testid="rate-conversation"
        className="rounded-xl bg-secondary px-4 py-3 text-sm text-foreground"
      >
        {t('thankYouRating')}
      </div>
    );
  }

  return (
    <div
      data-testid="rate-conversation"
      className="relative flex flex-col gap-2 rounded-xl bg-secondary px-4 py-3"
    >
      <span className="pr-5 text-sm text-foreground">
        {t('rateConversation')}
      </span>
      <button
        type="button"
        aria-label={t('dismissRating')}
        title={t('dismissRating')}
        onClick={onDismiss}
        className="absolute right-2 top-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X size={14} aria-hidden="true" />
      </button>
      <Rate
        defaultValue={3}
        onChange={handleRateConversation}
        character={({ index = 0 }) => (
          <span className="text-xl leading-none" aria-hidden="true">
            {RATING_ICONS[index]}
          </span>
        )}
      />
    </div>
  );
}
