import React from 'react';

type MatchChipProps = {
  value: string;
  handleClear: () => void;
};

export const FilterChip = ({ value, handleClear }: MatchChipProps) => {
  const onClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    handleClear();
  };

  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">
      <span className="truncate max-w-[10rem]">{value}</span>
      <button
        type="button"
        aria-label={`Remove ${value}`}
        onClick={onClear}
        className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-primary-foreground/80 hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-3 w-3"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </span>
  );
};

export default FilterChip;
