// The chat panel docked on the right of every page. It is mounted once, in
// pages/_app.tsx, outside the page: changing page or closing the panel only
// hides it, so the conversation and an answer being generated carry on.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAtom } from 'jotai';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import { chatDraftAtom, emptyChatDraft } from '@/atoms/chatDraft';
import {
  chatOpenAtom,
  chatStore,
  chatWidthAtom,
  DEFAULT_CHAT_WIDTH,
} from '@/atoms/chatDock';
import { chatStateAtom } from '@/modules/chat/ChatProvider';
import { initialState } from '@/modules/chat/ChatProvider/state';
import { loadChat, saveChat } from '@/lib/chatPersistence';
import { cn } from '@/lib/utils';
import { LLMSearch } from './LLMSearch';

const MIN_WIDTH = 380;
// What stays visible of the page to the left of the panel.
const MIN_PAGE_WIDTH = 420;
const SAVE_EVERY_MS = 500;

const ChatDock = () => {
  const router = useRouter();
  const { data: session, status } = useSession();
  const owner =
    process.env.NEXT_PUBLIC_USE_AUTH === 'false'
      ? 'local'
      : status === 'authenticated'
      ? String(
          (session?.user as any)?.userId ?? session?.user?.email ?? 'user'
        )
      : null;

  const [open, setOpen] = useAtom(chatOpenAtom, { store: chatStore });
  const [width, setWidth] = useAtom(chatWidthAtom);
  const [draft, setDraft] = useAtom(chatDraftAtom);
  const [chat, setChat] = useAtom(chatStateAtom);

  // The user whose saved chat is in the atoms.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!owner || owner === loadedFor) return;
    const saved = loadChat<typeof draft>(owner);
    setChat(saved?.chat ?? initialState);
    setDraft(saved?.draft ?? emptyChatDraft);
    setWidth(saved?.width ?? DEFAULT_CHAT_WIDTH);
    // A click on "Chat" before the session arrived is kept.
    setOpen((now) => now || Boolean(saved?.open));
    setLoadedFor(owner);
  }, [owner, loadedFor, setChat, setDraft, setWidth, setOpen]);

  // Save at most every SAVE_EVERY_MS (answers stream token by token), and at
  // once when the page is left.
  const pending = useRef<Parameters<typeof saveChat>[0] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current) saveChat(pending.current);
    pending.current = null;
  }, []);
  useEffect(() => {
    if (!owner || owner !== loadedFor || !chat) return;
    pending.current = { owner, open, width, draft, chat };
    timer.current ??= setTimeout(flush, SAVE_EVERY_MS);
  }, [owner, loadedFor, open, width, draft, chat, flush]);
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const [windowWidth, setWindowWidth] = useState(1280);
  useEffect(() => {
    const update = () => setWindowWidth(window.innerWidth);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const clamp = (w: number) =>
    Math.round(
      Math.min(
        Math.max(w, MIN_WIDTH),
        Math.max(MIN_WIDTH, windowWidth - MIN_PAGE_WIDTH),
        windowWidth
      )
    );
  const shownWidth = clamp(width);

  const visible =
    open && owner !== null && owner === loadedFor && router.pathname !== '/sign-in';

  // The page (and anything fixed to its right edge) makes room for the panel.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--chat-width', visible ? `${shownWidth}px` : '0px');
    return () => {
      root.style.removeProperty('--chat-width');
    };
  }, [visible, shownWidth]);

  // Mounted from the first time it is needed, and kept from then on.
  const [mounted, setMounted] = useState(false);
  const needed = open || Boolean(chat?.messages.length);
  useEffect(() => {
    if (needed) setMounted(true);
  }, [needed]);

  const [resizing, setResizing] = useState(false);
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setResizing(true);
    const move = (ev: PointerEvent) =>
      setWidth(clamp(window.innerWidth - ev.clientX));
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      setResizing(false);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };
  const resizeByKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.shiftKey ? 80 : 20;
    setWidth(clamp(shownWidth + (e.key === 'ArrowLeft' ? step : -step)));
  };

  if (!mounted || loadedFor === null || (owner !== null && owner !== loadedFor)) {
    return null;
  }

  return (
    <aside
      id="chat-panel"
      className={cn(
        'fixed right-0 bottom-0 z-40 flex border-l border-slate-200 bg-white shadow-xl',
        resizing && 'select-none cursor-col-resize',
        !visible && 'hidden'
      )}
      style={{ top: 'var(--toolbar-height)', width: shownWidth }}
    >
      {/* Drag (or arrow keys) to resize; double-click resets the width */}
      <div
        id="chat-panel-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize chat panel"
        aria-valuenow={shownWidth}
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={resizeByKey}
        onDoubleClick={() => setWidth(DEFAULT_CHAT_WIDTH)}
        className={cn(
          'absolute left-0 top-0 z-50 h-full w-2 -translate-x-1/2 cursor-col-resize touch-none hover:bg-blue-300 focus-visible:bg-blue-400 focus-visible:outline-none',
          resizing && 'bg-blue-400'
        )}
      />
      <LLMSearch key={loadedFor} onClose={() => setOpen(false)} />
    </aside>
  );
};

export { ChatDock };
