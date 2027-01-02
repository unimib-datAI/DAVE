import React, {
  useRef,
  useEffect,
  useImperativeHandle,
  TextareaHTMLAttributes,
  forwardRef,
} from 'react';

interface AutoResizeTextAreaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  maxHeight?: number;
}

const AutoResizeTextArea: React.FC<AutoResizeTextAreaProps> = forwardRef<
  HTMLTextAreaElement,
  AutoResizeTextAreaProps
>(({ maxHeight, style, onChange, value, ...props }, ref) => {
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(ref, () => textAreaRef.current as HTMLTextAreaElement);

  const update = () => {
    const textArea = textAreaRef.current;
    if (!textArea) return;
    textArea.style.height = 'auto';
    const nextHeight = maxHeight
      ? Math.min(textArea.scrollHeight, maxHeight)
      : textArea.scrollHeight;
    textArea.style.height = `${nextHeight}px`;
    textArea.style.overflowY =
      maxHeight && textArea.scrollHeight > maxHeight ? 'auto' : 'hidden';
  };

  useEffect(() => {
    update();
  }, [value, maxHeight]);

  useEffect(() => {
    window.addEventListener('resize', update);

    return () => {
      window.removeEventListener('resize', update);
    };
  }, [maxHeight]);

  return (
    <textarea
      {...props}
      value={value}
      ref={textAreaRef}
      onChange={(event) => {
        update();
        onChange?.(event);
      }}
      style={{ resize: 'none', ...style }}
    />
  );
});

AutoResizeTextArea.displayName = 'AutoResizeTextArea';

export default AutoResizeTextArea;
