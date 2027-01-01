import React from 'react';
import { SurfaceBorderTokens } from './surfaceTokens';

export interface HairlineDividerProps {
  className?: string;
}

/**
 * Print-safe 1px vertical hairline divider rendered via `border-l` (never a
 * background fill) so `print-color-adjust: economy` preserves it in PDF output.
 */
export const HairlineDivider: React.FC<HairlineDividerProps> = ({
  className = SurfaceBorderTokens.inlineHairline,
}) => (
  <span
    aria-hidden="true"
    data-hairline="true"
    data-testid="meta-hairline"
    className={`inline-block h-3 shrink-0 border-l ${className}`}
  />
);

export interface HairlineRowProps {
  items: React.ReactNode[];
  wrap?: boolean;
  dividerClassName?: string;
  gapClassName?: string;
  className?: string;
  'data-testid'?: string;
}

/**
 * Editorial metadata row separating items with crisp 1px `border-l` vertical
 * hairlines. In `wrap` mode, an `-11px` inner offset clipped horizontally by
 * `overflow-x-clip` prevents leading orphan hairlines on wrapped lines while
 * keeping content flush at x=0 on every row.
 */
export const HairlineRow: React.FC<HairlineRowProps> = ({
  items,
  wrap = false,
  dividerClassName = SurfaceBorderTokens.inlineHairline,
  gapClassName = 'gap-2',
  className = '',
  'data-testid': testId,
}) => {
  const validItems = items.filter(
    (item) => item !== null && item !== undefined && item !== false && item !== ''
  );

  if (validItems.length === 0) return null;

  if (wrap) {
    return (
      <div
        data-testid={testId}
        className={`overflow-x-clip ${className}`.trim()}
      >
        <div className="flex flex-wrap items-center -ml-[11px] gap-y-1.5">
          {validItems.map((item, idx) => (
            <span key={idx} className="inline-flex items-center mr-2.5 min-w-0">
              <span
                aria-hidden="true"
                data-hairline="true"
                data-testid="meta-hairline"
                className={`inline-block h-3 border-l ${dividerClassName} mr-2.5 shrink-0`}
              />
              <span className="min-w-0">{item}</span>
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={testId}
      className={`inline-flex items-center flex-nowrap min-w-0 ${gapClassName} ${className}`.trim()}
    >
      {validItems.map((item, idx) => (
        <React.Fragment key={idx}>
          {idx > 0 && <HairlineDivider className={dividerClassName} />}
          {item}
        </React.Fragment>
      ))}
    </div>
  );
};
