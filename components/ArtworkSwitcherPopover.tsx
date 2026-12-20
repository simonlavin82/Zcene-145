import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  fetchVerifiedArtistAlbumsForArtworkSwitcher,
  type VerifiedArtistAlbumCover,
} from '../services/itunesPreviewService';

export interface ArtworkSwitcherPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  isOpen: boolean;
  onClose: () => void;
  artistName: string;
  itunesArtistId?: number | null;
  countryIso?: string | null;
  founded?: string | null;
  discography?: Array<{
    albumName: string;
    releaseYear?: string;
    itunesCollectionId?: number;
    isEssential?: boolean;
  }>;
  currentCollectionId?: number | null;
  currentImageUrl?: string | null;
  canResetToDefault?: boolean;
  isSmallScreen?: boolean;
  onSelectCover: (selection: { imageUrl: string; heroItunesCollectionId: number }) => void;
  onResetToDefault: () => void;
}

const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 8;
const POPOVER_WIDTH = 320;
const POPOVER_Z_INDEX = 1100;

export const ArtworkSwitcherPopover: React.FC<ArtworkSwitcherPopoverProps> = ({
  anchorRef,
  isOpen,
  onClose,
  artistName,
  itunesArtistId,
  countryIso,
  founded,
  discography,
  currentCollectionId,
  currentImageUrl,
  canResetToDefault = false,
  isSmallScreen = false,
  onSelectCover,
  onResetToDefault,
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const [albums, setAlbums] = useState<VerifiedArtistAlbumCover[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  const computePosition = useCallback(() => {
    if (isSmallScreen) return;
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;

    const measuredRect = popoverRef.current?.getBoundingClientRect();
    const popoverW = measuredRect && measuredRect.width > 0 ? measuredRect.width : POPOVER_WIDTH;
    const popoverH = measuredRect && measuredRect.height > 0 ? measuredRect.height : 360;

    let left = rect.right - popoverW;
    if (left < VIEWPORT_MARGIN) {
      left = Math.max(VIEWPORT_MARGIN, rect.left);
    }
    if (left + popoverW > viewportW - VIEWPORT_MARGIN) {
      left = Math.max(VIEWPORT_MARGIN, viewportW - popoverW - VIEWPORT_MARGIN);
    }

    let top = rect.bottom + TRIGGER_GAP;
    if (
      top + popoverH > viewportH - VIEWPORT_MARGIN &&
      rect.top - popoverH - TRIGGER_GAP >= VIEWPORT_MARGIN
    ) {
      top = rect.top - popoverH - TRIGGER_GAP;
    } else if (top + popoverH > viewportH - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, viewportH - popoverH - VIEWPORT_MARGIN);
    }

    setCoords((prev) => {
      if (prev && Math.abs(prev.top - top) < 0.5 && Math.abs(prev.left - left) < 0.5) {
        return prev;
      }
      return { top, left };
    });
  }, [anchorRef, isSmallScreen]);

  useEffect(() => {
    if (!isOpen) return;
    const ac = new AbortController();
    setIsLoading(true);
    setHasLoaded(false);

    fetchVerifiedArtistAlbumsForArtworkSwitcher({
      itunesArtistId,
      countryIso,
      founded,
      discography,
      currentCollectionId,
      currentImageUrl,
      signal: ac.signal,
    })
      .then((results) => {
        if (!ac.signal.aborted) {
          setAlbums(results);
          setIsLoading(false);
          setHasLoaded(true);
        }
      })
      .catch(() => {
        if (!ac.signal.aborted) {
          setAlbums([]);
          setIsLoading(false);
          setHasLoaded(true);
        }
      });

    return () => {
      ac.abort();
    };
  }, [isOpen, itunesArtistId, countryIso, founded, discography, currentCollectionId, currentImageUrl]);

  const hasCoords = Boolean(coords);
  useLayoutEffect(() => {
    if (isSmallScreen) return;
    if (!isOpen) {
      if (hasCoords) setCoords(null);
      return;
    }
    computePosition();
  }, [isSmallScreen, isOpen, hasCoords, albums.length, computePosition]);

  useEffect(() => {
    if (!isOpen) return;
    computePosition();

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (
        target instanceof globalThis.Node &&
        (popoverRef.current?.contains(target) || anchorRef.current?.contains(target))
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target;
      if (
        popoverRef.current &&
        target instanceof globalThis.Node &&
        popoverRef.current.contains(target)
      ) {
        return;
      }
      if (!isSmallScreen) {
        onClose();
      }
    };

    const handleResize = () => {
      if (!isSmallScreen) onClose();
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen, isSmallScreen, anchorRef, onClose, computePosition]);

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const content = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Choose album cover"
      data-testid="artwork-switcher-popover"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={
        isSmallScreen
          ? { zIndex: POPOVER_Z_INDEX }
          : coords
            ? {
                position: 'fixed',
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                width: `${POPOVER_WIDTH}px`,
                zIndex: POPOVER_Z_INDEX,
              }
            : {
                position: 'fixed',
                top: '16px',
                left: '16px',
                width: `${POPOVER_WIDTH}px`,
                visibility: 'hidden',
                zIndex: POPOVER_Z_INDEX,
              }
      }
      className={
        isSmallScreen
          ? 'relative w-full max-w-md rounded-2xl border border-zinc-700/90 bg-zinc-900 shadow-2xl overflow-hidden print:hidden'
          : 'rounded-xl border border-zinc-700/90 bg-zinc-900/95 backdrop-blur-md shadow-2xl overflow-hidden print:hidden'
      }
    >
      <div className="px-3.5 py-2.5 border-b border-zinc-800 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-xs font-semibold text-white tracking-tight truncate">
            Choose Album Cover
          </h4>
          <p className="text-[11px] text-zinc-400 truncate mt-0.5">{artistName}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close album cover picker"
          className="w-7 h-7 -mr-1 -mt-0.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined !text-[16px]">close</span>
        </button>
      </div>

      <div className="px-3.5 pt-2 pb-1">
        <p className="text-[11px] text-zinc-400 leading-snug">
          Updates cover art and 30s audio preview for this Zcene.
        </p>
      </div>

      <div className="px-3.5 py-2.5 max-h-[300px] overflow-y-auto custom-scrollbar">
        {isLoading ? (
          <div className="grid grid-cols-3 gap-2" data-testid="artwork-switcher-loading">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="aspect-square w-full rounded-lg bg-zinc-800 animate-pulse" />
                <div className="h-2.5 w-4/5 rounded bg-zinc-800 animate-pulse" />
              </div>
            ))}
          </div>
        ) : albums.length > 0 ? (
          <div className="grid grid-cols-3 gap-2.5" data-testid="artwork-switcher-grid">
            {albums.map((album) => {
              const isActive =
                (Number(currentCollectionId) > 0 && album.collectionId === Number(currentCollectionId)) ||
                (Boolean(currentImageUrl) && album.artworkUrl600 === currentImageUrl);
              return (
                <button
                  key={album.collectionId}
                  type="button"
                  data-testid={`artwork-switcher-option-${album.collectionId}`}
                  onClick={() => {
                    onSelectCover({
                      imageUrl: album.artworkUrl600,
                      heroItunesCollectionId: album.collectionId,
                    });
                    onClose();
                  }}
                  title={`${album.collectionName}${album.releaseYear ? ` (${album.releaseYear})` : ''}`}
                  className="group/cover text-left focus:outline-none cursor-pointer touch-manipulation"
                >
                  <div
                    className={`relative aspect-square w-full rounded-lg overflow-hidden bg-zinc-950 border transition-all ${
                      isActive
                        ? 'border-primary ring-2 ring-primary/60'
                        : 'border-zinc-800 group-hover/cover:border-zinc-500'
                    }`}
                  >
                    <img
                      src={album.artworkUrl300}
                      alt={album.cleanTitle}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover block"
                    />
                    {isActive && (
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-zinc-950/85 text-[9px] font-mono uppercase tracking-wider text-primary border border-primary/40 leading-none">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] font-medium text-zinc-200 leading-tight line-clamp-2 break-words">
                    {album.cleanTitle}
                  </p>
                  {album.releaseYear && (
                    <p className="text-[9px] font-mono text-zinc-500 leading-tight mt-0.5">
                      {album.releaseYear}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        ) : hasLoaded ? (
          <p className="text-xs text-zinc-400 py-6 text-center leading-relaxed" data-testid="artwork-switcher-empty">
            No alternate verified covers found in Apple Music.
          </p>
        ) : null}
      </div>

      {canResetToDefault && (
        <div className="px-3.5 py-2 border-t border-zinc-800 flex items-center justify-end bg-zinc-950/40">
          <button
            type="button"
            data-testid="artwork-switcher-reset-btn"
            onClick={() => {
              onResetToDefault();
              onClose();
            }}
            className="h-7 px-2.5 rounded-lg text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 border border-zinc-700/70 transition-colors cursor-pointer"
          >
            Reset to default
          </button>
        </div>
      )}
    </div>
  );

  if (isSmallScreen) {
    return createPortal(
      <div
        className="fixed inset-0 flex items-end sm:items-center justify-center p-3 bg-black/65 backdrop-blur-xs print:hidden"
        style={{ zIndex: POPOVER_Z_INDEX }}
        onClick={onClose}
      >
        {content}
      </div>,
      document.body
    );
  }

  return createPortal(content, document.body);
};
