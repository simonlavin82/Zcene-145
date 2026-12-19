import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface InfoTooltipProps {
    content: React.ReactNode;
    ariaLabel?: string;
    align?: 'center' | 'right' | 'left';
    placement?: 'top' | 'bottom' | 'auto';
    portal?: boolean;
    className?: string;
    iconClassName?: string;
    panelClassName?: string;
    testId?: string;
}

const VIEWPORT_EDGE_PADDING_PX = 16;

export const InfoTooltip = ({
    content,
    ariaLabel,
    align = 'center',
    placement = 'top',
    portal = false,
    className = '',
    iconClassName = 'text-xs leading-none',
    panelClassName = '',
    testId,
}: InfoTooltipProps) => {
    const tooltipId = useId();
    const triggerRef = useRef<HTMLButtonElement>(null);
    const tooltipRef = useRef<HTMLDivElement>(null);
    const [shiftX, setShiftX] = useState(0);
    const [isHoverOpen, setIsHoverOpen] = useState(false);
    const [isFocusOpen, setIsFocusOpen] = useState(false);
    const [isClickPinned, setIsClickPinned] = useState(false);
    const [portalCoords, setPortalCoords] = useState<{ top: number; left: number } | null>(null);

    const isPortalVisible = portal && (isHoverOpen || isFocusOpen || isClickPinned);
    const resolvedAriaLabel =
        ariaLabel || (typeof content === 'string' ? content : 'More information');

    const clampToViewport = useCallback(() => {
        if (portal || typeof window === 'undefined' || !tooltipRef.current) return;
        const el = tooltipRef.current;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0) return;

        const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
        if (!viewportWidth) return;

        // Read the committed shift directly from the DOM node so back-to-back
        // mouseEnter -> focus -> click events on touch taps never double-shift.
        const appliedShift = Number(el.dataset.appliedShift || 0);
        const naturalLeft = rect.left - appliedShift;
        const naturalRight = rect.right - appliedShift;

        let nextShift = 0;
        if (naturalLeft < VIEWPORT_EDGE_PADDING_PX) {
            nextShift = VIEWPORT_EDGE_PADDING_PX - naturalLeft;
        } else if (naturalRight > viewportWidth - VIEWPORT_EDGE_PADDING_PX) {
            nextShift = (viewportWidth - VIEWPORT_EDGE_PADDING_PX) - naturalRight;
        }

        if (naturalLeft + nextShift < VIEWPORT_EDGE_PADDING_PX) {
            nextShift = VIEWPORT_EDGE_PADDING_PX - naturalLeft;
        }

        const roundedShift = Math.round(nextShift);
        setShiftX((prev) => (prev === roundedShift ? prev : roundedShift));
    }, [portal]);

    const computePortalCoords = useCallback(() => {
        if (!portal || typeof window === 'undefined' || !triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const viewportW = document.documentElement.clientWidth || window.innerWidth || 1024;
        const viewportH = window.innerHeight || 768;

        const measuredWidth = tooltipRef.current?.offsetWidth || 256;
        const measuredHeight = tooltipRef.current?.offsetHeight || 136;

        let left: number;
        if (align === 'left') {
            left = rect.left;
        } else if (align === 'right') {
            left = rect.right - measuredWidth;
        } else {
            left = rect.left + rect.width / 2 - measuredWidth / 2;
        }

        const maxLeft = Math.max(VIEWPORT_EDGE_PADDING_PX, viewportW - measuredWidth - VIEWPORT_EDGE_PADDING_PX);
        left = Math.round(Math.max(VIEWPORT_EDGE_PADDING_PX, Math.min(left, maxLeft)));

        const bottomCandidate = rect.bottom + 8;
        const topCandidate = rect.top - measuredHeight - 8;
        const fitsBottom = bottomCandidate + measuredHeight <= viewportH - VIEWPORT_EDGE_PADDING_PX;
        const fitsTop = topCandidate >= VIEWPORT_EDGE_PADDING_PX;

        let top: number;
        if (placement === 'bottom') {
            top = fitsBottom || !fitsTop ? bottomCandidate : topCandidate;
        } else if (placement === 'top') {
            top = fitsTop || !fitsBottom ? topCandidate : bottomCandidate;
        } else {
            top = fitsBottom ? bottomCandidate : (fitsTop ? topCandidate : bottomCandidate);
        }

        const maxTop = Math.max(VIEWPORT_EDGE_PADDING_PX, viewportH - measuredHeight - VIEWPORT_EDGE_PADDING_PX);
        top = Math.round(Math.max(VIEWPORT_EDGE_PADDING_PX, Math.min(top, maxTop)));

        setPortalCoords((prev) => (prev && prev.top === top && prev.left === left ? prev : { top, left }));
    }, [portal, align, placement]);

    useLayoutEffect(() => {
        if (!isPortalVisible) return;
        computePortalCoords();
    }, [isPortalVisible, computePortalCoords]);

    useEffect(() => {
        if (!isPortalVisible) return;

        const handlePointerDown = (e: PointerEvent) => {
            const target = e.target as globalThis.Node | null;
            if (triggerRef.current?.contains(target) || tooltipRef.current?.contains(target)) {
                return;
            }
            setIsClickPinned(false);
            setIsHoverOpen(false);
            setIsFocusOpen(false);
        };

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setIsClickPinned(false);
                setIsHoverOpen(false);
                setIsFocusOpen(false);
                triggerRef.current?.blur();
            }
        };

        const handleScrollOrResize = () => {
            setIsClickPinned(false);
            setIsHoverOpen(false);
            setIsFocusOpen(false);
        };

        document.addEventListener('pointerdown', handlePointerDown, true);
        document.addEventListener('keydown', handleKeyDown, true);
        window.addEventListener('scroll', handleScrollOrResize, true);
        window.addEventListener('resize', handleScrollOrResize);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown, true);
            document.removeEventListener('keydown', handleKeyDown, true);
            window.removeEventListener('scroll', handleScrollOrResize, true);
            window.removeEventListener('resize', handleScrollOrResize);
        };
    }, [isPortalVisible]);

    if (portal) {
        return (
            <span
                className={`inline-flex items-center select-none print:hidden ${className}`.trim()}
                onMouseEnter={() => setIsHoverOpen(true)}
                onMouseLeave={() => setIsHoverOpen(false)}
            >
                <button
                    ref={triggerRef}
                    type="button"
                    data-testid={testId ? `${testId}-trigger` : undefined}
                    aria-label={resolvedAriaLabel}
                    aria-describedby={isPortalVisible ? tooltipId : undefined}
                    aria-expanded={isPortalVisible}
                    onFocus={() => setIsFocusOpen(true)}
                    onBlur={() => setIsFocusOpen(false)}
                    onClick={(e) => {
                        e.stopPropagation();
                        setIsClickPinned((prev) => !prev);
                    }}
                    className="inline-flex items-center justify-center text-zinc-500 hover:text-zinc-300 focus-visible:text-zinc-200 focus:outline-none focus-visible:ring-1 focus-visible:ring-primary/60 rounded cursor-help leading-none transition-colors"
                >
                    <span className={`material-symbols-outlined ${iconClassName}`}>
                        info
                    </span>
                </button>
                {isPortalVisible && typeof document !== 'undefined' && createPortal(
                    <div
                        id={tooltipId}
                        ref={tooltipRef}
                        role="tooltip"
                        data-testid={testId ? `${testId}-panel` : undefined}
                        data-align={align}
                        data-placement={placement}
                        style={{
                            position: 'fixed',
                            top: `${portalCoords?.top ?? -9999}px`,
                            left: `${portalCoords?.left ?? -9999}px`,
                            zIndex: 70,
                            visibility: portalCoords ? 'visible' : 'hidden',
                        }}
                        className={`w-64 max-w-[calc(100vw-2rem)] bg-zinc-950/95 backdrop-blur-md border border-zinc-700/80 text-zinc-300 text-[11px] p-2.5 rounded-xl shadow-2xl shadow-black/80 pointer-events-none leading-relaxed font-sans normal-case tracking-normal print:hidden ${panelClassName}`.trim()}
                    >
                        {content}
                    </div>,
                    document.body
                )}
            </span>
        );
    }

    const positionClass =
        align === 'right'
            ? 'right-0 text-left'
            : align === 'left'
                ? 'left-0 text-left'
                : 'left-1/2 text-center';

    const tooltipTransform =
        align === 'center'
            ? shiftX !== 0
                ? `translateX(calc(-50% + ${shiftX}px))`
                : 'translateX(-50%)'
            : shiftX !== 0
                ? `translateX(${shiftX}px)`
                : undefined;

    return (
        <div
            className={`group relative inline-flex items-center ml-1.5 select-none print:hidden ${className}`.trim()}
            onMouseEnter={clampToViewport}
        >
            <button
                ref={triggerRef}
                type="button"
                data-testid={testId ? `${testId}-trigger` : undefined}
                aria-label={resolvedAriaLabel}
                onFocus={clampToViewport}
                onClick={clampToViewport}
                className="inline-flex items-center justify-center text-zinc-500 hover:text-zinc-300 focus:text-zinc-200 focus:outline-none cursor-help leading-none"
            >
                <span className={`material-symbols-outlined ${iconClassName}`}>
                    info
                </span>
            </button>
            <div
                ref={tooltipRef}
                role="tooltip"
                data-testid={testId ? `${testId}-panel` : undefined}
                data-align={align}
                data-applied-shift={shiftX}
                style={tooltipTransform ? { transform: tooltipTransform } : undefined}
                className={`absolute bottom-full ${positionClass} mb-2 w-48 max-w-[calc(100vw-2rem)] bg-zinc-950 border border-zinc-800 text-zinc-400 text-[11px] p-2 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-opacity duration-200 pointer-events-none z-50 leading-normal font-sans normal-case tracking-normal ${panelClassName}`.trim()}
            >
                {content}
            </div>
        </div>
    );
};
