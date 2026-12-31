export const INPUT_LIMITS = {
  PROJECT_TITLE: 80,
  SCENE_NAME: 40,
  ZINE_TITLE: 120,
  ZINE_INTRO: 600,
  ZINE_CAPTION: 140,
  ENTITY_NOTE: 280,
  IMAGE_URL: 1000,
  ROOT_ARTIST_QUERY: 160,
  SEARCH_QUERY: 100,
  FILTER_TERM: 80,
  FILTER_LIST: 200,
  MARKER_NAME: 32,
  MARKER_KEYWORDS: 200,
  DEEP_WEB_CHAT: 500,
  EMAIL: 256,
  ADMIN_GRANT_REASON: 200,
  ACCESS_CODE: 128,
} as const;

/**
 * Clamps a string to a maximum character length.
 */
export function clampText(raw: string, maxLength: number): string {
  if (!raw || maxLength <= 0) return '';
  return raw.slice(0, maxLength);
}
