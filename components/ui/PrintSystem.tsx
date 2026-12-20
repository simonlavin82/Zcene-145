import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from './Primitives';
import { stopGlobalAudio } from '../AudioPreviewPlayer';

/**
 * Formats an OS-safe default PDF filename via `document.title` for `window.print()`.
 * Strips illegal filename characters, collapses whitespace, and ensures a single `Zcene - ` prefix.
 */
export function formatPrintDocumentTitle(rawTitle?: string | null, fallback = 'Document'): string {
  const safeFallback = (fallback || 'Document')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Document';

  const cleaned = (rawTitle || '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return `Zcene - ${safeFallback}`;
  }
  if (/^zcene\s*-\s*/i.test(cleaned)) {
    const remainder = cleaned.replace(/^zcene\s*-\s*/i, '').trim();
    return remainder ? `Zcene - ${remainder}` : `Zcene - ${safeFallback}`;
  }
  return `Zcene - ${cleaned}`;
}

export interface UsePrintDocumentOptions {
  /** Desired document title suffix (e.g. `Engine V49.0`, `Design System`). */
  title: string;
  /** Fallback suffix when `title` is empty. */
  fallbackTitle?: string;
  /** Class toggled on `<html>` while printing or previewing print. */
  htmlClassName?: string;
  /**
   * Optional hook invoked right before entering print state.
   * Return `true` if the hook mutated React state that should flush synchronously before `window.print()`.
   */
  onBeforePrint?: () => boolean | void;
  /** Optional hook invoked after print preview closes and state is restored. */
  onAfterPrint?: () => void;
  /**
   * Set to `true` when the page conditionally renders unpaginated rows or switches table layout
   * based on `isPrinting`. Uses `flushSync` so the full print DOM is committed before `window.print()`.
   */
  flushStateBeforePrint?: boolean;
}

export interface UsePrintDocumentResult {
  isPrinting: boolean;
  resolvedPrintTitle: string;
  handlePrint: () => void;
}

/**
 * Shared print lifecycle hook for Zcene documentation, legal, and statement pages.
 *
 * Guardrail: NEVER clears `isPrinting` on a short fallback timer while Chrome Print Preview
 * may still be open. Print state is restored strictly on `afterprint`, on `matchMedia('print')`
 * transition to `matches === false`, or on component unmount.
 */
export function usePrintDocument({
  title,
  fallbackTitle = 'Document',
  htmlClassName = 'zcene-printing-doc',
  onBeforePrint,
  onAfterPrint,
  flushStateBeforePrint = false,
}: UsePrintDocumentOptions): UsePrintDocumentResult {
  const [isPrinting, setIsPrinting] = useState(false);

  const resolvedPrintTitle = useMemo(
    () => formatPrintDocumentTitle(title, fallbackTitle),
    [title, fallbackTitle]
  );

  const resolvedTitleRef = useRef(resolvedPrintTitle);
  resolvedTitleRef.current = resolvedPrintTitle;

  const htmlClassRef = useRef(htmlClassName);
  htmlClassRef.current = htmlClassName;

  const onBeforePrintRef = useRef(onBeforePrint);
  onBeforePrintRef.current = onBeforePrint;

  const onAfterPrintRef = useRef(onAfterPrint);
  onAfterPrintRef.current = onAfterPrint;

  const printStateRef = useRef<{ active: boolean; prevTitle: string | null }>({
    active: false,
    prevTitle: null,
  });

  const beginPrintState = useCallback(
    (syncCommit: boolean) => {
      if (typeof document === 'undefined') return;
      if (!printStateRef.current.active) {
        printStateRef.current.active = true;
        printStateRef.current.prevTitle = document.title;
      }
      document.title = resolvedTitleRef.current;
      if (htmlClassRef.current) {
        document.documentElement.classList.add(htmlClassRef.current);
      }

      if (syncCommit) {
        try {
          flushSync(() => {
            setIsPrinting(true);
          });
        } catch {
          setIsPrinting(true);
        }
      } else {
        setIsPrinting(true);
      }
    },
    []
  );

  const endPrintState = useCallback(() => {
    if (!printStateRef.current.active) return;
    const { prevTitle } = printStateRef.current;
    printStateRef.current.active = false;
    printStateRef.current.prevTitle = null;

    if (typeof document !== 'undefined') {
      if (prevTitle !== null) {
        document.title = prevTitle;
      }
      if (htmlClassRef.current) {
        document.documentElement.classList.remove(htmlClassRef.current);
      }
    }
    setIsPrinting(false);
    onAfterPrintRef.current?.();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleNativeBeforePrint = () => {
      stopGlobalAudio();
      onBeforePrintRef.current?.();
      beginPrintState(true);
    };

    const handleNativeAfterPrint = () => {
      endPrintState();
    };

    window.addEventListener('beforeprint', handleNativeBeforePrint);
    window.addEventListener('afterprint', handleNativeAfterPrint);

    let mediaQueryList: MediaQueryList | null = null;
    const handlePrintMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        onBeforePrintRef.current?.();
        beginPrintState(true);
      } else {
        endPrintState();
      }
    };

    if (typeof window.matchMedia === 'function') {
      mediaQueryList = window.matchMedia('print');
      if (mediaQueryList && typeof mediaQueryList.addEventListener === 'function') {
        mediaQueryList.addEventListener('change', handlePrintMediaChange);
      } else if (mediaQueryList && typeof mediaQueryList.addListener === 'function') {
        mediaQueryList.addListener(handlePrintMediaChange);
      }
    }

    return () => {
      window.removeEventListener('beforeprint', handleNativeBeforePrint);
      window.removeEventListener('afterprint', handleNativeAfterPrint);
      if (mediaQueryList) {
        if (typeof mediaQueryList.removeEventListener === 'function') {
          mediaQueryList.removeEventListener('change', handlePrintMediaChange);
        } else if (typeof mediaQueryList.removeListener === 'function') {
          mediaQueryList.removeListener(handlePrintMediaChange);
        }
      }
      endPrintState();
    };
  }, [beginPrintState, endPrintState]);

  const handlePrint = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    stopGlobalAudio();
    const needsFlush = onBeforePrintRef.current?.() === true;
    const shouldFlushSync = needsFlush || flushStateBeforePrint;
    beginPrintState(shouldFlushSync);

    if (typeof window.print === 'function') {
      window.print();
    }
  }, [beginPrintState, flushStateBeforePrint]);

  return {
    isPrinting,
    resolvedPrintTitle,
    handlePrint,
  };
}

