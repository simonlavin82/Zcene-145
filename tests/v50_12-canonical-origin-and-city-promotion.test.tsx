import { describe, it, expect } from 'vitest';
import {
  buildCompositeCanvasGraph,
  applyConditionalCityOriginPromotion,
} from '../shared/multiSceneUtils';
import { computeLineageProximity } from '../shared/gravity';
import {
  buildMarkerProseRules,
  evaluateOriginMarkerMatch,
} from '../shared/markerAnnotation';
import {
  parseCanonicalOrigin,
  formatCityCanvasLabel,
  canonicalizeOriginString,
} from '../shared/originNormalization';
import { extractCountrySlug } from '../shared/isoCountries';
import {
  computeMetadataCrossSceneSpotlight,
  getMetadataMatchKey,
} from '../components/MusicGraph';
import { computeLiveSceneDuplicateState } from '../shared/multiSceneUtils';
import { normalizeCountry } from '../utils/normalization';
import type { ProjectScene, Node } from '../types';

function makeScene(partial: Partial<ProjectScene> & { sceneId: string; sceneIndex: number }): ProjectScene {
  return {
    id: partial.sceneId,
    title: partial.title || `Scene ${partial.sceneIndex + 1}`,
    seedArtists: partial.seedArtists || '',
    seedIds: partial.seedIds || [],
    discoveryFilters: partial.discoveryFilters || {},
    graphData: partial.graphData || { nodes: [], links: [] },
    synthesisRationale: partial.synthesisRationale || 'Scene editorial rationale.',
    centerOffset: partial.centerOffset || { x: 1000 + partial.sceneIndex * 1050, y: 1000 },
    status: partial.status || 'completed',
    updatedAt: partial.updatedAt || Date.now(),
    ...partial,
  };
}

