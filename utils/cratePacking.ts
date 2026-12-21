export const CRATE_CARD_WIDTH_PX = 276;
export const CRATE_CARD_GAP_PX = 16;
export const CRATE_CHROME_WIDTH_PX = 26;
export const CRATE_ROW_GAP_X_PX = 32;
export const CRATE_MD_BREAKPOINT_PX = 768;
export const CRATE_XL_BREAKPOINT_PX = 1280;

const MIN_TWO_CRATE_ROW_WIDTH_PX =
  (CRATE_CARD_WIDTH_PX + CRATE_CHROME_WIDTH_PX) * 2 + CRATE_ROW_GAP_X_PX;

export function getCrateOuterWidthPx(
  projectCount: number,
  viewportWidth: number
): number {
  const maxCols = viewportWidth >= CRATE_XL_BREAKPOINT_PX ? 3 : 2;
  const cols = Math.max(1, Math.min(projectCount, maxCols));
  return (
    cols * CRATE_CARD_WIDTH_PX +
    (cols - 1) * CRATE_CARD_GAP_PX +
    CRATE_CHROME_WIDTH_PX
  );
}

export function getDefaultCrateColorForBucket(
  bucketKey: string,
  palette: readonly string[]
): string {
  if (palette.length === 0) return '#71717a';
  const normalized = (bucketKey || '').trim().toUpperCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return palette[(hash >>> 0) % palette.length];
}

export function packCratesForRecentGrid(params: {
  bucketKeys: string[];
  countsByBucket: Record<string, number>;
  containerWidth: number;
  viewportWidth: number;
}): string[] {
  const { bucketKeys, countsByBucket, containerWidth, viewportWidth } = params;

  if (
    bucketKeys.length <= 2 ||
    viewportWidth < CRATE_MD_BREAKPOINT_PX ||
    containerWidth < MIN_TWO_CRATE_ROW_WIDTH_PX
  ) {
    return [...bucketKeys];
  }

  const remaining = [...bucketKeys];
  const packed: string[] = [];

  while (remaining.length > 0) {
    const anchor = remaining.shift()!;
    packed.push(anchor);
    let usedWidth = getCrateOuterWidthPx(
      countsByBucket[anchor] ?? 1,
      viewportWidth
    );

    while (remaining.length > 0) {
      const nextIndex = remaining.findIndex((key) => {
        const candidateWidth = getCrateOuterWidthPx(
          countsByBucket[key] ?? 1,
          viewportWidth
        );
        return usedWidth + CRATE_ROW_GAP_X_PX + candidateWidth <= containerWidth;
      });

      if (nextIndex === -1) {
        break;
      }

      const [picked] = remaining.splice(nextIndex, 1);
      packed.push(picked);
      usedWidth +=
        CRATE_ROW_GAP_X_PX +
        getCrateOuterWidthPx(countsByBucket[picked] ?? 1, viewportWidth);
    }
  }

  return packed;
}
