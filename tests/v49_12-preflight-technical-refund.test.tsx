import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { ConsolidatedValidationModal, PreFlightSeed } from '../components/SharedModals';
import { recomputePreFlightDraftAfterSeedRemoval, resolvePostRemovalRoutingState } from '../utils/sceneUiUtils';
import { createEmptyProjectScene, normalizeProjectScene } from '../shared/multiSceneUtils';
import { ProjectScene } from '../types';

const mockHttpsCallable = vi.fn();

vi.mock('firebase/functions', () => ({
  httpsCallable: (...args: any[]) => mockHttpsCallable(...args),
}));

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  getDocs: vi.fn(async () => ({ docs: [] })),
}));

const makeDraftScene = (
  index: number,
  seeds: string[],
  opts?: { customName?: string; isCurated?: boolean }
): ProjectScene =>
  normalizeProjectScene(
    {
      ...createEmptyProjectScene(index),
      customName: opts?.customName || '',
      title: opts?.customName || seeds.join(', '),
      name: opts?.customName || seeds.join(', '),
      seedArtists: seeds.join('::'),
      seedIds: seeds.map((s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
      seedArtistIds: seeds.map((s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
      discoveryFilters: {},
      graphData: opts?.isCurated
        ? { nodes: [{ id: 'curated-1', label: seeds[0] || 'Curated', type: 'artist', group: 1 }], links: [] }
        : { nodes: [], links: [] },
    },
    index
  );

describe('V49.12 Pre-Flight Technical-Error Auto-Refund, Multi-Root Recovery & /design Parity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Part A Frontend Technical-Error Surfacing', () => {
    it('surfaces backend unavailable refund copy verbatim and avoids bouncer fallback on internal/deadline errors in Escape Hatch', async () => {
      const refundedMsg =
        'Catalog verification is temporarily busy. Your 1 token was refunded. Please try again in a moment.';
      mockHttpsCallable.mockReturnValueOnce(async () => {
        const err: any = new Error(`FirebaseError: ${refundedMsg}`);
        err.code = 'functions/unavailable';
        throw err;
      });

      const seeds: PreFlightSeed[] = [
        {
          id: 'banjax-brigade',
          query: 'Banjax Brigade',
          predictedOrigin: '',
          genre: '',
          isKnownCacheHit: false,
          verificationError: 'Initial check failed.',
        },
      ];

      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={seeds}
          curationSessionId="sess-eh-1"
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText('Not this artist?'));
      const originInput = screen.getByLabelText('Origin / Country (required)');
      fireEvent.change(originInput, { target: { value: 'United States' } });
      fireEvent.click(screen.getByText('Apply'));

      const bouncerError = await screen.findByTestId('bouncer-error');
      expect(bouncerError.textContent).toContain(refundedMsg);
      expect(bouncerError.textContent).not.toContain('\u2014');

      // Non-specific internal error falls back to transient busy copy (never "No matching artist found")
      mockHttpsCallable.mockReturnValueOnce(async () => {
        const err: any = new Error('internal');
        err.code = 'functions/internal';
        throw err;
      });
      fireEvent.click(screen.getByText('Apply'));
      await screen.findByText(/Catalog verification is temporarily busy\. Please try again in a moment\./);
    });

    it('keeps App.tsx technical-error handling aligned with verbatim unavailable copy and zero em-dashes', () => {
      const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
      expect(appSrc).toContain("errCode.includes('unavailable') ||");
      expect(appSrc).toContain("errCode.includes('internal') ||");
      expect(appSrc).toContain("errCode.includes('deadline-exceeded')");
      expect(appSrc).toContain("verificationErrorType: 'technical'");
      expect(appSrc).toContain("verificationErrorType: 'rejected'");
      expect(appSrc).toContain('creditedPreFlightTokens={consolidatedValidationDialog?.creditedPreFlightTokens}');
    });
  });

  describe('2. Part B recomputePreFlightDraftAfterSeedRemoval Reconciliation', () => {
    it('recalculates 2-root single scene (10T -> 5T)', () => {
      const scenes = [makeDraftScene(0, ['Radiohead', 'Banjax Brigade'])];
      const seeds: PreFlightSeed[] = [
        { id: 'radiohead', query: 'Radiohead', sceneId: 'scene-1', sceneLabel: 'Scene 1', predictedOrigin: 'UK', isKnownCacheHit: false },
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-1', sceneLabel: 'Scene 1', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found' },
      ];
      const res = recomputePreFlightDraftAfterSeedRemoval({
        allTargetScenes: scenes,
        uncuratedSceneIds: ['scene-1'],
        removedSeedKeys: ['banjax-brigade'],
        preFlightSeeds: seeds,
      });
      expect(res.scenes).toHaveLength(1);
      expect(res.uncuratedScenes).toHaveLength(1);
      expect(res.totalTokenCost).toBe(5);
      expect(res.droppedBridgeCount).toBe(0);
      expect(res.survivingSeeds).toHaveLength(1);
      expect(res.survivingSeeds[0].id).toBe('radiohead');
    });

    it('prunes emptied scene in 2-scene board (10T -> 5T)', () => {
      const scenes = [
        makeDraftScene(0, ['Afraid To Die']),
        makeDraftScene(1, ['Banjax Brigade']),
      ];
      const seeds: PreFlightSeed[] = [
        { id: 'afraid-to-die', query: 'Afraid To Die', sceneId: 'scene-1', sceneLabel: 'Scene 1', predictedOrigin: 'UK', isKnownCacheHit: false },
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-2', sceneLabel: 'Scene 2', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found' },
      ];
      const res = recomputePreFlightDraftAfterSeedRemoval({
        allTargetScenes: scenes,
        uncuratedSceneIds: ['scene-1', 'scene-2'],
        removedSeedKeys: ['banjax-brigade'],
        preFlightSeeds: seeds,
      });
      expect(res.scenes).toHaveLength(1);
      expect(res.totalTokenCost).toBe(5);
      expect(res.droppedSceneCount).toBe(1);
      expect(res.survivingSeeds.map((s) => s.id)).toEqual(['afraid-to-die']);
    });

    it('prunes orphaned auto-Bridge in 3-scene board (10T -> 5T single-scene Zcene)', () => {
      const scenes = [
        makeDraftScene(0, ['Afraid To Die']),
        makeDraftScene(1, ['Afraid To Die', 'Banjax Brigade'], { customName: 'Bridge Scene' }),
        makeDraftScene(2, ['Banjax Brigade']),
      ];
      const seeds: PreFlightSeed[] = [
        { id: 'afraid-to-die', query: 'Afraid To Die', sceneId: 'scene-1', sceneLabel: 'Scene 1', predictedOrigin: 'UK', isKnownCacheHit: false },
        { id: 'afraid-to-die', query: 'Afraid To Die', sceneId: 'scene-2', sceneLabel: 'Scene 2 • Bridge Scene', predictedOrigin: 'UK', isKnownCacheHit: false },
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-2', sceneLabel: 'Scene 2 • Bridge Scene', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found' },
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-3', sceneLabel: 'Scene 3', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found' },
      ];
      const res = recomputePreFlightDraftAfterSeedRemoval({
        allTargetScenes: scenes,
        uncuratedSceneIds: ['scene-1', 'scene-2', 'scene-3'],
        removedSeedKeys: ['banjax-brigade'],
        autoManagedBridgeIds: ['scene-2'],
        preFlightSeeds: seeds,
      });
      expect(res.scenes).toHaveLength(1);
      expect(res.droppedBridgeCount).toBe(1);
      expect(res.totalTokenCost).toBe(5);
      expect(res.survivingSeeds).toHaveLength(1);
      expect(res.survivingSeeds[0].sceneId).toBe('scene-1');
    });

    it('prunes flanking auto-Bridges in 5-scene board (15T -> 10T, no surprise Bridge insertion)', () => {
      const scenes = [
        makeDraftScene(0, ['Radiohead']),
        makeDraftScene(1, ['Radiohead', 'Banjax Brigade'], { customName: 'Bridge Scene 1' }),
        makeDraftScene(2, ['Banjax Brigade']),
        makeDraftScene(3, ['Banjax Brigade', 'Fugazi'], { customName: 'Bridge Scene 2' }),
        makeDraftScene(4, ['Fugazi']),
      ];
      const seeds: PreFlightSeed[] = [
        { id: 'radiohead', query: 'Radiohead', sceneId: 'scene-1', sceneLabel: 'Scene 1', predictedOrigin: 'UK', isKnownCacheHit: false },
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-3', sceneLabel: 'Scene 3', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found' },
        { id: 'fugazi', query: 'Fugazi', sceneId: 'scene-5', sceneLabel: 'Scene 5', predictedOrigin: 'USA', isKnownCacheHit: false },
      ];
      const res = recomputePreFlightDraftAfterSeedRemoval({
        allTargetScenes: scenes,
        uncuratedSceneIds: ['scene-1', 'scene-2', 'scene-3', 'scene-4', 'scene-5'],
        removedSeedKeys: ['banjax-brigade'],
        autoManagedBridgeIds: ['scene-2', 'scene-4'],
        preFlightSeeds: seeds,
      });
      expect(res.scenes).toHaveLength(2);
      expect(res.droppedBridgeCount).toBe(2);
      expect(res.totalTokenCost).toBe(10);
      expect(res.survivingSeeds.map((s) => `${s.id}@${s.sceneId}`)).toEqual([
        'radiohead@scene-1',
        'fugazi@scene-2',
      ]);
    });

    it('preserves already-curated scenes when pruning a bad draft scene', () => {
      const scenes = [
        makeDraftScene(0, ['Fugazi'], { isCurated: true }),
        makeDraftScene(1, ['Banjax Brigade']),
      ];
      const seeds: PreFlightSeed[] = [
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-2', sceneLabel: 'Scene 2', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found' },
      ];
      const res = recomputePreFlightDraftAfterSeedRemoval({
        allTargetScenes: scenes,
        uncuratedSceneIds: ['scene-2'],
        removedSeedKeys: ['banjax-brigade'],
        preFlightSeeds: seeds,
      });
      expect(res.scenes).toHaveLength(1);
      expect(res.scenes[0].graphData?.nodes).toHaveLength(1);
      expect(res.uncuratedScenes).toHaveLength(0);
    });

    it('prices no-op 2R+1B at 10T and 3R+2B at 15T, and re-prices a lone surviving uncurated Bridge between curated scenes to 5T', () => {
      const batch2R1B = [
        makeDraftScene(0, ['Radiohead']),
        makeDraftScene(1, ['Radiohead', 'Madball'], { customName: 'Bridge Scene' }),
        makeDraftScene(2, ['Madball']),
      ];
      expect(
        recomputePreFlightDraftAfterSeedRemoval({
          allTargetScenes: batch2R1B,
          uncuratedSceneIds: ['scene-1', 'scene-2', 'scene-3'],
          removedSeedKeys: [],
          autoManagedBridgeIds: ['scene-2'],
          preFlightSeeds: [],
        }).totalTokenCost
      ).toBe(10);

      const batch3R2B = [
        makeDraftScene(0, ['Radiohead']),
        makeDraftScene(1, ['Radiohead', 'Madball'], { customName: 'Bridge Scene 1' }),
        makeDraftScene(2, ['Madball']),
        makeDraftScene(3, ['Madball', 'Mogwai'], { customName: 'Bridge Scene 2' }),
        makeDraftScene(4, ['Mogwai']),
      ];
      expect(
        recomputePreFlightDraftAfterSeedRemoval({
          allTargetScenes: batch3R2B,
          uncuratedSceneIds: ['scene-1', 'scene-2', 'scene-3', 'scene-4', 'scene-5'],
          removedSeedKeys: [],
          autoManagedBridgeIds: ['scene-2', 'scene-4'],
          preFlightSeeds: [],
        }).totalTokenCost
      ).toBe(15);

      // Removing the only uncurated paid root leaves an uncurated Bridge standalone between 2 curated scenes -> bills 5T (not 0T)
      const loneBridgeBoard = [
        makeDraftScene(0, ['Radiohead'], { isCurated: true }),
        makeDraftScene(1, ['Radiohead', 'Madball'], { customName: 'Bridge Scene' }),
        makeDraftScene(2, ['Madball'], { isCurated: true }),
        makeDraftScene(3, ['Banjax Brigade']),
      ];
      const loneBridgeRes = recomputePreFlightDraftAfterSeedRemoval({
        allTargetScenes: loneBridgeBoard,
        uncuratedSceneIds: ['scene-2', 'scene-4'],
        removedSeedKeys: ['banjax-brigade'],
        preFlightSeeds: [
          { id: 'radiohead', query: 'Radiohead', sceneId: 'scene-2', sceneLabel: 'Scene 2 • Bridge Scene', predictedOrigin: 'UK', isKnownCacheHit: false },
          { id: 'madball', query: 'Madball', sceneId: 'scene-2', sceneLabel: 'Scene 2 • Bridge Scene', predictedOrigin: 'USA', isKnownCacheHit: false },
          { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-4', sceneLabel: 'Scene 4', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found' },
        ],
      });
      expect(loneBridgeRes.uncuratedScenes).toHaveLength(1);
      expect(loneBridgeRes.totalTokenCost).toBe(5);
    });
  });

  describe('3. ConsolidatedValidationModal Remove, Scope Banner & Inline Cancel Credit Guard', () => {
    it('hides Remove and skips Cancel Guard on single-artist failures (seeds.length === 1)', () => {
      const onCancel = vi.fn();
      const seeds: PreFlightSeed[] = [
        {
          id: 'banjax-brigade',
          query: 'Banjax Brigade',
          predictedOrigin: '',
          isKnownCacheHit: false,
          verificationError: "Couldn't verify this artist.",
        },
      ];

      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={seeds}
          creditedPreFlightTokens={1}
          onConfirm={vi.fn()}
          onCancel={onCancel}
        />
      );

      expect(screen.queryByTestId('validation-remove-artist-btn')).not.toBeInTheDocument();
      expect(screen.queryByTestId('validation-remove-guidance-banner')).not.toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByTestId('validation-cancel-guard-banner')).not.toBeInTheDocument();
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('supports prominent accent Remove, contextual guidance, Scope Update Strip, Restore, and survives late seeds updates', () => {
      const onConfirm = vi.fn();
      const draftScenes = [
        makeDraftScene(0, ['Afraid To Die']),
        makeDraftScene(1, ['Afraid To Die', 'Banjax Brigade'], { customName: 'Bridge Scene' }),
        makeDraftScene(2, ['Banjax Brigade']),
      ];
      const seeds: PreFlightSeed[] = [
        { id: 'afraid-to-die', query: 'Afraid To Die', sceneId: 'scene-1', sceneLabel: 'Scene 1', predictedOrigin: 'UK', genre: 'Hardcore Punk', isKnownCacheHit: false },
        { id: 'afraid-to-die', query: 'Afraid To Die', sceneId: 'scene-2', sceneLabel: 'Scene 2 • Bridge Scene', predictedOrigin: 'UK', genre: 'Hardcore Punk', isKnownCacheHit: false },
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-2', sceneLabel: 'Scene 2 • Bridge Scene', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found.' },
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-3', sceneLabel: 'Scene 3', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found.' },
      ];

      const { rerender } = render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={seeds}
          draftScenes={draftScenes}
          uncuratedSceneIds={['scene-1', 'scene-2', 'scene-3']}
          autoManagedBridgeIds={['scene-2']}
          creditedPreFlightTokens={1}
          onConfirm={onConfirm}
          onCancel={vi.fn()}
        />
      );

      const removeBtn = screen.getByTestId('validation-remove-artist-btn');
      expect(removeBtn.className).toContain('border-red-500/50');
      expect(removeBtn.className).toContain('bg-red-500/10');
      expect(removeBtn.className).toContain('text-red-400');
      const guidanceBanner = screen.getByTestId('validation-remove-guidance-banner');
      expect(guidanceBanner.className).toContain('bg-sky-500/10');
      expect(guidanceBanner.className).toContain('border-sky-500/30');
      expect(guidanceBanner.className).toContain('rounded-none');
      expect(guidanceBanner.textContent).toContain('1T lookup credit');
      expect(screen.getByTestId('validation-confirm-button')).toBeDisabled();

      fireEvent.click(removeBtn);

      expect(screen.queryByTestId('validation-remove-guidance-banner')).not.toBeInTheDocument();
      expect(screen.getByTestId('validation-scope-update-banner').textContent).toContain(
        'Proceeding with 1 scene (single-scene Zcene, Bridge Scene removed) · 5T total (4T remaining after 1T credit)'
      );
      expect(screen.getByTestId('validation-restore-removed-btn').textContent).toBe('Undo');
      expect(screen.getByTestId('validation-confirm-button')).not.toBeDisabled();

      // Late seeds update does not wipe user removal
      rerender(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={[...seeds]}
          draftScenes={draftScenes}
          uncuratedSceneIds={['scene-1', 'scene-2', 'scene-3']}
          autoManagedBridgeIds={['scene-2']}
          creditedPreFlightTokens={1}
          onConfirm={onConfirm}
          onCancel={vi.fn()}
        />
      );
      expect(screen.getByTestId('validation-scope-update-banner')).toBeInTheDocument();

      // Confirm passes surviving seeds and removed keys
      fireEvent.click(screen.getByTestId('validation-confirm-button'));
      expect(onConfirm).toHaveBeenCalledTimes(1);
      const [submittedSeeds, submittedRemoved] = onConfirm.mock.calls[0];
      expect(submittedSeeds.map((s: PreFlightSeed) => s.id)).toEqual(['afraid-to-die']);
      expect(submittedRemoved).toEqual(['banjax-brigade']);

      // Restore brings removed artist back
      fireEvent.click(screen.getByTestId('validation-restore-removed-btn'));
      expect(screen.queryByTestId('validation-scope-update-banner')).not.toBeInTheDocument();
      expect(screen.getByTestId('validation-remove-artist-btn')).toBeInTheDocument();
    });

    it('omits 1T credit wording when creditedPreFlightTokens === 0 (auto-refunded technical error) and shows safe floor when all artists removed', () => {
      const draftScenes = [
        makeDraftScene(0, ['Bad One']),
        makeDraftScene(1, ['Bad Two']),
      ];
      const seeds: PreFlightSeed[] = [
        { id: 'bad-one', query: 'Bad One', sceneId: 'scene-1', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Busy' },
        { id: 'bad-two', query: 'Bad Two', sceneId: 'scene-2', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Busy' },
      ];

      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={seeds}
          draftScenes={draftScenes}
          uncuratedSceneIds={['scene-1', 'scene-2']}
          creditedPreFlightTokens={0}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      // Remove first -> safe floor not hit yet, scope banner omits 1T credit
      const removeBtns = screen.getAllByTestId('validation-remove-artist-btn');
      fireEvent.click(removeBtns[0]);
      expect(screen.getByTestId('validation-scope-update-banner').textContent).toContain('5T total');
      expect(screen.getByTestId('validation-scope-update-banner').textContent).not.toContain('after 1T credit');

      // Remove second -> safe floor locks Confirm disabled
      fireEvent.click(screen.getByTestId('validation-remove-artist-btn'));
      expect(screen.getByTestId('validation-empty-removed-notice')).toBeInTheDocument();
      expect(screen.getByTestId('validation-confirm-button')).toBeDisabled();
    });

    it('routes Cancel, X, Backdrop click, and Escape through the inline Cancel Credit Guard when 1T credit is at risk', () => {
      const onCancel = vi.fn();
      const seeds: PreFlightSeed[] = [
        { id: 'afraid-to-die', query: 'Afraid To Die', sceneId: 'scene-1', predictedOrigin: 'UK', genre: 'Hardcore', isKnownCacheHit: false },
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-2', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found.' },
      ];

      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={seeds}
          creditedPreFlightTokens={1}
          onConfirm={vi.fn()}
          onCancel={onCancel}
        />
      );

      // 1. Cancel button opens guard instead of closing
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      const cancelGuard = screen.getByTestId('validation-cancel-guard-banner');
      expect(cancelGuard).toBeInTheDocument();
      expect(cancelGuard.className).toContain('bg-amber-500/10');
      expect(cancelGuard.className).toContain('border-amber-500/30');
      expect(cancelGuard.className).toContain('rounded-none');
      expect(cancelGuard.innerHTML).toContain('text-amber-400');
      expect(onCancel).not.toHaveBeenCalled();

      // Keep Editing clears guard
      fireEvent.click(screen.getByTestId('validation-keep-editing-btn'));
      expect(screen.queryByTestId('validation-cancel-guard-banner')).not.toBeInTheDocument();

      // 2. X button opens guard
      fireEvent.click(screen.getByLabelText('Close dialog'));
      expect(screen.getByTestId('validation-cancel-guard-banner')).toBeInTheDocument();
      expect(onCancel).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('validation-keep-editing-btn'));

      // 3. Backdrop click opens guard
      const backdrop = document.querySelector('[data-modal-backdrop="true"]') as HTMLElement;
      fireEvent.click(backdrop);
      expect(screen.getByTestId('validation-cancel-guard-banner')).toBeInTheDocument();
      expect(onCancel).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('validation-keep-editing-btn'));

      // 4. Escape key opens guard (cannot bypass!); second Escape closes guard cleanly without calling onCancel
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.getByTestId('validation-cancel-guard-banner')).toBeInTheDocument();
      expect(onCancel).not.toHaveBeenCalled();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByTestId('validation-cancel-guard-banner')).not.toBeInTheDocument();
      expect(onCancel).not.toHaveBeenCalled();

      // 5. Remove auto-clears guard
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.getByTestId('validation-cancel-guard-banner')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('validation-remove-artist-btn'));
      expect(screen.queryByTestId('validation-cancel-guard-banner')).not.toBeInTheDocument();

      // Restore and verify Cancel Anyway exits
      fireEvent.click(screen.getByTestId('validation-restore-removed-btn'));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(screen.getByTestId('validation-cancel-anyway-btn'));
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('bypasses Cancel Guard immediately when creditedPreFlightTokens === 0 or isAdmin === true', () => {
      const onCancel1 = vi.fn();
      const seeds: PreFlightSeed[] = [
        { id: 'afraid-to-die', query: 'Afraid To Die', sceneId: 'scene-1', predictedOrigin: 'UK', isKnownCacheHit: false },
        { id: 'banjax-brigade', query: 'Banjax Brigade', sceneId: 'scene-2', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Busy' },
      ];

      const { unmount } = render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={seeds}
          creditedPreFlightTokens={0}
          onConfirm={vi.fn()}
          onCancel={onCancel1}
        />
      );
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onCancel1).toHaveBeenCalledTimes(1);
      unmount();

      const onCancel2 = vi.fn();
      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={seeds}
          isAdmin={true}
          creditedPreFlightTokens={1}
          onConfirm={vi.fn()}
          onCancel={onCancel2}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onCancel2).toHaveBeenCalledTimes(1);
    });
  });

  describe('4. /design Parity (DesignSystem.tsx)', () => {
    it('exposes all 7 interactive Confirm Your Artists tabs, leaves Variant 6 untouched, and keeps zero em-dashes in dialogs', () => {
      const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf-8');
      const dialogsStart = dsSrc.indexOf('<section id="dialogs">');
      const dialogsEnd = dsSrc.indexOf('<section id="docs-navigation"');
      const dialogsSection = dsSrc.slice(dialogsStart, dialogsEnd);

      expect(dialogsSection).toContain('design-system-validation-modal-preview');
      expect(dialogsSection).toContain('design-system-failure-modal-preview');
      expect(dsSrc).toContain('design-system-soft-destructive-specimen');
      expect(dsSrc).toContain('border-red-500/50 bg-red-500/10 text-red-400');
      for (const tab of [
        'ds-validation-tab-${mode}',
        "'verified', 'escape', 'collision', 'unverified', 'technical', 'scope_updated', 'cancel_guard'",
        'Technical Error',
        'Scope Updated',
        'Cancel Guard',
      ]) {
        expect(dialogsSection).toContain(tab);
      }
      expect(dialogsSection).not.toContain('\u2014');
    });
  });

  describe('5. Phase 1B: Remove Recovery Idempotency, Direct Hit Routing & ETA Recomputation', () => {
    it('keeps surviving seeds intact across double-remap and preserves Escape Hatch edits on surviving scenes', () => {
      const allTargetScenes = [
        makeDraftScene(0, ['Angine de Poitrine']),
        makeDraftScene(1, ['Angine de Poitrine', 'Radiohead'], { customName: 'Bridge Scene' }),
        makeDraftScene(2, ['Radiohead']),
      ];
      const initialSeeds: PreFlightSeed[] = [
        {
          id: 'angine-de-poitrine',
          query: 'Angine de Poitrine',
          sceneId: 'scene-1',
          sceneLabel: 'Scene 1',
          predictedOrigin: '',
          isKnownCacheHit: false,
          verificationError: "Couldn't verify \"Angine de Poitrine\".",
        },
        {
          id: 'angine-de-poitrine',
          query: 'Angine de Poitrine',
          sceneId: 'scene-2',
          sceneLabel: 'Scene 2 • Bridge Scene',
          predictedOrigin: '',
          isKnownCacheHit: false,
          verificationError: "Couldn't verify \"Angine de Poitrine\".",
        },
        {
          id: 'radiohead',
          query: 'Radiohead',
          sceneId: 'scene-2',
          sceneLabel: 'Scene 2 • Bridge Scene',
          predictedOrigin: 'Abingdon, United Kingdom',
          genre: 'Alternative Rock',
          isKnownCacheHit: true,
          isTopologyHit: true,
          candidateId: 'radiohead-gb',
        },
        {
          id: 'radiohead',
          query: 'Radiohead',
          sceneId: 'scene-3',
          sceneLabel: 'Scene 3',
          predictedOrigin: 'Oxfordshire, United Kingdom',
          genre: 'Art Rock',
          isKnownCacheHit: true,
          isTopologyHit: true,
          isCorrected: true,
          correctedQuery: 'Radiohead',
          candidateId: 'radiohead-gb',
        },
      ];

      // Pass 1 (inside ConsolidatedValidationModal)
      const pass1 = recomputePreFlightDraftAfterSeedRemoval({
        allTargetScenes,
        uncuratedSceneIds: ['scene-1', 'scene-2', 'scene-3'],
        removedSeedKeys: ['angine-de-poitrine'],
        autoManagedBridgeIds: ['scene-2'],
        preFlightSeeds: initialSeeds,
      });
      expect(pass1.survivingSeeds).toHaveLength(1);
      expect(pass1.survivingSeeds[0].sceneId).toBe('scene-1');
      expect(pass1.survivingSeeds[0].originalSceneId).toBe('scene-3');
      expect(pass1.survivingSeeds[0].predictedOrigin).toBe('Oxfordshire, United Kingdom');
      expect(pass1.survivingSeeds[0].isTopologyHit).toBe(true);

      // Pass 2 (inside App.tsx using already-remapped seeds against original un-pruned scenes)
      const pass2 = recomputePreFlightDraftAfterSeedRemoval({
        allTargetScenes,
        uncuratedSceneIds: ['scene-1', 'scene-2', 'scene-3'],
        removedSeedKeys: ['angine-de-poitrine'],
        autoManagedBridgeIds: ['scene-2'],
        preFlightSeeds: pass1.survivingSeeds,
      });
      expect(pass2.survivingSeeds).toHaveLength(1);
      expect(pass2.survivingSeeds[0].id).toBe('radiohead');
      expect(pass2.survivingSeeds[0].sceneId).toBe('scene-1');
      expect(pass2.survivingSeeds[0].originalSceneId).toBe('scene-3');
      expect(pass2.survivingSeeds[0].candidateId).toBe('radiohead-gb');
      expect(pass2.survivingSeeds[0].predictedOrigin).toBe('Oxfordshire, United Kingdom');
      expect(pass2.survivingSeeds[0].correctedQuery).toBe('Radiohead');
      expect(pass2.survivingSeeds[0].isTopologyHit).toBe(true);

      // Safety net even if caller omits originalSceneId
      const withoutOrig = pass1.survivingSeeds.map(({ originalSceneId: _drop, ...rest }) => rest);
      const pass2Fallback = recomputePreFlightDraftAfterSeedRemoval({
        allTargetScenes,
        uncuratedSceneIds: ['scene-1', 'scene-2', 'scene-3'],
        removedSeedKeys: ['angine-de-poitrine'],
        autoManagedBridgeIds: ['scene-2'],
        preFlightSeeds: withoutOrig,
      });
      expect(pass2Fallback.survivingSeeds).toHaveLength(1);
      expect(pass2Fallback.survivingSeeds[0].id).toBe('radiohead');
      expect(pass2Fallback.survivingSeeds[0].sceneId).toBe('scene-1');
    });

    it('recomputes routing flags after Remove collapses to 1 cached Direct Hit vs 1 uncached vs >=2 scenes', () => {
      // 1 surviving cached scene -> Direct Hit TOPOLOGY_HIT (routes to authorizeDirectHitCallable, NOT HARD GUARD)
      const cachedCollapse = resolvePostRemovalRoutingState({
        survivingUncuratedScenes: [makeDraftScene(0, ['Radiohead'])],
        targetSceneId: 'scene-1',
        survivingSeeds: [
          {
            id: 'radiohead',
            sceneId: 'scene-1',
            candidateId: 'radiohead-gb',
            isKnownCacheHit: true,
            isTopologyHit: true,
          },
        ],
        activeDiscoveryFilters: {},
      });
      expect(cachedCollapse.isBatchMultiScene).toBe(false);
      expect(cachedCollapse.isLiveSynthesis).toBe(false);
      expect(cachedCollapse.routingDecision).toBe('TOPOLOGY_HIT');

      // 1 surviving uncached scene -> MISS (routes to executeCurationPipeline -4T remainder)
      const uncachedCollapse = resolvePostRemovalRoutingState({
        survivingUncuratedScenes: [makeDraftScene(0, ['Banjax'])],
        targetSceneId: 'scene-1',
        survivingSeeds: [
          {
            id: 'banjax',
            sceneId: 'scene-1',
            isKnownCacheHit: false,
            isTopologyHit: false,
          },
        ],
        activeDiscoveryFilters: {},
      });
      expect(uncachedCollapse.isBatchMultiScene).toBe(false);
      expect(uncachedCollapse.isLiveSynthesis).toBe(false);
      expect(uncachedCollapse.routingDecision).toBe('MISS');

      // >= 2 surviving scenes -> batch multi-scene LIVE_SYNTHESIS
      const multiSurviving = resolvePostRemovalRoutingState({
        survivingUncuratedScenes: [makeDraftScene(0, ['Radiohead']), makeDraftScene(1, ['Blur'])],
        targetSceneId: 'scene-1',
        survivingSeeds: [
          { id: 'radiohead', sceneId: 'scene-1', isKnownCacheHit: true, isTopologyHit: true },
          { id: 'blur', sceneId: 'scene-2', isKnownCacheHit: true, isTopologyHit: true },
        ],
        activeDiscoveryFilters: {},
      });
      expect(multiSurviving.isBatchMultiScene).toBe(true);
      expect(multiSurviving.isLiveSynthesis).toBe(true);
      expect(multiSurviving.routingDecision).toBe('LIVE_SYNTHESIS');

      const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf-8');
      expect(appSrc).toContain('resolvePostRemovalRoutingState({');
      expect(appSrc).toContain('silentCacheDocsBySearchId');
      expect(appSrc).toContain('let isLiveSynthesis =');
      expect(appSrc).toContain('let routingDecision =');
    });

    it('flips ConsolidatedValidationModal ETA from deep (~6-10 minutes) to instant (Ready in a few seconds) or partial (~1-2 minutes) immediately after Remove', () => {
      const onConfirm = vi.fn();
      const draftScenes = [
        makeDraftScene(0, ['Angine de Poitrine']),
        makeDraftScene(1, ['Angine de Poitrine', 'Radiohead'], { customName: 'Bridge Scene' }),
        makeDraftScene(2, ['Radiohead']),
      ];
      const seeds: PreFlightSeed[] = [
        {
          id: 'angine-de-poitrine',
          query: 'Angine de Poitrine',
          sceneId: 'scene-1',
          sceneLabel: 'Scene 1',
          predictedOrigin: '',
          isKnownCacheHit: false,
          verificationError: "Couldn't verify \"Angine de Poitrine\".",
        },
        {
          id: 'angine-de-poitrine',
          query: 'Angine de Poitrine',
          sceneId: 'scene-2',
          sceneLabel: 'Scene 2 • Bridge Scene',
          predictedOrigin: '',
          isKnownCacheHit: false,
          verificationError: "Couldn't verify \"Angine de Poitrine\".",
        },
        {
          id: 'radiohead',
          query: 'Radiohead',
          sceneId: 'scene-2',
          sceneLabel: 'Scene 2 • Bridge Scene',
          predictedOrigin: 'Abingdon, United Kingdom',
          genre: 'Alternative Rock',
          isKnownCacheHit: true,
          isTopologyHit: true,
        },
        {
          id: 'radiohead',
          query: 'Radiohead',
          sceneId: 'scene-3',
          sceneLabel: 'Scene 3',
          predictedOrigin: 'Abingdon, United Kingdom',
          genre: 'Alternative Rock',
          isKnownCacheHit: true,
          isTopologyHit: true,
        },
      ];

      const { unmount } = render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={seeds}
          draftScenes={draftScenes}
          uncuratedSceneIds={['scene-1', 'scene-2', 'scene-3']}
          autoManagedBridgeIds={['scene-2']}
          creditedPreFlightTokens={1}
          expectedSpeed="deep"
          uncachedScenesCount={2}
          onConfirm={onConfirm}
          onCancel={vi.fn()}
        />
      );

      expect(screen.getByTestId('curation-time-estimate').textContent).toContain(
        '~6–10 minutes (2 scenes queued, safe to leave tab)'
      );

      fireEvent.click(screen.getByTestId('validation-remove-artist-btn'));
      expect(screen.getByTestId('curation-time-estimate').textContent).toContain('Ready in a few seconds');
      expect(screen.getByTestId('curation-time-estimate').textContent).not.toContain('~3–5 minutes');

      fireEvent.click(screen.getByTestId('validation-confirm-button'));
      expect(onConfirm).toHaveBeenCalledTimes(1);
      const [submittedSeeds, submittedRemoved] = onConfirm.mock.calls[0];
      expect(submittedSeeds).toHaveLength(1);
      expect(submittedSeeds[0]).toMatchObject({
        id: 'radiohead',
        sceneId: 'scene-1',
        originalSceneId: 'scene-3',
        isTopologyHit: true,
      });
      expect(submittedRemoved).toEqual(['angine-de-poitrine']);
      unmount();

      // 2 surviving all-cached scenes -> flips to partial (~1–2 minutes)
      const allCachedThreeScenes = [
        makeDraftScene(0, ['Angine de Poitrine']),
        makeDraftScene(1, ['Radiohead']),
        makeDraftScene(2, ['Blur']),
      ];
      const allCachedSeeds: PreFlightSeed[] = [
        { id: 'angine-de-poitrine', query: 'Angine de Poitrine', sceneId: 'scene-1', predictedOrigin: '', isKnownCacheHit: false, verificationError: 'Not found' },
        { id: 'radiohead', query: 'Radiohead', sceneId: 'scene-2', predictedOrigin: 'UK', isKnownCacheHit: true, isTopologyHit: true },
        { id: 'blur', query: 'Blur', sceneId: 'scene-3', predictedOrigin: 'UK', isKnownCacheHit: true, isTopologyHit: true },
      ];
      render(
        <ConsolidatedValidationModal
          isOpen={true}
          seeds={allCachedSeeds}
          draftScenes={allCachedThreeScenes}
          uncuratedSceneIds={['scene-1', 'scene-2', 'scene-3']}
          creditedPreFlightTokens={1}
          expectedSpeed="deep"
          uncachedScenesCount={1}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );
      expect(screen.getByTestId('curation-time-estimate').textContent).toContain('~3–5 minutes');
      fireEvent.click(screen.getByTestId('validation-remove-artist-btn'));
      expect(screen.getByTestId('curation-time-estimate').textContent).toContain('~1–2 minutes');
    });
  });
});
