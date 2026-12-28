import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { resolveProjectBookendCoverUrls } from '../shared/multiSceneUtils';
import { resolveOgBookendImageUrls } from '../shared/serverSecurity.js';
import { DashboardProjectCard } from '../components/DashboardProjectCard';
import { Project, ProjectScene } from '../types';

const makeScene = (overrides: Partial<ProjectScene> & { sceneId: string; sceneIndex: number }): ProjectScene => ({
  id: overrides.sceneId,
  title: overrides.seedArtists || overrides.sceneId,
  seedArtists: '',
  seedIds: [],
  discoveryFilters: {},
  graphData: { nodes: [], links: [] },
  synthesisRationale: '',
  artistSnippets: {},
  centerOffset: { x: 1000 + overrides.sceneIndex * 1050, y: 1000 },
  status: 'completed',
  updatedAt: 1,
  ...overrides,
});

const URLS = {
  radiohead: 'https://is1-ssl.mzstatic.com/image/thumb/radiohead/600x600bb.jpg',
  verve: 'https://is1-ssl.mzstatic.com/image/thumb/verve/600x600bb.jpg',
  bridge: 'https://is1-ssl.mzstatic.com/image/thumb/bridge/600x600bb.jpg',
  limpBizkit: 'https://is1-ssl.mzstatic.com/image/thumb/limp-bizkit/600x600bb.jpg',
  korn: 'https://is1-ssl.mzstatic.com/image/thumb/korn/600x600bb.jpg',
  midCore: 'https://is1-ssl.mzstatic.com/image/thumb/deftones/600x600bb.jpg',
  midCore2: 'https://is1-ssl.mzstatic.com/image/thumb/tool/600x600bb.jpg',
  nirvanaUk: 'https://is1-ssl.mzstatic.com/image/thumb/nirvana-uk/600x600bb.jpg',
  nirvanaUs: 'https://is1-ssl.mzstatic.com/image/thumb/nirvana-us/600x600bb.jpg',
  thirdRoot: 'https://is1-ssl.mzstatic.com/image/thumb/oasis/600x600bb.jpg',
};

