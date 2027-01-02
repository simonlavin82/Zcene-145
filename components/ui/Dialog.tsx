import React from 'react';
import { createPortal } from 'react-dom';
import { Callout, LINK_UTILITY_CLASS } from './Primitives';
import { TypographyTokens } from './typographyTokens';
import { SurfaceBorderTokens } from './surfaceTokens';

export const ModalBackdrop: React.FC<{ children: React.ReactNode; onClick?: () => void; className?: string }> = ({ children, onClick, className = '' }) => {
  const hasCustomZ = /\bz-(?:\[[^\]]+\]|\d+)/.test(className);
  const backdrop = (
    <div 
      data-modal-backdrop="true"
      className={`fixed inset-0 bg-black/60 ${hasCustomZ ? '' : 'z-[100] '}flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-auto print:hidden ${className}`.trim()}
      onClick={onClick}
    >
      {children}
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(backdrop, document.body);
  }
  return backdrop;
};

export const MODAL_MAX_WIDTH_CLASS = 'max-w-lg';
export const MODAL_RAIL_X_CLASS = 'px-4 sm:px-5';

export const MODAL_TITLE_CLASS = TypographyTokens.modalTitle;

export const MODAL_RECEIPT_CARD_CLASS = 'bg-zinc-950/80 border border-zinc-800 rounded-xl p-3.5 sm:p-4 space-y-2.5';
export const MODAL_RECEIPT_DIVIDER_CLASS = SurfaceBorderTokens.menuDivider;

export const ModalContainer = React.forwardRef<
  HTMLDivElement,
  {
    children: React.ReactNode;
    inline?: boolean;
    className?: string;
    [key: string]: any;
  }
