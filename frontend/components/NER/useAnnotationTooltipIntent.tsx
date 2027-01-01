import {
  FocusEvent,
  PointerEvent,
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

type AnnotationTooltipGroupValue = {
  activate: (id: number, close: () => void) => void;
  deactivate: (id: number) => void;
};

const defaultGroup: AnnotationTooltipGroupValue = {
  activate: () => {},
  deactivate: () => {},
};

const AnnotationTooltipGroupContext =
  createContext<AnnotationTooltipGroupValue>(defaultGroup);

export const AnnotationTooltipGroupProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const activeRef = useRef<{ id: number; close: () => void } | null>(null);

  const value = useMemo<AnnotationTooltipGroupValue>(
    () => ({
      activate: (id, close) => {
        const active = activeRef.current;
        if (active && active.id !== id) {
          active.close();
        }
        activeRef.current = { id, close };
      },
      deactivate: (id) => {
        if (activeRef.current?.id === id) {
          activeRef.current = null;
        }
      },
    }),
    []
  );

  return (
    <AnnotationTooltipGroupContext.Provider value={value}>
      {children}
    </AnnotationTooltipGroupContext.Provider>
  );
};

type AnnotationTooltipIntentOptions = {
  id: number;
  enabled: boolean;
  delay: number;
  closeDelay: number;
};

export const useAnnotationTooltipIntent = ({
  id,
  enabled,
  delay,
  closeDelay,
}: AnnotationTooltipIntentOptions) => {
  const group = useContext(AnnotationTooltipGroupContext);
  const [isOpen, setIsOpen] = useState(false);
  const isOpenRef = useRef(false);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerDownResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const isPointerOverTriggerRef = useRef(false);
  const isPointerOverContentRef = useRef(false);
  const isPointerDownRef = useRef(false);

  const clearOpenTimer = useCallback(() => {
    if (openTimerRef.current !== null) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const setOpenState = useCallback((nextIsOpen: boolean) => {
    isOpenRef.current = nextIsOpen;
    setIsOpen(nextIsOpen);
  }, []);

  const closeTooltip = useCallback(() => {
    clearOpenTimer();
    clearCloseTimer();
    group.deactivate(id);
    if (isOpenRef.current) {
      setOpenState(false);
    }
  }, [clearCloseTimer, clearOpenTimer, group, id, setOpenState]);

  const openTooltip = useCallback(() => {
    if (!enabled) return;
    clearOpenTimer();
    clearCloseTimer();
    if (!isOpenRef.current) {
      group.activate(id, closeTooltip);
      setOpenState(true);
    }
  }, [
    clearCloseTimer,
    clearOpenTimer,
    closeTooltip,
    enabled,
    group,
    id,
    setOpenState,
  ]);

  const scheduleClose = useCallback(() => {
    if (!isOpenRef.current) return;
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      if (isPointerOverTriggerRef.current || isPointerOverContentRef.current) {
        return;
      }
      closeTooltip();
    }, closeDelay);
  }, [clearCloseTimer, closeDelay, closeTooltip]);

  useEffect(() => {
    if (!enabled) {
      isPointerOverTriggerRef.current = false;
      isPointerOverContentRef.current = false;
      closeTooltip();
    }
  }, [closeTooltip, enabled]);

  useEffect(() => {
    return () => {
      clearOpenTimer();
      clearCloseTimer();
      if (pointerDownResetTimerRef.current !== null) {
        clearTimeout(pointerDownResetTimerRef.current);
      }
      group.deactivate(id);
    };
  }, [clearCloseTimer, clearOpenTimer, group, id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeTooltip();
      }
    };
    const handleScroll = () => closeTooltip();
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('scroll', handleScroll, true);
    };
  }, [closeTooltip, isOpen]);

  const triggerHandlers = useMemo(
    () => ({
      onPointerEnter: (event: PointerEvent<HTMLElement>) => {
        if (!enabled || event.pointerType === 'touch' || event.buttons !== 0) {
          return;
        }
        isPointerOverTriggerRef.current = true;
        clearCloseTimer();
        if (isOpenRef.current || openTimerRef.current !== null) return;
        openTimerRef.current = setTimeout(() => {
          openTimerRef.current = null;
          if (!isPointerOverTriggerRef.current) return;
          openTooltip();
        }, delay);
      },
      onPointerLeave: (event: PointerEvent<HTMLElement>) => {
        if (!enabled || event.pointerType === 'touch') return;
        isPointerOverTriggerRef.current = false;
        clearOpenTimer();
        if (isOpenRef.current && !isPointerOverContentRef.current) {
          scheduleClose();
        }
      },
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        isPointerDownRef.current = true;
        if (pointerDownResetTimerRef.current !== null) {
          clearTimeout(pointerDownResetTimerRef.current);
        }
        pointerDownResetTimerRef.current = setTimeout(() => {
          pointerDownResetTimerRef.current = null;
          isPointerDownRef.current = false;
        }, 0);
        if (!enabled || event.pointerType === 'touch') return;
        clearOpenTimer();
        closeTooltip();
      },
      onFocus: (event: FocusEvent<HTMLElement>) => {
        if (!enabled || isPointerDownRef.current) return;
        if (!event.currentTarget.matches(':focus-visible')) return;
        openTooltip();
      },
      onBlur: () => {
        if (isOpenRef.current) closeTooltip();
      },
    }),
    [
      clearCloseTimer,
      clearOpenTimer,
      closeTooltip,
      delay,
      enabled,
      openTooltip,
      scheduleClose,
    ]
  );

  const contentHandlers = useMemo(
    () => ({
      onPointerEnter: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === 'touch') return;
        event.stopPropagation();
        isPointerOverContentRef.current = true;
        clearCloseTimer();
      },
      onPointerLeave: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === 'touch') return;
        event.stopPropagation();
        isPointerOverContentRef.current = false;
        if (isOpenRef.current && !isPointerOverTriggerRef.current) {
          scheduleClose();
        }
      },
    }),
    [clearCloseTimer, scheduleClose]
  );

  return { isOpen, triggerHandlers, contentHandlers };
};