export interface SaveAsPdfButtonProps {
  onClick?: () => void;
  disabled?: boolean;
  /** When true (default), renders a compact 36x36 PDF icon button below `sm` (640px). */
  compactOnMobile?: boolean;
  label?: string;
  title?: string;
  ariaLabel?: string;
  testId?: string;
  className?: string;
}

/**
 * Shared secondary toolbar action matching Zine's exact Save as PDF visual treatment.
 * Always hidden in print output (`print:hidden`) and never placed inside the global `<Header />`.
 */
export const SaveAsPdfButton: React.FC<SaveAsPdfButtonProps> = ({
  onClick,
  disabled = false,
  compactOnMobile = true,
  label = 'Save as PDF',
  title = 'Save as PDF',
  ariaLabel = 'Save as PDF',
  testId = 'save-as-pdf-btn',
  className = '',
}) => {
  const responsiveClasses = compactOnMobile
    ? "w-9 sm:w-auto !px-0 sm:!pl-3 sm:!pr-4 sm:gap-1.5 justify-center relative before:absolute before:inset-[-4px] before:content-[''] sm:before:content-none"
    : '';

  return (
    <Button
      variant="secondary"
      size="toolbar"
      iconPosition={compactOnMobile ? 'none' : 'left'}
      type="button"
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      className={`print:hidden shrink-0 whitespace-nowrap ${responsiveClasses}${className ? ` ${className}` : ''}`}
    >
      <span className={`material-symbols-outlined !text-[18px] ${compactOnMobile ? 'sm:-ml-0.5' : '-ml-0.5'}`}>
        picture_as_pdf
      </span>
      <span className={compactOnMobile ? 'hidden sm:inline' : undefined}>{label}</span>
    </Button>
  );
};

export interface PrintMastheadProps {
  documentTitle: string;
  subtitle?: string;
  testId?: string;
  className?: string;
}

/**
 * Print-only running top masthead using Zcene's `·` separator (zero em-dashes).
 */
export const PrintMasthead: React.FC<PrintMastheadProps> = ({
  documentTitle,
  subtitle,
  testId = 'zcene-print-masthead',
  className = '',
}) => (
  <div
    data-testid={testId}
    className={`hidden print:flex items-center justify-between gap-4 border-b-2 border-zinc-900 pb-2.5 mb-6 text-zinc-900${className ? ` ${className}` : ''}`}
  >
    <span className="font-display font-bold uppercase tracking-[0.22em] text-xs">
      ZCENE · {documentTitle}
    </span>
    <span className="font-mono text-[10px] uppercase tracking-widest text-zinc-600 text-right">
      {subtitle ? `${subtitle} · zcene.online` : 'zcene.online'}
    </span>
  </div>
);
