import { useMemo } from 'react';
import { resolveProjectBookendCoverUrls } from '../shared/multiSceneUtils';

/**
 * Hook to resolve cover artwork URLs for Dashboard/Trash Cards using the strict
 * Bookend Artwork Rule (Architecture V29 / V50.8):
 * 1. Single-scene (<= 1 core scene): Root 1 (if single-root) or Root 1 + Root 2 (if multi-root).
 * 2. Multi-scene (>= 2 core scenes, ignoring Bridge Scenes and empty 0-root drafts):
 *    First core scene's Root 1 + Last core scene's Root 1.
 * 3. Strictly no substitute root/scene fallback and no global /artists cache queries.
 * 4. Deduplicates only when both resolved bookend URLs are literally identical.
 */
export const useSeedImages = (
  seedArtists: string,
  projectDetailsCache?: string,
  fallbackGraphData?: any,
  seedImageUrl?: string,
  seedImageUrls?: (string | null)[],
  scenes?: any,
  seedArtistIds?: string[]
): string[] => {
  return useMemo(() => {
    return resolveProjectBookendCoverUrls({
      scenes,
      seedArtists,
      seedArtistIds,
      seedImageUrls,
      seedImageUrl,
      detailsCache: projectDetailsCache,
      graphData: fallbackGraphData,
    });
  }, [seedArtists, projectDetailsCache, fallbackGraphData, seedImageUrl, seedImageUrls, scenes, seedArtistIds]);
};
