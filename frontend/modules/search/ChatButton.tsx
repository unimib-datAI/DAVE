import { Button } from '@heroui/react';
import { useAtom } from 'jotai';
import { MessageCircle } from 'lucide-react';
import { chatOpenAtom, chatStore } from '@/atoms/chatDock';
import { useText } from '@/components/TranslationProvider';

/** The toolbar's "Chat" button: shows and hides the panel (ChatDock). */
const ChatButton = () => {
  const t = useText('common');
  const [isOpen, setIsOpen] = useAtom(chatOpenAtom, { store: chatStore });

  return (
    <Button
      id="open-chat-btn"
      size="sm"
      color="primary"
      aria-expanded={isOpen}
      startContent={<MessageCircle size={16} />}
      onPress={() => setIsOpen((open) => !open)}
    >
      {t('toolbar.chat')}
    </Button>
  );
};

export { ChatButton };
