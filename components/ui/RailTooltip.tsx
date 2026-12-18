import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface RailTooltipProps {
  content: React.ReactNode;
  placement?: 'right' | 'left' | 'top' | 'bottom';
  disabled?: boolean;
  testId?: string;
  className?: string;
  children: React.ReactNode;
}

const VIEWPORT_EDGE_PADDING_PX = 16;
const TOOLTIP_OFFSET_PX = 10;

export const RailTooltip: React.FC<RailTooltipProps> = ({
  content,
  placement = 'right',
  disabled = false,
  testId,
  className = '',
  children,
}) => {
  const tooltipId = useId();
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const isVisible = !disabled && Boolean(content) && isOpen;

  const computeCoords = useCallback(() => {
    if (typeof window === 'undefined' || !wrapperRef.current || !tooltipRef.current) return;
    const rect = wrapperRef.current.getBoundingClientRect();
    const viewportW = document.documentElement.clientWidth || window.innerWidth || 1024;
    const viewportH = window.innerHeight || 768;

    const measuredWidth = tooltipRef.current.offsetWidth || 120;
    const measuredHeight = tooltipRef.current.offsetHeight || 28;

    let left = 0;
    let top = 0;

    if (placement === 'right') {
      left = rect.right + TOOLTIP_OFFSET_PX;
      top = rect.top + rect.height / 2 - measuredHeight / 2;
      if (left + measuredWidth > viewportW - VIEWPORT_EDGE_PADDING_PX) {
        left = rect.left - measuredWidth - TOOLTIP_OFFSET_PX;
      }
    } else if (placement === 'left') {
      left = rect.left - measuredWidth - TOOLTIP_OFFSET_PX;
      top = rect.top + rect.height / 2 - measuredHeight / 2;
      if (left < VIEWPORT_EDGE_PADDING_PX) {
        left = rect.right + TOOLTIP_OFFSET_PX;
      }
    } else if (placement === 'top') {
      left = rect.left + rect.width / 2 - measuredWidth / 2;
      top = rect.top - measuredHeight - TOOLTIP_OFFSET_PX;
      if (top < VIEWPORT_EDGE_PADDING_PX) {
        top = rect.bottom + TOOLTIP_OFFSET_PX;
      }
    } else {
      left = rect.left + rect.width / 2 - measuredWidth / 2;
      top = rect.bottom + TOOLTIP_OFFSET_PX;
      if (top + measuredHeight > viewportH - VIEWPORT_EDGE_PADDING_PX) {
        top = rect.top - measuredHeight - TOOLTIP_OFFSET_PX;
      }
    }

    const maxLeft = Math.max(VIEWPORT_EDGE_PADDING_PX, viewportW - measuredWidth - VIEWPORT_EDGE_PADDING_PX);
    const maxTop = Math.max(VIEWPORT_EDGE_PADDING_PX, viewportH - measuredHeight - VIEWPORT_EDGE_PADDING_PX);
    left = Math.round(Math.max(VIEWPORT_EDGE_PADDING_PX, Math.min(left, maxLeft)));
    top = Math.round(Math.max(VIEWPORT_EDGE_PADDING_PX, Math.min(top, maxTop)));

    setCoords((prev) => (prev && prev.top === top && prev.left === left ? prev : { top, left }));
  }, [placement]);

  useLayoutEffect(() => {
    if (!isVisible) return;
    computeCoords();
  }, [isVisible, content, computeCoords]);

  useEffect(() => {
    if (!isVisible) return;

    const close = () => {
      setIsOpen(false);
      setCoords(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
      }
    };

    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [isVisible]);

  useEffect(() => {
    if (disabled && isOpen) {
      setIsOpen(false);
      setCoords(null);
    }
  }, [disabled, isOpen]);

  return (
    <span
      ref={wrapperRef}
      className={`inline-flex items-center justify-center ${className}`.trim()}
      onMouseEnter={() => {
        if (!disabled && content) setIsOpen(true);
      }}
      onMouseLeave={() => {
        setIsOpen(false);
        setCoords(null);
      }}
      onFocus={() => {
        if (!disabled && content) setIsOpen(true);
      }}
      onBlur={() => {
        setIsOpen(false);
        setCoords(null);
      }}
      aria-describedby={isVisible ? tooltipId : undefined}
    >
      {children}
      {isVisible &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id={tooltipId}
            ref={tooltipRef}
            role="tooltip"
            data-testid={testId}
            data-placement={placement}
            style={{
              position: 'fixed',
              top: `${coords?.top ?? -9999}px`,
              left: `${coords?.left ?? -9999}px`,
              zIndex: 70,
              visibility: coords ? 'visible' : 'hidden',
            }}
            className="bg-zinc-950/95 backdrop-blur-md border border-zinc-700/80 text-zinc-200 text-[11px] px-2.5 py-1.5 rounded-lg shadow-2xl shadow-black/80 pointer-events-none whitespace-nowrap max-w-[240px] truncate font-sans normal-case tracking-normal print:hidden"
          >
            {content}
          </div>,
          document.body
        )}
    </span>
  );
};
