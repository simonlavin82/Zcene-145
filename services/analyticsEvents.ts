import { View } from '../types';
import { TOKEN_PRICING } from '../shared/tokenEconomy';

export type CurationAnalyticsMode = 'single_root' | 'complex' | 'multi_scene';
export type TokenModalDismissReason = 'cancel' | 'close' | 'backdrop';

type AnalyticsParamValue = string | number | boolean;

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
  }
}

const sendGaEvent = (
  eventName: string,
  params?: Record<string, AnalyticsParamValue>
): void => {
  try {
    if (typeof window === 'undefined' || typeof window.gtag !== 'function') {
      return;
    }
    window.gtag('event', eventName, params || {});
  } catch {
    // Silent fail-safe: analytics must never disrupt user flows or throw in ad-blocked/SSR/test environments.
  }
};

export const resolveCurationAnalyticsMode = (input: {
  sceneCount?: number;
  tokenCost?: number;
  type?: string;
  seedCount?: number;
  hasActiveFilters?: boolean;
}): CurationAnalyticsMode => {
  const sceneCount = Number.isFinite(input.sceneCount) ? Number(input.sceneCount) : 1;
  if (sceneCount >= 2) {
    return 'multi_scene';
  }
  const seedCount = Number.isFinite(input.seedCount) ? Number(input.seedCount) : 1;
  const tokenCost = Number.isFinite(input.tokenCost) ? Number(input.tokenCost) : 0;
  if (
    input.type === 'live_synthesis' ||
    Boolean(input.hasActiveFilters) ||
    seedCount > 1 ||
    tokenCost >= TOKEN_PRICING.COMPLEX_QUERY
  ) {
    return 'complex';
  }
  return 'single_root';
};

export const normalizeAnalyticsRoute = (
  view: View,
  isProjectActive: boolean,
  isViewingShare: boolean
): { page_path: string; page_title: string } => {
  switch (view) {
    case View.Home:
      return { page_path: '/', page_title: 'Zcene - Home' };
    case View.Dashboard:
      return { page_path: '/dashboard', page_title: 'Zcene - Dashboard' };
    case View.Graph:
      if (isViewingShare) {
        return { page_path: '/z/:id', page_title: 'Zcene - Shared Zcene' };
      }
      if (isProjectActive) {
        return { page_path: '/p/:id', page_title: 'Zcene - Workspace' };
      }
      return { page_path: '/app', page_title: 'Zcene - Workspace' };
    case View.Analytics:
      return { page_path: '/analytics', page_title: 'Zcene - Discovery Ledger' };
    case View.StyleGuide:
      return { page_path: '/design', page_title: 'Zcene - Design System' };
    case View.Engine:
      return { page_path: '/engine', page_title: 'Zcene - Engine' };
    case View.Trash:
      return { page_path: '/trash', page_title: 'Zcene - Trash' };
    case View.Help:
      return { page_path: '/help', page_title: 'Zcene - Help' };
    case View.Terms:
      return { page_path: '/terms', page_title: 'Zcene - Terms' };
    default:
      return { page_path: '/', page_title: 'Zcene' };
  }
};

const clampSceneCount = (sceneCount: number): number => {
  if (!Number.isFinite(sceneCount)) return 1;
  return Math.max(1, Math.floor(sceneCount));
};

const clampTokenCost = (tokenCost: number): number => {
  if (!Number.isFinite(tokenCost)) return 0;
  return Math.max(0, Math.floor(tokenCost));
};

export const trackPageView = (params: { page_path: string; page_title: string }): void => {
  sendGaEvent('page_view', {
    page_path: params.page_path,
    page_title: params.page_title,
  });
};

export const trackCurationDraftStarted = (): void => {
  sendGaEvent('curation_draft_started');
};

export const trackSceneAdded = (sceneCount: number): void => {
  sendGaEvent('scene_added', {
    scene_count: clampSceneCount(sceneCount),
  });
};

export const trackTokenModalOpened = (params: {
  mode: CurationAnalyticsMode;
  sceneCount: number;
  tokenCost: number;
}): void => {
  sendGaEvent('token_modal_opened', {
    mode: params.mode,
    scene_count: clampSceneCount(params.sceneCount),
    token_cost: clampTokenCost(params.tokenCost),
  });
};

export const trackTokenModalDismissed = (params: {
  mode: CurationAnalyticsMode;
  sceneCount: number;
  tokenCost: number;
  reason: TokenModalDismissReason;
}): void => {
  sendGaEvent('token_modal_dismissed', {
    mode: params.mode,
    scene_count: clampSceneCount(params.sceneCount),
    token_cost: clampTokenCost(params.tokenCost),
    reason: params.reason,
  });
};

export const trackCurationConfirmed = (params: {
  mode: CurationAnalyticsMode;
  sceneCount: number;
  tokenCost: number;
}): void => {
  sendGaEvent('curation_confirmed', {
    mode: params.mode,
    scene_count: clampSceneCount(params.sceneCount),
    token_cost: clampTokenCost(params.tokenCost),
  });
};

export const trackShareLinkCreated = (sceneCount: number): void => {
  sendGaEvent('share_link_created', {
    scene_count: clampSceneCount(sceneCount),
  });
};

export const trackZinePdfExported = (sceneCount: number): void => {
  sendGaEvent('zine_pdf_exported', {
    scene_count: clampSceneCount(sceneCount),
  });
};
