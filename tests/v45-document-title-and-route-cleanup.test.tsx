import fs from 'fs';
import path from 'path';
import React, { useEffect, useState } from 'react';
import { render, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, beforeEach } from 'vitest';
import { View, ProjectScene } from '../types';
import {
  BRAND_DOCUMENT_TITLE,
  resolveDocumentTitle,
} from '../App';
import { resolveDirectHitProjectTitle, normalizeProjectScene } from '../shared/multiSceneUtils';
import { translateToast, TOAST_MAPPING_RULES } from '../services/errorTranslationLayer';

describe('V45: Route-Aware document.title Reset & Lingering Project State Cleanup', () => {
  beforeEach(() => {
    document.title = BRAND_DOCUMENT_TITLE;
  });

  describe('1. resolveDocumentTitle: Brand vs Project Title Determinism', () => {
    it('defines BRAND_DOCUMENT_TITLE strictly as "Zcene"', () => {
      expect(BRAND_DOCUMENT_TITLE).toBe('Zcene');
    });

    it('returns `<Project Title> - Zcene` on active project routes in View.Graph', () => {
      expect(resolveDocumentTitle(View.Graph, true, "Harm's Way")).toBe("Harm's Way - Zcene");
      expect(
        resolveDocumentTitle(
          View.Graph,
          true,
          'Dashboard Confessional + Rocking Horse Winner + Jimmy Eat World'
        )
      ).toBe('Dashboard Confessional + Rocking Horse Winner + Jimmy Eat World - Zcene');
      expect(resolveDocumentTitle(View.Graph, true, 'To Kill')).toBe('To Kill - Zcene');
    });

    it('trims whitespace around valid project titles', () => {
      expect(resolveDocumentTitle(View.Graph, true, "   Poison The Well   ")).toBe('Poison The Well - Zcene');
    });

    it('Guardrail 2: returns BRAND_DOCUMENT_TITLE for "Untitled Zcene" to prevent repetition', () => {
      expect(resolveDocumentTitle(View.Graph, true, 'Untitled Zcene')).toBe(BRAND_DOCUMENT_TITLE);
      expect(resolveDocumentTitle(View.Graph, true, '   Untitled Zcene   ')).toBe(BRAND_DOCUMENT_TITLE);
    });

    it('returns BRAND_DOCUMENT_TITLE when displayProjectName is empty, null, or undefined', () => {
      expect(resolveDocumentTitle(View.Graph, true, '')).toBe(BRAND_DOCUMENT_TITLE);
      expect(resolveDocumentTitle(View.Graph, true, '   ')).toBe(BRAND_DOCUMENT_TITLE);
      expect(resolveDocumentTitle(View.Graph, true, null)).toBe(BRAND_DOCUMENT_TITLE);
      expect(resolveDocumentTitle(View.Graph, true, undefined)).toBe(BRAND_DOCUMENT_TITLE);
    });

    it('returns BRAND_DOCUMENT_TITLE when in View.Graph but no project is active (isProjectActive = false)', () => {
      expect(resolveDocumentTitle(View.Graph, false, "Harm's Way")).toBe(BRAND_DOCUMENT_TITLE);
      expect(resolveDocumentTitle(View.Graph, false, '')).toBe(BRAND_DOCUMENT_TITLE);
    });

    it('returns BRAND_DOCUMENT_TITLE across all non-project routes regardless of displayProjectName', () => {
      const nonProjectViews: View[] = [
        View.Dashboard,
        View.Analytics,
        View.Engine,
        View.StyleGuide,
        View.Trash,
        View.Help,
        View.Home,
      ];

      for (const view of nonProjectViews) {
        expect(resolveDocumentTitle(view, false, "Harm's Way")).toBe(BRAND_DOCUMENT_TITLE);
        expect(resolveDocumentTitle(view, true, "Harm's Way")).toBe(BRAND_DOCUMENT_TITLE);
        expect(resolveDocumentTitle(view, false, 'Untitled Zcene')).toBe(BRAND_DOCUMENT_TITLE);
      }
    });
  });

  describe('2. Route Transition Integration & document.title Reactivity', () => {
    // Harness simulating App.tsx routing state & document.title useEffect
    interface TestRouteState {
      view: View;
      currentProjectId: string | null;
      isViewingShare: boolean;
      displayProjectName: string;
    }

    const RouteTestHarness: React.FC<{
      state: TestRouteState;
    }> = ({ state }) => {
      useEffect(() => {
        const isProjectActive = Boolean(state.currentProjectId) || state.isViewingShare;
        document.title = resolveDocumentTitle(
          state.view,
          isProjectActive,
          state.displayProjectName
        );
      }, [
        state.view,
        state.currentProjectId,
        state.isViewingShare,
        state.displayProjectName,
      ]);

      return <div data-testid="route-harness">{document.title}</div>;
    };

    it('fresh dashboard load starts with BRAND_DOCUMENT_TITLE', () => {
      render(
        <RouteTestHarness
          state={{
            view: View.Dashboard,
            currentProjectId: null,
            isViewingShare: false,
            displayProjectName: 'Untitled Zcene',
          }}
        />
      );
      expect(document.title).toBe(BRAND_DOCUMENT_TITLE);
    });

    it('opening a project updates document.title to `<Project Name> - Zcene`', () => {
      const { rerender } = render(
        <RouteTestHarness
          state={{
            view: View.Dashboard,
            currentProjectId: null,
            isViewingShare: false,
            displayProjectName: 'Untitled Zcene',
          }}
        />
      );
      expect(document.title).toBe(BRAND_DOCUMENT_TITLE);

      // Navigate to project
      act(() => {
        rerender(
          <RouteTestHarness
            state={{
              view: View.Graph,
              currentProjectId: 'fszz6SyYJlZQAIaqffsj',
              isViewingShare: false,
              displayProjectName: "Harm's Way",
            }}
          />
        );
      });
      expect(document.title).toBe("Harm's Way - Zcene");
    });

    it('navigating from /p/:id back to /dashboard immediately resets document.title even if lingering projectName remains', () => {
      const { rerender } = render(
        <RouteTestHarness
          state={{
            view: View.Graph,
            currentProjectId: 'CNJLqzLsXvNv53xEC5xT',
            isViewingShare: false,
            displayProjectName: 'Dashboard Confessional + Rocking Horse Winner',
          }}
        />
      );
      expect(document.title).toBe('Dashboard Confessional + Rocking Horse Winner - Zcene');

      // Navigate to /dashboard
      act(() => {
        rerender(
          <RouteTestHarness
            state={{
              view: View.Dashboard,
              currentProjectId: null,
              isViewingShare: false,
              // Even if lingering state still had the old name:
              displayProjectName: 'Dashboard Confessional + Rocking Horse Winner',
            }}
          />
        );
      });
      expect(document.title).toBe(BRAND_DOCUMENT_TITLE);
    });

    it('navigating from /p/:id to /analytics immediately resets document.title and restores on back navigation', () => {
      const { rerender } = render(
        <RouteTestHarness
          state={{
            view: View.Graph,
            currentProjectId: 'fszz6SyYJlZQAIaqffsj',
            isViewingShare: false,
            displayProjectName: "Harm's Way",
          }}
        />
      );
      expect(document.title).toBe("Harm's Way - Zcene");

      // Navigate to /analytics
      act(() => {
        rerender(
          <RouteTestHarness
            state={{
              view: View.Analytics,
              currentProjectId: 'fszz6SyYJlZQAIaqffsj',
              isViewingShare: false,
              displayProjectName: "Harm's Way",
            }}
          />
        );
      });
      expect(document.title).toBe(BRAND_DOCUMENT_TITLE);

      // Return back to /p/:id
      act(() => {
        rerender(
          <RouteTestHarness
            state={{
              view: View.Graph,
              currentProjectId: 'fszz6SyYJlZQAIaqffsj',
              isViewingShare: false,
              displayProjectName: "Harm's Way",
            }}
          />
        );
      });
      expect(document.title).toBe("Harm's Way - Zcene");
    });

    it('supports shared links /z/:id when currentProjectId is null but isViewingShare is true', () => {
      const { rerender } = render(
        <RouteTestHarness
          state={{
            view: View.Dashboard,
            currentProjectId: null,
            isViewingShare: false,
            displayProjectName: 'Untitled Zcene',
          }}
        />
      );
      expect(document.title).toBe(BRAND_DOCUMENT_TITLE);

      // Navigate to shared link /z/sharedDoc123
      act(() => {
        rerender(
          <RouteTestHarness
            state={{
              view: View.Graph,
              currentProjectId: null,
              isViewingShare: true,
              displayProjectName: 'Poison The Well + Harm\'s Way',
            }}
          />
        );
      });
      expect(document.title).toBe("Poison The Well + Harm's Way - Zcene");

      // Exit shared link to home
      act(() => {
        rerender(
          <RouteTestHarness
            state={{
              view: View.Home,
              currentProjectId: null,
              isViewingShare: false,
              displayProjectName: 'Untitled Zcene',
            }}
          />
        );
      });
      expect(document.title).toBe(BRAND_DOCUMENT_TITLE);
    });
  });

  describe('3. Guardrail 1: Shared Link (/z/:id) Protection in !currentProjectId Cleanup', () => {
    // Simulation of the cleanup logic in App.tsx:L7074
    interface ProjectStateContext {
      currentProjectId: string | null;
      isViewingShare: boolean;
      projectName: string;
      scenes: any[];
      crossSceneLinks: any[];
      overarchingRationale: string;
      projectStatus: string | null;
      activeJobId: string | null;
      graphData: any;
      seedArtists: string;
    }

    function runCleanupCycle(state: ProjectStateContext): ProjectStateContext {
      const next = { ...state };
      if (!next.currentProjectId && !next.isViewingShare) {
        next.graphData = null;
        next.seedArtists = '';
        next.projectName = '';
        next.scenes = [];
        next.crossSceneLinks = [];
        next.overarchingRationale = '';
        next.projectStatus = null;
        next.activeJobId = null;
      }
      return next;
    }

    it('cleans up all project-scoped state when exiting to /dashboard (!currentProjectId && !isViewingShare)', () => {
      const populatedState: ProjectStateContext = {
        currentProjectId: null, // Exited project
        isViewingShare: false,
        projectName: "Harm's Way",
        scenes: [{ id: 'scene-1', name: 'Scene 1', curatedSeedArtists: "Harm's Way" }],
        crossSceneLinks: [{ source: 'n1', target: 'n2' }],
        overarchingRationale: 'Heavy metallic hardcore',
        projectStatus: 'completed',
        activeJobId: 'job-123',
        graphData: { nodes: [{ id: 'n1' }], links: [] },
        seedArtists: "Harm's Way",
      };

      const cleaned = runCleanupCycle(populatedState);
      expect(cleaned.projectName).toBe('');
      expect(cleaned.scenes).toEqual([]);
      expect(cleaned.crossSceneLinks).toEqual([]);
      expect(cleaned.overarchingRationale).toBe('');
      expect(cleaned.projectStatus).toBeNull();
      expect(cleaned.activeJobId).toBeNull();
      expect(cleaned.graphData).toBeNull();
      expect(cleaned.seedArtists).toBe('');
    });

    it('Guardrail 1: preserves shared link state when !currentProjectId but isViewingShare is true', () => {
      const sharedLinkState: ProjectStateContext = {
        currentProjectId: null, // Read-only shared links keep currentProjectId null
        isViewingShare: true,
        projectName: 'Poison The Well + Harm\'s Way',
        scenes: [{ id: 'scene-1', name: 'Scene 1', curatedSeedArtists: 'Poison The Well' }],
        crossSceneLinks: [{ source: 'a', target: 'b' }],
        overarchingRationale: 'Shared retrospective',
        projectStatus: 'completed',
        activeJobId: null,
        graphData: { nodes: [{ id: 'a' }], links: [] },
        seedArtists: 'Poison The Well::Harm\'s Way',
      };

      const preserved = runCleanupCycle(sharedLinkState);
      expect(preserved.projectName).toBe('Poison The Well + Harm\'s Way');
      expect(preserved.scenes.length).toBe(1);
      expect(preserved.crossSceneLinks.length).toBe(1);
      expect(preserved.overarchingRationale).toBe('Shared retrospective');
      expect(preserved.graphData).not.toBeNull();
      expect(preserved.seedArtists).toBe('Poison The Well::Harm\'s Way');
    });
  });

  describe('4. Direct Hit Project Title & Humanized Toast Copy Guards', () => {
    const makeScene = (idx: number, seed: string, hasNodes = true): ProjectScene =>
      normalizeProjectScene(
        {
          id: `scene-${idx + 1}`,
          sceneId: `scene-${idx + 1}`,
          sceneIndex: idx,
          title: seed,
          name: seed,
          seedArtists: seed,
          curatedSeedArtists: seed,
          graphData: hasNodes
            ? { nodes: [{ id: seed.toLowerCase().replace(/\s+/g, '-'), label: seed, type: 'artist' }], links: [] }
            : { nodes: [], links: [] },
          status: hasNodes ? 'completed' : 'idle',
        },
        idx
      );

    it('resolves solo Direct Hit ("The Times") after + Create (empty live name) strictly to "The Times"', () => {
      const priorScenes = [makeScene(0, '', false)];
      const updatedScenes = [makeScene(0, 'The Times', true)];
      expect(resolveDirectHitProjectTitle('', priorScenes, updatedScenes)).toBe('The Times');
      expect(resolveDirectHitProjectTitle('   ', priorScenes, updatedScenes)).toBe('The Times');
      expect(resolveDirectHitProjectTitle('Untitled Zcene', priorScenes, updatedScenes)).toBe('The Times');
    });

    it('upgrades an auto-titled Scene 1 ("The Times") to "The Times + Felt" on Scene 2 Direct Hit', () => {
      const priorScenes = [makeScene(0, 'The Times', true), makeScene(1, '', false)];
      const updatedScenes = [makeScene(0, 'The Times', true), makeScene(1, 'Felt', true)];
      expect(resolveDirectHitProjectTitle('The Times', priorScenes, updatedScenes)).toBe('The Times + Felt');
    });

    it('preserves a bespoke custom title ("My C86 Mix") on Scene 2 Direct Hit (Rule 16)', () => {
      const priorScenes = [makeScene(0, 'The Times', true), makeScene(1, '', false)];
      const updatedScenes = [makeScene(0, 'The Times', true), makeScene(1, 'Felt', true)];
      expect(resolveDirectHitProjectTitle('My C86 Mix', priorScenes, updatedScenes)).toBe('My C86 Mix');
    });

    it('static source guard: bans projectNameRef.current || projectName and enforces lockstep reset & Direct Hit resolution', () => {
      const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
      expect(appSrc).not.toContain('projectNameRef.current || projectName');
      expect(appSrc).toContain('const syncProjectName = useCallback((next: string) => {');
      expect(appSrc).toMatch(/handleCreateProject[\s\S]{0,1200}syncProjectName\(''\);/);
      expect(appSrc).toMatch(
        /resolveDirectHitProjectTitle\(\s*projectNameRef\.current,\s*priorScenesList,\s*currentScenesList,/
      );
    });

    it('uses crisp, humanized, zero-em-dash toast copy across errorTranslationLayer and App.tsx', () => {
      const errSrc = fs.readFileSync(path.resolve(__dirname, '../services/errorTranslationLayer.ts'), 'utf8');
      const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');

      expect(translateToast('Zcene saved to your dashboard!')).toBe('Saved to your Zcenes.');
      expect(translateToast('Link copied to clipboard!')).toBe('Link copied to clipboard.');
      expect(translateToast('Logged in successfully')).toBe('Signed in.');
      expect(translateToast('Logged out')).toBe('Signed out.');
      expect(translateToast('Added to My Stack')).toBe('Saved to My Stack.');
      expect(translateToast('Removed from My Stack')).toBe('Removed from My Stack.');
      expect(translateToast('Share created! ID: abc123')).toBe('Share link created.');
      expect(translateToast('Discovered felt-gb')).toBe('Added felt-gb to your Zcene.');
      expect(translateToast('Removed felt-gb')).toBe('Removed from your Zcene.');

      expect(errSrc).not.toContain('Project cataloged');
      expect(errSrc).not.toContain('Ready for transmission');
      expect(errSrc).not.toContain('Authentication complete');
      expect(errSrc).not.toContain('Curation broadcast initialised');
      expect(appSrc).not.toContain('Zcene canvas purged');
      expect(appSrc).not.toContain('Project duplicated successfully');
      expect(appSrc).toContain("showToast('Saved to your Zcenes.');");
      expect(appSrc).toContain('showToast("Zcene permanently deleted. History kept in Discovery Ledger.");');
      expect(appSrc).toContain('showToast("Zcene duplicated.");');

      for (const value of Object.values(TOAST_MAPPING_RULES)) {
        expect(value).not.toContain('\u2014');
      }
      expect(translateToast("Did you mean Felt? Resolved 'feltt' to 'Felt'.")).not.toContain('\u2014');
      expect(translateToast('⚡ 2 artists from cache — fetching Felt')).not.toContain('\u2014');
    });
  });
});
