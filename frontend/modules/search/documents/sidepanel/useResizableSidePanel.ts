import {
  KeyboardEvent,
  PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { clampPanelWidth } from '@/lib/panelWidth';

type UseResizableSidePanelOptions = {
  isOpen: boolean;
  defaultWidth: number;
  minWidth: number;
  minContentWidth: number;
  reservedWidth: number;
  keyboardStep: number;
};

export const useResizableSidePanel = ({
  isOpen,
  defaultWidth,
  minWidth,
  minContentWidth,
  reservedWidth,
  keyboardStep,
}: UseResizableSidePanelOptions) => {
  const [width, setWidth] = useState(defaultWidth);
  const [isResizing, setIsResizing] = useState(false);
  const widthRef = useRef(width);
  const contentRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const ribbonRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ pointerX: number; width: number } | null>(null);

  const clamp = useCallback(
    (value: number) =>
      clampPanelWidth(value, window.innerWidth, {
        minWidth,
        minContentWidth,
        reservedWidth,
      }),
    [minWidth, minContentWidth, reservedWidth]
  );

  useEffect(() => {
    widthRef.current = width;
  }, [width]);

  useEffect(() => {
    if (!isOpen) return;
    const handleWindowResize = () => {
      const clamped = clamp(widthRef.current);
      if (clamped !== widthRef.current) {
        widthRef.current = clamped;
        setWidth(clamped);
      }
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, [isOpen, clamp]);

  const applyWidth = useCallback(
    (nextWidth: number) => {
      widthRef.current = nextWidth;
      if (panelRef.current) panelRef.current.style.width = `${nextWidth}px`;
      if (ribbonRef.current) {
        ribbonRef.current.style.transform = `translateX(${-nextWidth}px)`;
      }
      if (contentRef.current) {
        contentRef.current.style.marginRight = `${nextWidth + reservedWidth}px`;
      }
    },
    [reservedWidth]
  );

  const handleDragStart = (event: PointerEvent<HTMLDivElement>) => {
    if (!isOpen) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { pointerX: event.clientX, width: widthRef.current };
    setIsResizing(true);
  };

  const handleDragMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    const delta = dragStart.current.pointerX - event.clientX;
    applyWidth(clamp(dragStart.current.width + delta));
  };

  const handleDragEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    const finalWidth = widthRef.current;
    dragStart.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setWidth(finalWidth);
    setIsResizing(false);
  };

  const handleSeparatorKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isOpen) return;
    const delta =
      event.key === 'ArrowLeft'
        ? keyboardStep
        : event.key === 'ArrowRight'
        ? -keyboardStep
        : 0;
    if (!delta) return;
    event.preventDefault();
    setIsResizing(true);
    const nextWidth = clamp(widthRef.current + delta);
    applyWidth(nextWidth);
    setWidth(nextWidth);
  };

  const stopKeyboardResizing = () => setIsResizing(false);

  return {
    width,
    isResizing,
    contentRef,
    panelRef,
    ribbonRef,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    handleSeparatorKeyDown,
    stopKeyboardResizing,
  };
};
