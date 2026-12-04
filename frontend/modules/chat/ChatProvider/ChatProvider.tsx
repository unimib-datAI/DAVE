import { PropsWithChildren } from 'react';

// The chat state lives in a global atom (ChatContext.ts), restored and saved by
// modules/search/ChatDock.tsx. Nothing is reset when the chat mounts.
const ChatProvider = ({ children }: PropsWithChildren<{}>) => <>{children}</>;

export default ChatProvider;
