import styled from "@emotion/styled";
import { HTMLAttributes } from "react";

export type OptionProps = HTMLAttributes<HTMLButtonElement> & {
  value: string;
  label: string;
  selected?: boolean;
}

const Option = styled.button<OptionProps>(({ selected }) => ({
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  gap: '10px',
  outline: 'none',
  border: 'none',
  background: 'transparent',
  color: 'var(--foreground)',
  textAlign: 'start',
  padding: '10px 18px',
  cursor: 'pointer',
  '&:hover': {
    background: 'var(--secondary)'
  },
  '&:active': {
    background: 'var(--accent)'
  },
  ...(selected && {
    opacity: 0.5,
    pointerEvents: 'none'
  })
}));

export default Option;