>(({ children, inline = false, className = '', ...rest }, ref) => {
  const hasCustomMaxW = /\b(?:sm:|md:|lg:)?max-w-/.test(className);
  const widthClass = hasCustomMaxW ? '' : MODAL_MAX_WIDTH_CLASS;

  if (inline) {
    return (
      <div
        ref={ref}
        className={`bg-background-dark border border-zinc-600 rounded-2xl w-full ${widthClass} shadow-2xl flex flex-col overflow-hidden ${className}`.trim()}
        {...rest}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={`bg-background-dark border-t border-x-0 sm:border border-zinc-600 rounded-t-2xl sm:rounded-2xl w-full ${widthClass} max-h-[85vh] sm:max-h-[90vh] shadow-2xl flex flex-col overflow-hidden animate-slide-up-sheet sm:animate-fade-in-down ${className}`.trim()}
      style={{ animationDuration: '200ms' }}
      onClick={e => e.stopPropagation()}
      {...rest}
    >
      {children}
    </div>
  );
});
ModalContainer.displayName = 'ModalContainer';

export const ModalCloseButton: React.FC<{
  onClick?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
  title?: string;
  className?: string;
}> = ({ onClick, disabled = false, ariaLabel = 'Close dialog', title, className = '' }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    aria-label={ariaLabel}
    title={title}
    className={`w-8 h-8 flex flex-shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors leading-none disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${className}`.trim()}
  >
    <span className="material-symbols-outlined !text-[18px]">close</span>
  </button>
);

export const ModalHeader: React.FC<{ children: React.ReactNode; className?: string; [key: string]: any }> = ({ children, className = '', ...rest }) => (
  <header className={`${MODAL_RAIL_X_CLASS} py-3 bg-zinc-900 border-b border-zinc-700 flex justify-between items-center rounded-t-2xl sm:rounded-t-2xl print-keep-semantic ${className}`} {...rest}>
    {children}
  </header>
);

export const ModalBody: React.FC<{ children: React.ReactNode; className?: string; [key: string]: any }> = ({ children, className = '', ...rest }) => (
  <div className={`p-4 sm:p-5 text-sm text-zinc-400 overflow-y-auto ${className}`} {...rest}>
    {children}
  </div>
);

export const ModalReceiptCard: React.FC<{ children: React.ReactNode; className?: string; [key: string]: any }> = ({
  children,
  className = '',
  ...rest
}) => (
  <div className={`${MODAL_RECEIPT_CARD_CLASS} ${className}`.trim()} {...rest}>
    {children}
  </div>
);

export const ModalReceiptDivider: React.FC<{ className?: string; [key: string]: any }> = ({ className = '', ...rest }) => (
  <div className={`${MODAL_RECEIPT_DIVIDER_CLASS} ${className}`.trim()} {...rest} />
);

export const ModalReceiptRow: React.FC<{
  label: React.ReactNode;
  value: React.ReactNode;
  labelClassName?: string;
  valueClassName?: string;
  divided?: boolean;
  className?: string;
  [key: string]: any;
}> = ({
  label,
  value,
  labelClassName = 'text-zinc-400',
  valueClassName = 'text-zinc-200',
  divided = false,
  className = '',
  ...rest
}) => (
  <div
    className={`${divided ? `pt-2.5 ${MODAL_RECEIPT_DIVIDER_CLASS} ` : ''}flex items-center justify-between gap-2 font-mono text-xs ${className}`.trim()}
    {...rest}
  >
    <span className={labelClassName}>{label}</span>
    <span className={valueClassName}>{value}</span>
  </div>
);

export const ModalErrorBanner: React.FC<{
  children: React.ReactNode;
  className?: string;
  'data-testid'?: string;
  role?: string;
  [key: string]: any;
}> = ({ children, className = '', ...rest }) => (
  <div className={`shrink-0 ${MODAL_RAIL_X_CLASS} py-2.5 ${SurfaceBorderTokens.menuDivider} bg-background-dark`}>
    <Callout
      tone="error"
      density="compact"
      className={className}
      {...rest}
    >
      {children}
    </Callout>
  </div>
);

export interface ModalFooterLinkProps {
  children: React.ReactNode;
  href?: string;
  target?: string;
  rel?: string;
  onClick?: React.MouseEventHandler<HTMLElement>;
  disabled?: boolean;
  className?: string;
  'data-testid'?: string;
  [key: string]: any;
}

const MODAL_FOOTER_LINK_BASE_CLASS =
  `relative inline-flex items-center h-9 text-sm font-medium ${LINK_UTILITY_CLASS} touch-manipulation whitespace-nowrap shrink-0 leading-none before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none focus-visible:ring-1 focus-visible:ring-primary/70 focus-visible:rounded-sm disabled:opacity-40 disabled:cursor-not-allowed disabled:no-underline disabled:hover:text-zinc-400`;

export const ModalFooterLink: React.FC<ModalFooterLinkProps> = ({
  children,
  href,
  target,
  rel,
  onClick,
  disabled,
  className = '',
  ...rest
}) => {
  if (href) {
    return (
      <a
        href={href}
        target={target}
        rel={rel}
        onClick={onClick as React.MouseEventHandler<HTMLAnchorElement> | undefined}
        className={`${MODAL_FOOTER_LINK_BASE_CLASS} ${className}`.trim()}
        {...rest}
      >
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick as React.MouseEventHandler<HTMLButtonElement> | undefined}
      className={`${MODAL_FOOTER_LINK_BASE_CLASS} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
};

export const ModalFooter: React.FC<{
  children: React.ReactNode;
  leftAction?: React.ReactNode;
  className?: string;
  [key: string]: any;
}> = ({ children, leftAction, className = '', ...rest }) => {
  if (leftAction) {
    return (
      <footer
        className={`${MODAL_RAIL_X_CLASS} pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-3 bg-zinc-900 border-t border-zinc-700 flex items-center justify-between gap-2 w-full sm:rounded-b-2xl print-keep-semantic ${className}`}
        {...rest}
      >
        {leftAction}
        <div className="flex items-center justify-end gap-2 shrink-0">
          {children}
        </div>
      </footer>
    );
  }
  return (
    <footer
      className={`${MODAL_RAIL_X_CLASS} pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-3 bg-zinc-900 border-t border-zinc-700 flex justify-end gap-2 sm:rounded-b-2xl print-keep-semantic ${className}`}
      {...rest}
    >
      {children}
    </footer>
  );
};
