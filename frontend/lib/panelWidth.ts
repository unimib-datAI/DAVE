export type PanelWidthLimits = {
  minWidth: number;
  minContentWidth: number;
  reservedWidth: number;
};

export const clampPanelWidth = (
  width: number,
  viewportWidth: number,
  { minWidth, minContentWidth, reservedWidth }: PanelWidthLimits
) => {
  const maxWidth = Math.max(
    minWidth,
    viewportWidth - reservedWidth - minContentWidth
  );
  return Math.min(Math.max(width, minWidth), maxWidth);
};
