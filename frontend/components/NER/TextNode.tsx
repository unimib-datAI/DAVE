import { TextNode as TextNodeType } from '@/lib/ner/core/types';
import { memo } from 'react';

type TextNodeProps = TextNodeType;

export type SelectionNode = {
  text: string;
  start: number;
  end: number;
};

const TextNode = memo(
  function TextNode({ text, start }: TextNodeProps) {
    if (!text) return null;

    return (
      <span data-text-start={start} data-ner-text>
        {text}
      </span>
    );
  },
  (prevProps, nextProps) =>
    prevProps.text === nextProps.text &&
    prevProps.start === nextProps.start &&
    prevProps.end === nextProps.end
);

export default TextNode;