const makeThreeSceneBridgedProject = (overrides: Partial<Project> = {}): Project => ({
  id: 'o2091meM9RYEDUp381FB',
  name: 'Radiohead, The Verve + Limp Bizkit, Korn',
  seedArtists: 'Radiohead::The Verve::Limp Bizkit::Korn',
  seedArtistIds: ['radiohead-gb', 'the-verve-gb', 'limp-bizkit-us', 'korn-us'],
  seedImageUrls: [URLS.radiohead, URLS.verve, URLS.limpBizkit, URLS.korn],
  seedImageUrl: URLS.radiohead,
  activeNodes: ['radiohead-gb', 'the-verve-gb', 'limp-bizkit-us', 'korn-us'],
  status: 'completed',
  scenes: [
    makeScene({
      sceneId: 'scene-1',
      sceneIndex: 0,
      seedArtists: 'Radiohead::The Verve',
      curatedSeedArtists: 'Radiohead::The Verve',
      seedIds: ['radiohead-gb', 'the-verve-gb'],
      graphData: {
        nodes: [
          { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', label: 'Radiohead', group: 0 },
          { id: 'the-verve-gb', canonicalId: 'the-verve-gb', type: 'artist', label: 'The Verve', group: 0 },
        ],
        links: [],
      },
    }),
    makeScene({
      sceneId: 'scene-2',
      sceneIndex: 1,
      isAutoBridge: true,
      seedArtists: 'Radiohead::The Verve::Limp Bizkit::Korn',
      curatedSeedArtists: 'Radiohead::The Verve::Limp Bizkit::Korn',
      seedIds: ['radiohead-gb', 'the-verve-gb', 'limp-bizkit-us', 'korn-us'],
      bridgeOutcome: 'populated',
      graphData: {
        nodes: [
          { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', label: 'Radiohead', group: 0 },
          { id: 'limp-bizkit-us', canonicalId: 'limp-bizkit-us', type: 'artist', label: 'Limp Bizkit', group: 0 },
        ],
        links: [],
      },
    }),
    makeScene({
      sceneId: 'scene-3',
      sceneIndex: 2,
      seedArtists: 'Limp Bizkit::Korn',
      curatedSeedArtists: 'Limp Bizkit::Korn',
      seedIds: ['limp-bizkit-us', 'korn-us'],
      graphData: {
        nodes: [
          { id: 'limp-bizkit-us', canonicalId: 'limp-bizkit-us', type: 'artist', label: 'Limp Bizkit', group: 0 },
          { id: 'korn-us', canonicalId: 'korn-us', type: 'artist', label: 'Korn', group: 0 },
        ],
        links: [],
      },
    }),
  ],
  ...overrides,
});

const makeFiveSceneBridgedScenes = (): ProjectScene[] => [
  makeScene({
    sceneId: 'scene-1',
    sceneIndex: 0,
    seedArtists: 'Radiohead::The Verve',
    seedIds: ['radiohead-gb', 'the-verve-gb'],
    graphData: { nodes: [{ id: 'radiohead-gb', type: 'artist', label: 'Radiohead', group: 0 }], links: [] },
  }),
  makeScene({
    sceneId: 'scene-2',
    sceneIndex: 1,
    isAutoBridge: true,
    seedArtists: 'Radiohead::Deftones',
    seedIds: ['radiohead-gb', 'deftones-us'],
    graphData: { nodes: [], links: [] },
  }),
  makeScene({
    sceneId: 'scene-3',
    sceneIndex: 2,
    seedArtists: 'Deftones::Tool',
    seedIds: ['deftones-us', 'tool-us'],
    graphData: { nodes: [{ id: 'deftones-us', type: 'artist', label: 'Deftones', group: 0 }], links: [] },
  }),
  makeScene({
    sceneId: 'scene-4',
    sceneIndex: 3,
    isAutoBridge: true,
    seedArtists: 'Deftones::Limp Bizkit',
    seedIds: ['deftones-us', 'limp-bizkit-us'],
    graphData: { nodes: [], links: [] },
  }),
  makeScene({
    sceneId: 'scene-5',
    sceneIndex: 4,
    seedArtists: 'Limp Bizkit::Korn',
    seedIds: ['limp-bizkit-us', 'korn-us'],
    graphData: { nodes: [{ id: 'limp-bizkit-us', type: 'artist', label: 'Limp Bizkit', group: 0 }], links: [] },
  }),
];

describe('V50.8 Strict Bookend Crate & OG Artwork', () => {
  describe('resolveProjectBookendCoverUrls', () => {
    it('preserves single-scene single-root and multi-root behavior without Root 3+ fallback', () => {
      const singleRootScene = [
        makeScene({
          sceneId: 'scene-1',
          sceneIndex: 0,
          seedArtists: 'Radiohead',
          seedIds: ['radiohead-gb'],
        }),
      ];
      expect(
        resolveProjectBookendCoverUrls({
          scenes: singleRootScene,
          seedArtists: 'Radiohead',
          seedImageUrls: [URLS.radiohead],
        })
      ).toEqual([URLS.radiohead]);

      const multiRootScene = [
        makeScene({
          sceneId: 'scene-1',
          sceneIndex: 0,
          seedArtists: 'Radiohead::The Verve::Oasis',
          seedIds: ['radiohead-gb', 'the-verve-gb', 'oasis-gb'],
        }),
      ];
      expect(
        resolveProjectBookendCoverUrls({
          scenes: multiRootScene,
          seedArtists: 'Radiohead::The Verve::Oasis',
          seedImageUrls: [URLS.radiohead, URLS.verve, URLS.thirdRoot],
        })
      ).toEqual([URLS.radiohead, URLS.verve]);

      // Missing Root 2 must NOT fall back to Root 3
      expect(
        resolveProjectBookendCoverUrls({
          scenes: multiRootScene,
          seedArtists: 'Radiohead::The Verve::Oasis',
          seedImageUrls: [URLS.radiohead, null, URLS.thirdRoot],
        })
      ).toEqual([URLS.radiohead]);

      // Missing Root 1 and Root 2 must NOT fall back to Root 3
      expect(
        resolveProjectBookendCoverUrls({
          scenes: multiRootScene,
          seedArtists: 'Radiohead::The Verve::Oasis',
          seedImageUrls: [null, null, URLS.thirdRoot],
        })
      ).toEqual([]);
    });

    it('resolves 3-scene bridged project directly from existing saved shape (with and without detailsCache)', () => {
      const project = makeThreeSceneBridgedProject();
      expect(
        resolveProjectBookendCoverUrls({
          scenes: project.scenes,
          seedArtists: project.seedArtists,
          seedArtistIds: project.seedArtistIds,
          seedImageUrls: project.seedImageUrls,
          seedImageUrl: project.seedImageUrl,
        })
      ).toEqual([URLS.radiohead, URLS.limpBizkit]);

      // Also works with detailsCache and no seedImageUrls
      const detailsCache = JSON.stringify([
        ['radiohead-gb', { imageUrl: URLS.radiohead }],
        ['the-verve-gb', { imageUrl: URLS.verve }],
        ['limp-bizkit-us', { imageUrl: URLS.limpBizkit }],
        ['korn-us', { imageUrl: URLS.korn }],
      ]);
      expect(
        resolveProjectBookendCoverUrls({
          scenes: project.scenes,
          seedArtists: project.seedArtists,
          seedImageUrls: [],
          detailsCache,
        })
      ).toEqual([URLS.radiohead, URLS.limpBizkit]);
    });

    it('resolves 5-scene bridged project to Core 1 Root 1 + Core 5 Root 1', () => {
      const scenes = makeFiveSceneBridgedScenes();
      expect(
        resolveProjectBookendCoverUrls({
          scenes,
          seedArtists: 'Radiohead::The Verve::Deftones::Tool::Limp Bizkit::Korn',
          seedArtistIds: ['radiohead-gb', 'the-verve-gb', 'deftones-us', 'tool-us', 'limp-bizkit-us', 'korn-us'],
          seedImageUrls: [URLS.radiohead, URLS.verve, URLS.midCore, URLS.midCore2, URLS.limpBizkit, URLS.korn],
        })
      ).toEqual([URLS.radiohead, URLS.limpBizkit]);
    });

    it('matches right bookend accurately for homonyms and duplicate root names', () => {
      const homonymScenes = [
        makeScene({
          sceneId: 'scene-1',
          sceneIndex: 0,
          seedArtists: 'Nirvana',
          seedIds: ['nirvana-gb'],
        }),
        makeScene({
          sceneId: 'scene-2',
          sceneIndex: 1,
          seedArtists: 'Nirvana',
          seedIds: ['nirvana-us'],
        }),
      ];

      // Canonical ID aligned lookup
      expect(
        resolveProjectBookendCoverUrls({
          scenes: homonymScenes,
          seedArtists: 'Nirvana::Nirvana',
          seedArtistIds: ['nirvana-gb', 'nirvana-us'],
          seedImageUrls: [URLS.nirvanaUk, URLS.nirvanaUs],
        })
      ).toEqual([URLS.nirvanaUk, URLS.nirvanaUs]);

      // Duplicate bare names without seedArtistIds -> right-to-left scan selects index 1
      const bareDuplicateScenes = [
        makeScene({ sceneId: 'scene-1', sceneIndex: 0, seedArtists: 'Nirvana', seedIds: [] }),
        makeScene({ sceneId: 'scene-2', sceneIndex: 1, seedArtists: 'Nirvana', seedIds: [] }),
      ];
      expect(
        resolveProjectBookendCoverUrls({
          scenes: bareDuplicateScenes,
          seedArtists: 'Nirvana::Nirvana',
          seedImageUrls: [URLS.nirvanaUk, URLS.nirvanaUs],
        })
      ).toEqual([URLS.nirvanaUk, URLS.nirvanaUs]);

      // Aligned canonical right slot explicitly null MUST NOT fall back to left homonym
      expect(
        resolveProjectBookendCoverUrls({
          scenes: homonymScenes,
          seedArtists: 'Nirvana::Nirvana',
          seedArtistIds: ['nirvana-gb', 'nirvana-us'],
          seedImageUrls: [URLS.nirvanaUk, null],
        })
      ).toEqual([URLS.nirvanaUk]);
    });

    it('enforces strict no-substitute-fallback when a bookend image is missing (including [] monogram state)', () => {
      const scenes = makeFiveSceneBridgedScenes();
      // Last core scene Root 1 missing -> MUST NOT hunt Korn, The Verve, or Deftones
      expect(
        resolveProjectBookendCoverUrls({
          scenes,
          seedArtists: 'Radiohead::The Verve::Deftones::Tool::Limp Bizkit::Korn',
          seedArtistIds: ['radiohead-gb', 'the-verve-gb', 'deftones-us', 'tool-us', 'limp-bizkit-us', 'korn-us'],
          seedImageUrls: [URLS.radiohead, URLS.verve, URLS.midCore, URLS.midCore2, null, URLS.korn],
        })
      ).toEqual([URLS.radiohead]);

      // First core scene Root 1 missing -> MUST NOT hunt The Verve or Deftones,
      // even when legacy top-level seedImageUrl holds Root 2's fallback URL
      expect(
        resolveProjectBookendCoverUrls({
          scenes,
          seedArtists: 'Radiohead::The Verve::Deftones::Tool::Limp Bizkit::Korn',
          seedArtistIds: ['radiohead-gb', 'the-verve-gb', 'deftones-us', 'tool-us', 'limp-bizkit-us', 'korn-us'],
          seedImageUrls: ['not-found', URLS.verve, URLS.midCore, URLS.midCore2, URLS.limpBizkit, URLS.korn],
          seedImageUrl: URLS.verve,
        })
      ).toEqual([URLS.limpBizkit]);

      // Both bookends missing (even with top-level seedImageUrl pointing to Root 2) -> [] (monogram watermark)
      expect(
        resolveProjectBookendCoverUrls({
          scenes,
          seedArtists: 'Radiohead::The Verve::Deftones::Tool::Limp Bizkit::Korn',
          seedArtistIds: ['radiohead-gb', 'the-verve-gb', 'deftones-us', 'tool-us', 'limp-bizkit-us', 'korn-us'],
          seedImageUrls: [null, URLS.verve, URLS.midCore, URLS.midCore2, 'not-found', URLS.korn],
          seedImageUrl: URLS.verve,
        })
      ).toEqual([]);
    });

    it('deduplicates when both bookend scenes share the exact same root image URL', () => {
      const scenes = [
        makeScene({ sceneId: 'scene-1', sceneIndex: 0, seedArtists: 'Radiohead', seedIds: ['radiohead-gb'] }),
        makeScene({ sceneId: 'scene-2', sceneIndex: 1, seedArtists: 'Limp Bizkit', seedIds: ['limp-bizkit-us'] }),
      ];
      expect(
        resolveProjectBookendCoverUrls({
          scenes,
          seedArtists: 'Radiohead::Limp Bizkit',
          seedArtistIds: ['radiohead-gb', 'limp-bizkit-us'],
          seedImageUrls: [URLS.radiohead, URLS.radiohead],
        })
      ).toEqual([URLS.radiohead]);
    });

    it('ignores legacy pre-v50.6 structural bridge scenes and trailing empty draft scenes', () => {
      const legacyScenes = [
        makeScene({
          sceneId: 'scene-1',
          sceneIndex: 0,
          seedArtists: 'Radiohead::The Verve',
          seedIds: ['radiohead-gb', 'the-verve-gb'],
          graphData: { nodes: [{ id: 'radiohead-gb', type: 'artist', label: 'Radiohead', group: 0 }], links: [] },
        }),
        // Legacy structural bridge WITHOUT isAutoBridge flag
        makeScene({
          sceneId: 'scene-2',
          sceneIndex: 1,
          seedArtists: 'Radiohead::Limp Bizkit',
          seedIds: ['radiohead-gb', 'limp-bizkit-us'],
          graphData: { nodes: [{ id: 'radiohead-gb', type: 'artist', label: 'Radiohead', group: 0 }], links: [] },
        }),
        makeScene({
          sceneId: 'scene-3',
          sceneIndex: 2,
          seedArtists: 'Limp Bizkit::Korn',
          seedIds: ['limp-bizkit-us', 'korn-us'],
          graphData: { nodes: [{ id: 'limp-bizkit-us', type: 'artist', label: 'Limp Bizkit', group: 0 }], links: [] },
        }),
        // Trailing empty 0-root draft scene
        makeScene({
          sceneId: 'scene-4',
          sceneIndex: 3,
          seedArtists: '',
          seedIds: [],
          status: 'unmapped',
          graphData: { nodes: [], links: [] },
        }),
      ];

      expect(
        resolveProjectBookendCoverUrls({
          scenes: legacyScenes,
          seedArtists: 'Radiohead::The Verve::Limp Bizkit::Korn',
          seedArtistIds: ['radiohead-gb', 'the-verve-gb', 'limp-bizkit-us', 'korn-us'],
          seedImageUrls: [URLS.radiohead, URLS.verve, URLS.limpBizkit, URLS.korn],
        })
      ).toEqual([URLS.radiohead, URLS.limpBizkit]);
    });
  });

  describe('DashboardProjectCard DOM rendering', () => {
    it('renders Radiohead on the left and Limp Bizkit on the right for the 3-scene bridged project', () => {
      const { container } = render(
        <DashboardProjectCard
          project={makeThreeSceneBridgedProject()}
          onSelectProject={vi.fn()}
          activeMenuId={null}
          setActiveMenuId={vi.fn()}
          handleRenameClick={vi.fn()}
          setProjectToDelete={vi.fn()}
        />
      );
      const imgs = Array.from(container.querySelectorAll('img'));
      expect(imgs.length).toBe(2);
      expect(imgs[0].getAttribute('src')).toBe(URLS.radiohead);
      expect(imgs[1].getAttribute('src')).toBe(URLS.limpBizkit);
    });

    it('renders 0 images (monogram watermark) when both bookends are missing', () => {
      const { container } = render(
        <DashboardProjectCard
          project={makeThreeSceneBridgedProject({
            seedImageUrls: [null, URLS.verve, null, URLS.korn],
            seedImageUrl: undefined,
          })}
          onSelectProject={vi.fn()}
          activeMenuId={null}
          setActiveMenuId={vi.fn()}
          handleRenameClick={vi.fn()}
          setProjectToDelete={vi.fn()}
        />
      );
      expect(container.querySelectorAll('img').length).toBe(0);
    });
  });

  describe('shared/serverSecurity.js resolveOgBookendImageUrls', () => {
    it('mirrors strict bookend rules across single, 3-scene bridged, 5-scene bridged, homonyms, dedup, legacy bridge, and SSRF allowlist', () => {
      // Single-scene multi-root (no Root 3 fallback)
      expect(
        resolveOgBookendImageUrls({
          scenes: [makeScene({ sceneId: 'scene-1', sceneIndex: 0, seedArtists: 'Radiohead::The Verve::Oasis', seedIds: ['radiohead-gb', 'the-verve-gb', 'oasis-gb'] })],
          seedArtists: 'Radiohead::The Verve::Oasis',
          seedImageUrls: [URLS.radiohead, null, URLS.thirdRoot],
        })
      ).toEqual([URLS.radiohead]);

      // 3-scene bridged (JSON-serialized scenes string)
      const proj3 = makeThreeSceneBridgedProject();
      expect(
        resolveOgBookendImageUrls({
          scenes: JSON.stringify(proj3.scenes),
          seedArtists: proj3.seedArtists,
          seedArtistIds: proj3.seedArtistIds,
          seedImageUrls: proj3.seedImageUrls,
        })
      ).toEqual([URLS.radiohead, URLS.limpBizkit]);

      // 5-scene bridged
      expect(
        resolveOgBookendImageUrls({
          scenes: makeFiveSceneBridgedScenes(),
          seedArtists: 'Radiohead::The Verve::Deftones::Tool::Limp Bizkit::Korn',
          seedArtistIds: ['radiohead-gb', 'the-verve-gb', 'deftones-us', 'tool-us', 'limp-bizkit-us', 'korn-us'],
          seedImageUrls: [URLS.radiohead, URLS.verve, URLS.midCore, URLS.midCore2, URLS.limpBizkit, URLS.korn],
        })
      ).toEqual([URLS.radiohead, URLS.limpBizkit]);

      // Homonym right-to-left scan without seedArtistIds
      expect(
        resolveOgBookendImageUrls({
          scenes: [
            makeScene({ sceneId: 'scene-1', sceneIndex: 0, seedArtists: 'Nirvana', seedIds: [] }),
            makeScene({ sceneId: 'scene-2', sceneIndex: 1, seedArtists: 'Nirvana', seedIds: [] }),
          ],
          seedArtists: 'Nirvana::Nirvana',
          seedImageUrls: [URLS.nirvanaUk, URLS.nirvanaUs],
        })
      ).toEqual([URLS.nirvanaUk, URLS.nirvanaUs]);

      // Strict no-substitute-fallback when both bookends missing
      expect(
        resolveOgBookendImageUrls({
          scenes: proj3.scenes,
          seedArtists: proj3.seedArtists,
          seedArtistIds: proj3.seedArtistIds,
          seedImageUrls: [null, URLS.verve, null, URLS.korn],
        })
      ).toEqual([]);

      // Identical URL deduplication
      expect(
        resolveOgBookendImageUrls({
          scenes: [
            makeScene({ sceneId: 'scene-1', sceneIndex: 0, seedArtists: 'Radiohead', seedIds: ['radiohead-gb'] }),
            makeScene({ sceneId: 'scene-2', sceneIndex: 1, seedArtists: 'Limp Bizkit', seedIds: ['limp-bizkit-us'] }),
          ],
          seedArtists: 'Radiohead::Limp Bizkit',
          seedArtistIds: ['radiohead-gb', 'limp-bizkit-us'],
          seedImageUrls: [URLS.radiohead, URLS.radiohead],
        })
      ).toEqual([URLS.radiohead]);

      // Legacy structural bridge + empty draft scene ignored
      expect(
        resolveOgBookendImageUrls({
          scenes: [
            makeScene({
              sceneId: 'scene-1',
              sceneIndex: 0,
              seedArtists: 'Radiohead::The Verve',
              seedIds: ['radiohead-gb', 'the-verve-gb'],
              graphData: { nodes: [{ id: 'radiohead-gb', type: 'artist', label: 'Radiohead', group: 0 }], links: [] },
            }),
            makeScene({
              sceneId: 'scene-2',
              sceneIndex: 1,
              seedArtists: 'Radiohead::Limp Bizkit',
              seedIds: ['radiohead-gb', 'limp-bizkit-us'],
              graphData: { nodes: [{ id: 'radiohead-gb', type: 'artist', label: 'Radiohead', group: 0 }], links: [] },
            }),
            makeScene({
              sceneId: 'scene-3',
              sceneIndex: 2,
              seedArtists: 'Limp Bizkit::Korn',
              seedIds: ['limp-bizkit-us', 'korn-us'],
              graphData: { nodes: [{ id: 'limp-bizkit-us', type: 'artist', label: 'Limp Bizkit', group: 0 }], links: [] },
            }),
            makeScene({
              sceneId: 'scene-4',
              sceneIndex: 3,
              seedArtists: '',
              seedIds: [],
              status: 'unmapped',
              graphData: { nodes: [], links: [] },
            }),
          ],
          seedArtists: 'Radiohead::The Verve::Limp Bizkit::Korn',
          seedArtistIds: ['radiohead-gb', 'the-verve-gb', 'limp-bizkit-us', 'korn-us'],
          seedImageUrls: [URLS.radiohead, URLS.verve, URLS.limpBizkit, URLS.korn],
        })
      ).toEqual([URLS.radiohead, URLS.limpBizkit]);

      // SSRF allowlist rejects disallowed hosts even for a bookend root
      expect(
        resolveOgBookendImageUrls({
          scenes: proj3.scenes,
          seedArtists: proj3.seedArtists,
          seedArtistIds: proj3.seedArtistIds,
          seedImageUrls: ['https://evil.example.com/ssrf.jpg', URLS.verve, URLS.limpBizkit, URLS.korn],
        })
      ).toEqual([URLS.limpBizkit]);
    });
  });
});
