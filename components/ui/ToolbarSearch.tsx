import React, { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { INPUT_LIMITS } from '../../shared/inputLimits';

export interface ToolbarSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** True below md (768px / isSmallScreen): collapses to icon button with in-place absolute inset-0 takeover. */
  isMobile: boolean;
  /** Controlled mobile takeover open state so parent toolbars can mask/inert siblings and reset on empty-state Clear. */
  isMobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
  /** Unified 36px (h-9 / w-9) height across all toolbars; both 'toolbar' and 'control' resolve to h-9 for backward compatibility. */
  size?: 'toolbar' | 'control';
  /**
   * Desktop inline width strategy (ignored on mobile, where takeover is always full-width):
   * - 'optimum' (default): 256px cap (`w-full flex-1 min-w-0 max-w-64`) matching Connections' crisp proportion
   * - 'wide': 320px right-aligned table/ledger filter (`w-full sm:w-80 sm:shrink-0`) for email/identity lookups (e.g. Admin Control Room Author P&L)
   * - 'full': unconstrained width (`w-full flex-1 min-w-0`) for standalone modal/table rows
   * - 'custom': omits default width/flex classes so caller controls sizing via `className` without Tailwind v4 cascade conflicts
   */
  width?: 'optimum' | 'wide' | 'full' | 'custom';
  /** Optional extra classes applied to the desktop inline container. */
  className?: string;
  /** Classes applied to the mobile absolute inset-0 takeover overlay (e.g. z-20 px-4 bg-zinc-950/95 backdrop-blur-md). */
  overlayClassName?: string;
  /** Optional accessible label for the search input and collapsed mobile trigger. */
  ariaLabel?: string;
  /** Optional callback fired whenever the user explicitly clears the search query. */
  onClear?: () => void;
  /** Maximum character cap for the search input (defaults to INPUT_LIMITS.SEARCH_QUERY). */
  maxLength?: number;
  triggerTestId?: string;
  inputTestId?: string;
  overlayTestId?: string;
}

export const ToolbarSearch: React.FC<ToolbarSearchProps> = ({
  value,
  onChange,
  placeholder,
  isMobile,
  isMobileOpen,
  onMobileOpenChange,
  size = 'toolbar',
  width = 'optimum',
  className = '',
  overlayClassName = 'z-20',
  ariaLabel,
  onClear,
  maxLength = INPUT_LIMITS.SEARCH_QUERY,
  triggerTestId,
  inputTestId,
  overlayTestId,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isOpen = isMobileOpen !== undefined ? isMobileOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (isMobileOpen === undefined) {
      setInternalOpen(next);
    }
    onMobileOpenChange?.(next);
  };

  const heightClass = size ? 'h-9' : 'h-9';
  const triggerSizeClass = size ? 'w-9 h-9' : 'w-9 h-9';
  const widthClass =
    width === 'optimum'
      ? 'w-full flex-1 min-w-0 max-w-64'
      : width === 'wide'
      ? 'w-full sm:w-80 sm:shrink-0'
      : width === 'full'
      ? 'w-full flex-1 min-w-0'
      : '';
  const desktopWrapperClassName = ['relative', widthClass, className].filter(Boolean).join(' ');
  const hasActiveQuery = value.trim().length > 0;
  const resolvedAriaLabel = ariaLabel || placeholder;

  const baseInputClassName = `w-full ${heightClass} appearance-none rounded-xl border border-zinc-700 bg-zinc-950 text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none transition-all py-1.5 pl-10 text-sm`;
  const desktopInputClassName = `${baseInputClassName} ${value ? 'pr-10' : 'pr-3'}`;
  const mobileInputClassName = `${baseInputClassName} pr-10`;

  if (!isMobile) {
    return (
      <div className={desktopWrapperClassName}>
        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 !text-[18px] z-10 pointer-events-none">
          search
        </span>
        <input
          ref={inputRef}
          autoComplete="off"
          data-1p-ignore="true"
          data-lpignore="true"
          type="search"
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={resolvedAriaLabel}
          data-testid={inputTestId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              if (value) {
                onChange('');
                onClear?.();
              }
              inputRef.current?.blur();
            }
          }}
          className={desktopInputClassName}
        />
        {value && (
          <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center z-10">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange('');
                onClear?.();
                inputRef.current?.focus();
              }}
              className="w-7 h-7 flex flex-shrink-0 items-center justify-center rounded-[8px] text-zinc-400 hover:text-white hover:bg-zinc-800/60 transition-colors leading-none cursor-pointer"
              aria-label="Clear search"
            >
              <span className="material-symbols-outlined !text-[18px]">close</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        data-testid={triggerTestId}
        onClick={(e) => {
          e.stopPropagation();
          flushSync(() => {
            setOpen(true);
          });
          inputRef.current?.focus();
        }}
        className={`relative flex flex-shrink-0 items-center justify-center rounded-xl border transition-all active:scale-95 cursor-pointer ${triggerSizeClass} before:absolute before:inset-[-4px] before:content-[''] ${
          hasActiveQuery
            ? 'border-primary/70 text-primary bg-primary/10 hover:bg-primary/15'
            : 'border-zinc-700 text-zinc-400 bg-zinc-900 hover:text-white hover:border-zinc-600 hover:bg-zinc-800'
        }`}
        title={placeholder}
        aria-label={resolvedAriaLabel}
        aria-expanded={false}
      >
        <span className="material-symbols-outlined !text-[18px]">search</span>
        {hasActiveQuery && (
          <span
            data-testid="toolbar-search-active-dot"
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-primary ring-2 ring-zinc-950"
          />
        )}
      </button>
    );
  }

  return (
    <>
      <span
        aria-hidden="true"
        className={`${triggerSizeClass} flex-shrink-0 invisible pointer-events-none`}
      />
      <div
        data-testid={overlayTestId}
        className={`absolute inset-0 flex items-center ${overlayClassName}`}
      >
        <div className="relative w-full flex items-center">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 !text-[18px] z-10 pointer-events-none">
            search
          </span>
          <input
            ref={inputRef}
            autoComplete="off"
            data-1p-ignore="true"
            data-lpignore="true"
            type="search"
            maxLength={maxLength}
            placeholder={placeholder}
            aria-label={resolvedAriaLabel}
            data-testid={inputTestId}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => {
              if (!value.trim()) {
                setOpen(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (value) {
                  onChange('');
                  onClear?.();
                }
                setOpen(false);
                inputRef.current?.blur();
              }
            }}
            className={mobileInputClassName}
          />
          <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center z-10">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (value) {
                  onChange('');
                  onClear?.();
                  inputRef.current?.focus();
                } else {
                  setOpen(false);
                  inputRef.current?.blur();
                }
              }}
              className="w-7 h-7 flex flex-shrink-0 items-center justify-center rounded-[8px] text-zinc-400 hover:text-white hover:bg-zinc-800/60 transition-colors leading-none cursor-pointer"
              aria-label={value ? 'Clear search' : 'Close search'}
            >
              <span className="material-symbols-outlined !text-[18px]">close</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default ToolbarSearch;