describe('v50.12 Canonical Origin Standardization & Conditional Shared-City Promotion (Frontend)', () => {
  it('getMetadataMatchKey isolates promoted city nodes from country nodes and prevents New York/US collisions', () => {
    const nyCityNode: Node = {
      id: 'scene-1::origin-city-us-new-york',
      canonicalId: 'origin-city-us-new-york',
      type: 'country',
      label: 'New York, US',
      origin: 'New York, United States',
      originGranularity: 'city',
      countryIso: 'us',
      countryName: 'United States',
      cityKey: 'us:new-york',
      group: 6,
    };
    const usCountryNode: Node = {
      id: 'scene-1::united-states',
      canonicalId: 'united-states',
      type: 'country',
      label: 'United States',
      origin: 'United States',
      originGranularity: 'country',
      countryIso: 'us',
      countryName: 'United States',
      group: 6,
    };

    expect(getMetadataMatchKey(nyCityNode)).toBe('city:us:new-york');
    expect(getMetadataMatchKey(usCountryNode)).toBe('us');
    expect(getMetadataMatchKey(nyCityNode)).not.toBe(getMetadataMatchKey(usCountryNode));
  });

  it('computeMetadataCrossSceneSpotlight counts cross-scene promoted city artists accurately and keeps 1-hop Country scope clean', () => {
    const s1 = makeScene({
      sceneId: 'scene-1',
      sceneIndex: 0,
      seedIds: ['portishead-gb'],
      graphData: {
        nodes: [
          { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, United Kingdom', isSeed: true },
          { id: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead', origin: 'Abingdon, United Kingdom' },
          { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom', origin: 'United Kingdom' },
        ],
        links: [
          { source: 'portishead-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
          { source: 'radiohead-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
        ],
      },
    });
    const s2 = makeScene({
      sceneId: 'scene-2',
      sceneIndex: 1,
      seedIds: ['idles-gb'],
      graphData: {
        nodes: [
          { id: 'idles-gb', type: 'artist', group: 1, label: 'Idles', origin: 'Bristol, United Kingdom', isSeed: true },
          { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom', origin: 'United Kingdom' },
        ],
        links: [{ source: 'idles-gb', target: 'united-kingdom', value: 1, weight: 0.2 }],
      },
    });

    const composite = buildCompositeCanvasGraph([s1, s2]);
    const bristol1 = composite.nodes.find((n) => n.id === 'scene-1::origin-city-gb-bristol')!;
    const uk1 = composite.nodes.find((n) => n.id === 'scene-1::united-kingdom')!;

    expect(bristol1.label).toBe('Bristol, UK');
    expect(bristol1.origin).toBe('Bristol, United Kingdom');

    const bristolSpotlight = computeMetadataCrossSceneSpotlight(bristol1, composite.nodes, composite.links);
    expect(bristolSpotlight.uniqueArtistCount).toBe(2);
    expect(bristolSpotlight.sceneCount).toBe(2);
    expect(bristolSpotlight.countCue).toBe('2 artists across 2 scenes');

    const ukSpotlight = computeMetadataCrossSceneSpotlight(uk1, composite.nodes, composite.links);
    expect(ukSpotlight.uniqueArtistCount).toBe(1);
    expect(ukSpotlight.connectedArtistIds.has('scene-1::radiohead-gb')).toBe(true);
    expect(ukSpotlight.connectedArtistIds.has('scene-1::portishead-gb')).toBe(false);
  });

  it('preserves Coordinate Memory on reload and when Scene 2 newly promotes a city in Scene 1', () => {
    const s1 = makeScene({
      sceneId: 'scene-1',
      sceneIndex: 0,
      seedIds: ['portishead-gb'],
      graphData: {
        nodes: [
          { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, United Kingdom', isSeed: true },
          { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom' },
        ],
        links: [{ source: 'portishead-gb', target: 'united-kingdom', value: 1, weight: 0.2 }],
      },
    });

    const savedLayout = [
      { nodeId: 'scene-1::portishead-gb', x: 1000, y: 1000, fx: 1000, fy: 1000 },
      { nodeId: 'scene-1::united-kingdom', x: 1075, y: 1000, fx: 1075, fy: 1000 },
    ];

    const s2 = makeScene({
      sceneId: 'scene-2',
      sceneIndex: 1,
      seedIds: ['idles-gb'],
      graphData: {
        nodes: [
          { id: 'idles-gb', type: 'artist', group: 1, label: 'Idles', origin: 'Bristol, United Kingdom', isSeed: true },
          { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom' },
        ],
        links: [{ source: 'idles-gb', target: 'united-kingdom', value: 1, weight: 0.2 }],
      },
    });

    const composite = buildCompositeCanvasGraph([s1, s2], [], savedLayout);
    const portishead = composite.nodes.find((n) => n.id === 'scene-1::portishead-gb')!;
    expect(portishead.fx).toBe(1000);
    expect(portishead.fy).toBe(1000);

    const bristol1 = composite.nodes.find((n) => n.id === 'scene-1::origin-city-gb-bristol')!;
    expect(bristol1.fx).toBeDefined();
    expect(bristol1.fy).toBeDefined();

    // Reloading with the settled layout preserves exact promoted city coordinates
    const reloadLayout = composite.nodes.map((n) => ({
      nodeId: n.id,
      x: n.x!,
      y: n.y!,
      fx: n.fx ?? n.x!,
      fy: n.fy ?? n.y!,
    }));
    const reloaded = buildCompositeCanvasGraph([s1, s2], [], reloadLayout);
    const bristolReloaded = reloaded.nodes.find((n) => n.id === 'scene-1::origin-city-gb-bristol')!;
    expect(bristolReloaded.x).toBe(bristol1.x);
    expect(bristolReloaded.y).toBe(bristol1.y);
  });

  it('cascades duplicate dimming cleanly onto promoted city Origin nodes', () => {
    const s1 = makeScene({
      sceneId: 'scene-1',
      sceneIndex: 0,
      seedIds: ['portishead-gb'],
      graphData: {
        nodes: [
          { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, United Kingdom', isSeed: true },
          { id: 'massive-attack-gb', type: 'artist', group: 1, label: 'Massive Attack', origin: 'Bristol, United Kingdom' },
          { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom' },
        ],
        links: [
          { source: 'portishead-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
          { source: 'massive-attack-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
        ],
      },
    });
    const s2 = makeScene({
      sceneId: 'scene-2',
      sceneIndex: 1,
      seedIds: ['portishead-gb'],
      graphData: {
        nodes: [
          { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, United Kingdom', isSeed: true },
          { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom' },
        ],
        links: [{ source: 'portishead-gb', target: 'united-kingdom', value: 1, weight: 0.2 }],
      },
    });

    const composite = buildCompositeCanvasGraph([s1, s2]);
    const dupState = computeLiveSceneDuplicateState(composite.nodes, composite.links, [], ['scene-2']);
    expect(dupState.dimmedNodeIdsSet.has('scene-2::portishead-gb')).toBe(true);
    expect(dupState.dimmedNodeIdsSet.has('scene-2::origin-city-gb-bristol')).toBe(true);
    expect(dupState.dimmedNodeIdsSet.has('scene-1::origin-city-gb-bristol')).toBe(false);
  });

  it('maintains ISO country resolution for Discovery Filters, Add-to-Markers, normalizeCountry, and Marker metro parity', () => {
    const bristolNode: Node = {
      id: 'scene-1::origin-city-gb-bristol',
      type: 'country',
      label: 'Bristol, UK',
      origin: 'Bristol, United Kingdom',
      countryName: 'United Kingdom',
      countryIso: 'gb',
      group: 6,
    };
    expect(extractCountrySlug(bristolNode.origin || bristolNode.countryName || bristolNode.label || bristolNode.id)).toBe('gb');
    expect(extractCountrySlug('United Kingdom')).toBe('gb');

    // Add-to-Markers city extraction across non-US/UK countries
    const barcelona = parseCanonicalOrigin('Barcelona, Spain');
    expect(barcelona.city || barcelona.countryName).toBe('Barcelona');
    const franceOnly = parseCanonicalOrigin('France');
    expect(franceOnly.city || franceOnly.countryName).toBe('France');
    expect(formatCityCanvasLabel('Barcelona', 'es')).toBe('Barcelona, ES');
    expect(canonicalizeOriginString('London, England')).toBe('London, United Kingdom');

    // utils/normalization.ts uses canonical full country names
    expect(normalizeCountry('nyc')).toBe('New York, United States');
    expect(normalizeCountry('la')).toBe('Los Angeles, United States');
    expect(normalizeCountry('UK')).toBe('United Kingdom');
    expect(normalizeCountry('USA')).toBe('United States');

    // Marker metro alias parity while preserving strict specificity guards
    expect(evaluateOriginMarkerMatch('NYC', 'New York, United States')).toBe(true);
    expect(evaluateOriginMarkerMatch('Brooklyn', 'New York, United States')).toBe(true);
    expect(evaluateOriginMarkerMatch('Washington DC', 'Washington, D.C., United States')).toBe(true);
    expect(evaluateOriginMarkerMatch('Scotland', 'London, England')).toBe(false);
    expect(evaluateOriginMarkerMatch('Abingdon, United Kingdom', 'London, England')).toBe(false);

    const rules = buildMarkerProseRules([
      {
        id: 'm1',
        name: 'NY Scene',
        color: 'yellow',
        favoriteOrigin: 'New York',
        eraMin: null,
        eraMax: null,
      },
    ]);
    const originRule = rules.find((r) => r.slot === 'origin')!;
    expect(originRule.terms).toContain('Brooklyn');
    expect(originRule.terms).toContain('New York City');
    expect(originRule.terms).toContain('NYC');
  });

  it('keeps Gravity Lineage scores 100% invariant before and after city promotion', () => {
    const rawScene = makeScene({
      sceneId: 'scene-1',
      sceneIndex: 0,
      seedIds: ['portishead-gb'],
      graphData: {
        nodes: [
          { id: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead', origin: 'Bristol, United Kingdom', isSeed: true },
          { id: 'massive-attack-gb', type: 'artist', group: 1, label: 'Massive Attack', origin: 'Bristol, United Kingdom' },
          { id: 'tricky-gb', type: 'artist', group: 1, label: 'Tricky', origin: 'Bristol, United Kingdom' },
          { id: 'united-kingdom', type: 'country', group: 6, label: 'United Kingdom' },
        ],
        links: [
          { source: 'portishead-gb', target: 'massive-attack-gb', value: 1, weight: 0.9 },
          { source: 'massive-attack-gb', target: 'tricky-gb', value: 1, weight: 0.85 },
          { source: 'portishead-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
          { source: 'massive-attack-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
          { source: 'tricky-gb', target: 'united-kingdom', value: 1, weight: 0.2 },
        ],
      },
    });

    const promotedScene = applyConditionalCityOriginPromotion([rawScene])[0];
    const before = computeLineageProximity({
      artistId: 'tricky-gb',
      targetRootId: 'portishead-gb',
      nodes: rawScene.graphData.nodes,
      links: rawScene.graphData.links,
    });
    const after = computeLineageProximity({
      artistId: 'tricky-gb',
      targetRootId: 'portishead-gb',
      nodes: promotedScene.graphData.nodes,
      links: promotedScene.graphData.links,
    });

    expect(after).toEqual(before);
  });
});
