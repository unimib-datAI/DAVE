import { atom, createStore } from 'jotai';

export const DEFAULT_CHAT_WIDTH = 520;

/**
 * Store of `chatOpenAtom`. Some pages (the document view) put their toolbar in
 * a jotai Provider of their own, while the panel lives outside the page: both
 * must name this store, or the toolbar button flips a copy the panel never sees.
 */
export const chatStore = createStore();

/** Whether the chat panel on the right is shown, and how wide it is. */
export const chatOpenAtom = atom(false);
export const chatWidthAtom = atom(DEFAULT_CHAT_WIDTH);
