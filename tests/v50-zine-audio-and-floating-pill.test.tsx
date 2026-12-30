import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';

const mockGetDownloadURL = vi.fn();
const mockStorageRef = vi.fn((_storage: any, storagePath: string) => ({ fullPath: storagePath }));
const mockHttpsCallable = vi.fn();

vi.mock('firebase/storage', () => ({
  getStorage: vi.fn(() => ({})),
  ref: (s: any, p: string) => mockStorageRef(s, p),
  getDownloadURL: (r: any) => mockGetDownloadURL(r),
}));

vi.mock('firebase/functions', () => ({
  httpsCallable: (...args: any[]) => mockHttpsCallable(...args),
}));

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
  storage: { name: 'mock-bucket' },
  appCheck: null,
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  getDocs: vi.fn().mockResolvedValue({ docs: [], forEach: () => {} }),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => ({}) }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  serverTimestamp: vi.fn(() => ({ _methodName: 'serverTimestamp' })),
  query: vi.fn((r) => r),
  orderBy: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000) }),
    now: () => ({ toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000) }),
  },
}));

import { AudioPreviewPlayer, audioController, stopGlobalAudio, MAX_PREVIEW_SKIP_LOOKAHEAD } from '../components/AudioPreviewPlayer';
import { FloatingAudioPill } from '../components/FloatingAudioPill';
import {
  NodeDetailsCard,
  ZineChapterListenButton,
  buildZineAudioChapters,
  shouldStepPreviewArtistSilently,
} from '../components/DetailsPanel';
import {
  clearZineAudioSessionCacheForTests,
  computeChapterAudioKey,
  resolveZineChapterAudio,
} from '../services/zineAudioService';
import { StyleGuidePage } from '../components/DesignSystem';
import { Spinner } from '../components/Icons';
import {
  UsageAnalyticsPage,
  TelemetryOverviewCards,
  computeAggregateMetrics,
} from '../components/UsageAnalyticsPage';
import { ADMIN_EMAIL, ADMIN_UID } from '../shared/tokenEconomy';
import { getDocs as mockGetDocsFn } from 'firebase/firestore';
import { translateAudioNarrationError } from '../services/errorTranslationLayer';

describe('V50: Zine Editorial Audio Narration & Unified Floating Audio Pill', () => {
  const createdAudioInstances: HTMLAudioElement[] = [];
  const origAudio = global.Audio;
  const origMatchMedia = window.matchMedia;
  const origResizeObserver = global.ResizeObserver;

  beforeEach(() => {
    vi.clearAllMocks();
    clearZineAudioSessionCacheForTests();
    stopGlobalAudio();
    createdAudioInstances.length = 0;

    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as any;

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((q: string) => ({
        matches: false,
        media: q,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: any) {
      Object.defineProperty(this, 'paused', { value: false, configurable: true });
      this.dispatchEvent(new Event('play'));
    });
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: any) {
      Object.defineProperty(this, 'paused', { value: true, configurable: true });
      this.dispatchEvent(new Event('pause'));
    });

    const BaseAudio = origAudio;
    // Track created Audio instances so tests can simulate timeupdate/ended events
    (global as any).Audio = function MockTrackedAudio(src?: string) {
      const el = new BaseAudio(src);
      Object.defineProperty(el, 'duration', { value: 60, configurable: true, writable: true });
      createdAudioInstances.push(el);
      return el;
    };
  });

  afterEach(() => {
    stopGlobalAudio();
    clearZineAudioSessionCacheForTests();
    document.documentElement.style.setProperty('--zcene-audio-pill-offset', '0px');
    (global as any).Audio = origAudio;
    global.ResizeObserver = origResizeObserver;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: origMatchMedia,
    });
    vi.restoreAllMocks();
  });

  describe('GlobalAudioController Mutual Exclusion & Auto-Advance', () => {
    it('pauses active narration with a resume bookmark when a 30s preview starts, and resumes cleanly', async () => {
      mockGetDownloadURL.mockResolvedValue('https://storage.example.com/ch1.mp3');

      await act(async () => {
        await audioController.playNarrationQueue({
          projectId: 'proj-1',
          zceneTitle: '90s Midwest Emo',
          chapters: [
            {
              id: 'overarching',
              sectionKey: 'overarching',
              label: undefined as any,
              chapterLabel: 'Overarching Zine',
              rawMarkdown:
                'Overarching synthesis tracing **Sunny Day Real Estate** and **Mineral** across independent underground networks.',
            },
            {
              id: 'scene-1',
              sectionKey: 'scene-1',
              label: undefined as any,
              chapterLabel: 'Scene 1: Pacific Northwest',
              rawMarkdown:
                'Seattle clubs and **Sub Pop** records shaped the quiet-loud blueprint of early emo.',
            },
          ] as any,
          isAuthenticated: true,
        });
      });

      const narrationEl = createdAudioInstances[0];
      Object.defineProperty(narrationEl, 'currentTime', { value: 14.5, configurable: true, writable: true });

      expect(audioController.getUnifiedState().mode).toBe('narration');
      expect(audioController.getUnifiedState().hasNextChapter).toBe(true);

      // Starting a 30s preview pauses narration and saves bookmark
      act(() => {
        audioController.play('artist-1', 'https://audio-ssl.itunes.apple.com/preview.m4a', undefined, 'Seven', {
          artistName: 'Sunny Day Real Estate',
          artworkUrl: 'https://img.example.com/cover.jpg',
        });
      });

      const afterPreview = audioController.getUnifiedState();
      expect(afterPreview.mode).toBe('preview');
      expect(afterPreview.primaryLabel).toBe('Seven');
      expect(afterPreview.secondaryLabel).toBe('Sunny Day Real Estate');
      expect(afterPreview.artworkUrl).toBe('https://img.example.com/cover.jpg');
      expect(afterPreview.pausedNarrationBookmark?.currentTime).toBe(14.5);
      expect(afterPreview.pausedNarrationBookmark?.chapterIndex).toBe(0);

      // Resuming narration stops the preview cleanly and restores timestamp
      await act(async () => {
        const resumed = await audioController.resumePausedNarration();
        expect(resumed).toBe(true);
      });
      const resumedState = audioController.getUnifiedState();
      expect(resumedState.mode).toBe('narration');
      expect(resumedState.trackId).toBeNull();
      expect(resumedState.activeChapterId).toBe('overarching');
    });

    it('auto-advances across narration chapters on ended and stops on beforeprint', async () => {
      mockGetDownloadURL
        .mockResolvedValueOnce('https://storage.example.com/ch1.mp3')
        .mockResolvedValueOnce('https://storage.example.com/ch2.mp3');

      await act(async () => {
        await audioController.playNarrationQueue({
          projectId: 'proj-2',
          zceneTitle: 'Test Zine',
          chapters: [
            {
              id: 'overarching',
              sectionKey: 'overarching',
              chapterLabel: 'Overarching Zine',
              rawMarkdown:
                'First chapter essay exploring the roots of independent underground guitar music.',
            },
            {
              id: 'scene-1',
              sectionKey: 'scene-1',
              chapterLabel: 'Scene 1: Roots',
              rawMarkdown:
                'Second chapter essay exploring the touring circuits that followed in the late nineties.',
            },
          ],
          isAuthenticated: true,
        });
      });

      expect(audioController.getUnifiedState().activeChapterId).toBe('overarching');

      await act(async () => {
        createdAudioInstances[0].dispatchEvent(new Event('ended'));
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(audioController.getUnifiedState().activeChapterId).toBe('scene-1');
      });

      // Print lifecycle clears playback and hides pill
      act(() => {
        window.dispatchEvent(new Event('beforeprint'));
      });
      expect(audioController.getUnifiedState().mode).toBe('idle');
      expect(audioController.getUnifiedState().isVisible).toBe(false);
    });

    it('pauses active Zine narration on outbound YouTube and Bandcamp clicks with one-tap resume, keeps playing on Official Website, and stops on beforeprint', async () => {
      mockGetDownloadURL.mockResolvedValueOnce('https://storage.example.com/ch1.mp3');

      const controllerPauseSpy = vi.spyOn(audioController, 'pause');
      const controllerStopSpy = vi.spyOn(audioController, 'stop');

      try {
        render(
          <div>
            <NodeDetailsCard
              node={{ id: 'static-dress-gb', type: 'artist', label: 'Static Dress' } as any}
              details={{
                summary: 'A cool band.',
                details: { artist: 'Static Dress' },
                links: [],
              } as any}
              isLoading={false}
              isGlobalLoading={false}
              graphData={{ nodes: [], links: [] } as any}
              libraryArtists={[]}
              seedArtists={[]}
              onAddArtist={() => {}}
              isSmallScreen={false}
              onClose={() => {}}
              onNodeClick={() => {}}
              onNavigate={() => {}}
              chatHistory={[]}
              onSendMessage={() => {}}
              isChatLoading={false}
              chatMode="instant"
              onChatModeChange={() => {}}
              liveMessageCount={0}
              isInStack={false}
              onToggleStack={() => {}}
              stack={[]}
            />
            <FloatingAudioPill isSmallScreen={false} isMobileWorkspace={false} isMobileZineOpen={false} />
          </div>
        );

        const youtubeLink = (await screen.findByText('YouTube')).closest('a')!;
        const bandcampLink = (await screen.findByText('Bandcamp')).closest('a')!;
        const officialLink = (await screen.findByText('Official Website')).closest('a')!;

        await act(async () => {
          await audioController.playNarrationQueue({
            projectId: 'proj-outbound-links',
            zceneTitle: 'Static Dress',
            isAuthenticated: true,
            chapters: [
              {
                id: 'overarching',
                sectionKey: 'overarching',
                chapterLabel: 'Overarching Zine',
                rawMarkdown:
                  'First chapter essay exploring the roots of independent underground guitar music and regional touring.',
              },
            ],
          });
          audioController.seek(24);
        });

        expect(audioController.getUnifiedState().mode).toBe('narration');
        expect(audioController.getUnifiedState().isVisible).toBe(true);
        expect(audioController.getUnifiedState().isPlaying).toBe(true);
        expect(audioController.getUnifiedState().currentTime).toBe(24);
        expect(screen.getByLabelText('Pause audio')).toBeInTheDocument();

        // YouTube pauses narration and preserves pill and timestamp for one-tap resume
        controllerPauseSpy.mockClear();
        controllerStopSpy.mockClear();
        act(() => {
          fireEvent.click(youtubeLink);
        });
        expect(controllerPauseSpy).toHaveBeenCalledTimes(1);
        expect(controllerStopSpy).not.toHaveBeenCalled();
        expect(audioController.getUnifiedState().mode).toBe('narration');
        expect(audioController.getUnifiedState().isVisible).toBe(true);
        expect(audioController.getUnifiedState().isPlaying).toBe(false);
        expect(audioController.getUnifiedState().currentTime).toBe(24);
        expect(screen.getByLabelText('Play audio')).toBeInTheDocument();

        await act(async () => {
          fireEvent.click(screen.getByLabelText('Play audio'));
          await Promise.resolve();
        });
        expect(audioController.getUnifiedState().isPlaying).toBe(true);
        expect(audioController.getUnifiedState().currentTime).toBe(24);

        // Bandcamp pauses narration and preserves pill and timestamp for one-tap resume
        controllerPauseSpy.mockClear();
        controllerStopSpy.mockClear();
        act(() => {
          fireEvent.click(bandcampLink);
        });
        expect(controllerPauseSpy).toHaveBeenCalledTimes(1);
        expect(controllerStopSpy).not.toHaveBeenCalled();
        expect(audioController.getUnifiedState().mode).toBe('narration');
        expect(audioController.getUnifiedState().isVisible).toBe(true);
        expect(audioController.getUnifiedState().isPlaying).toBe(false);
        expect(audioController.getUnifiedState().currentTime).toBe(24);
        expect(screen.getByLabelText('Play audio')).toBeInTheDocument();

        await act(async () => {
          fireEvent.click(screen.getByLabelText('Play audio'));
          await Promise.resolve();
        });
        expect(audioController.getUnifiedState().isPlaying).toBe(true);
        expect(audioController.getUnifiedState().currentTime).toBe(24);

        // Official Website leaves narration playing untouched
        controllerPauseSpy.mockClear();
        controllerStopSpy.mockClear();
        act(() => {
          fireEvent.click(officialLink);
        });
        expect(controllerPauseSpy).not.toHaveBeenCalled();
        expect(controllerStopSpy).not.toHaveBeenCalled();
        expect(audioController.getUnifiedState().isPlaying).toBe(true);
        expect(audioController.getUnifiedState().isVisible).toBe(true);
        expect(audioController.getUnifiedState().currentTime).toBe(24);

        // Native beforeprint still stops narration and dismisses the pill
        act(() => {
          window.dispatchEvent(new Event('beforeprint'));
        });
        expect(audioController.getUnifiedState().mode).toBe('idle');
        expect(audioController.getUnifiedState().isVisible).toBe(false);
        expect(screen.queryByTestId('floating-audio-pill')).toBeNull();
      } finally {
        controllerPauseSpy.mockRestore();
        controllerStopSpy.mockRestore();
      }
    });
  });

  describe('FloatingAudioPill UI, Typography & Safe-Zone Offsets', () => {
    it('stays invisible at rest and sets mobile workspace offset only when visible', () => {
      const { queryByTestId } = render(
        <FloatingAudioPill isSmallScreen={true} isMobileWorkspace={true} isMobileZineOpen={false} />
      );
      expect(queryByTestId('floating-audio-pill')).toBeNull();
      expect(document.documentElement.style.getPropertyValue('--zcene-audio-pill-offset')).toBe('0px');

      act(() => {
        audioController.play('track-1', 'https://audio-ssl.itunes.apple.com/t1.m4a', undefined, 'Siberian Breaks', {
          artistName: 'MGMT',
          artworkUrl: 'https://img.example.com/mgmt.jpg',
        });
      });

      const pill = screen.getByTestId('floating-audio-pill');
      expect(pill).toBeInTheDocument();
      expect(pill.className).toContain('z-[1060]');
      expect(pill.className).toContain('print:hidden');
      expect(pill.className).not.toContain('text-[11px]');
      expect(screen.getByTestId('floating-audio-artwork')).toHaveAttribute('src', 'https://img.example.com/mgmt.jpg');
      expect(screen.queryByTestId('floating-audio-next-chapter')).toBeNull();
      expect(document.documentElement.style.getPropertyValue('--zcene-audio-pill-offset')).toBe('64px');

      // Governed typography + touch halos
      expect(screen.getByTestId('floating-audio-primary-label').className).toContain('text-xs');
      expect(screen.getByTestId('floating-audio-secondary-label').className).toContain('text-[10px]');
      expect(screen.getByTestId('floating-audio-play-pause').className).toContain("before:inset-[-4px]");
      expect(screen.getByTestId('floating-audio-dismiss').className).toContain("before:inset-[-4px]");

      // Dismiss stops audio and resets offset
      fireEvent.click(screen.getByTestId('floating-audio-dismiss'));
      expect(queryByTestId('floating-audio-pill')).toBeNull();
      expect(document.documentElement.style.getPropertyValue('--zcene-audio-pill-offset')).toBe('0px');
    });

    it('keeps FloatingAudioPill synced when playback starts from a Map Snippet thumbnail', async () => {
      render(
        <div>
          <AudioPreviewPlayer
            variant="snippet"
            nodeId="snippet-sync-artist-us"
            artistName="Fela Kuti"
            artworkUrl="https://img.example.com/fela.jpg"
            previewUrl="https://audio-ssl.itunes.apple.com/gentleman.m4a"
            previewTrackName="Gentleman"
            previewCollectionId={6001}
            heroCollectionId={6001}
            itunesArtistId={5001}
          />
          <FloatingAudioPill isSmallScreen={false} isMobileWorkspace={false} isMobileZineOpen={false} />
        </div>
      );

      expect(screen.queryByTestId('floating-audio-pill')).toBeNull();
      await act(async () => {
        screen.getByTestId('snippet-audio-preview-btn').click();
      });

      expect(screen.getByTestId('floating-audio-primary-label')).toHaveTextContent('Gentleman');
      expect(screen.getByTestId('floating-audio-secondary-label')).toHaveTextContent('Fela Kuti');
      expect(screen.getByTestId('floating-audio-artwork')).toHaveAttribute('src', 'https://img.example.com/fela.jpg');

      fireEvent.click(screen.getByTestId('floating-audio-play-pause'));
      expect(screen.getByTestId('snippet-audio-preview-btn')).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(screen.getByTestId('floating-audio-dismiss'));
      expect(screen.queryByTestId('floating-audio-pill')).toBeNull();
    });

    it('renders Brand Yellow icon and Next Chapter skip button on multi-chapter Zine narration', async () => {
      mockGetDownloadURL.mockResolvedValue('https://storage.example.com/narration.mp3');

      render(
        <FloatingAudioPill isSmallScreen={true} isMobileWorkspace={false} isMobileZineOpen={true} />
      );

      await act(async () => {
        await audioController.playNarrationQueue({
          projectId: 'proj-nav',
          zceneTitle: '90s DIY Underground',
          chapters: [
            {
              id: 'overarching',
              sectionKey: 'overarching',
              chapterLabel: 'Overarching Zine',
              rawMarkdown: 'Overarching chapter editorial body for multi-chapter narration playback test.',
            },
            {
              id: 'scene-1',
              sectionKey: 'scene-1',
              chapterLabel: 'Scene 1: Midwest',
              rawMarkdown: 'Scene chapter editorial body for multi-chapter narration playback test.',
            },
          ],
          isAuthenticated: true,
        });
      });

      const pill = screen.getByTestId('floating-audio-pill');
      expect(pill.className).toContain('5.25rem');
      expect(screen.getByTestId('floating-audio-narration-icon')).toBeInTheDocument();
      expect(screen.getByTestId('floating-audio-next-chapter')).toBeInTheDocument();
      expect(screen.getByTestId('floating-audio-next-chapter').className).toContain('before:inset-[-4px]');
    });
  });

  describe('Storage-First Resolution & Guest Guardrails', () => {
    it('lets guests play cached chapters directly from Storage and blocks cold synthesis on miss', async () => {
      const sampleText =
        'Curated editorial essay about post-punk record labels and independent distribution networks.';
      const key = await computeChapterAudioKey(sampleText);

      // 1. Cache miss for guest -> never invokes Cloud Function
      mockGetDownloadURL.mockRejectedValueOnce({ code: 'storage/object-not-found' });
      const missResult = await resolveZineChapterAudio({
        rawMarkdown: sampleText,
        isAuthenticated: false,
      });
      expect(missResult).toEqual({
        status: 'guest_uncached',
        hash: key.hash,
        voiceId: key.voiceId,
      });
      expect(mockHttpsCallable).not.toHaveBeenCalled();

      // 2. Cache hit for guest -> streams directly from Storage at $0.00
      mockGetDownloadURL.mockResolvedValueOnce('https://storage.example.com/cached-guest.mp3');
      const hitResult = await resolveZineChapterAudio({
        rawMarkdown: sampleText,
        isAuthenticated: false,
      });
      expect(hitResult).toMatchObject({
        status: 'ready',
        audioUrl: 'https://storage.example.com/cached-guest.mp3',
        cached: true,
      });
      expect(mockHttpsCallable).not.toHaveBeenCalled();
    });

    it('invokes synthesizeZineAudio for signed-in user on cache miss and forwards projectId/shareId', async () => {
      const sampleText =
        'Authenticated cold synthesis editorial essay covering early nineties shoegaze studios.';
      mockGetDownloadURL.mockRejectedValueOnce({ code: 'storage/object-not-found' });
      const callableFn = vi.fn().mockResolvedValue({
        data: {
          audioUrl: 'https://storage.example.com/synthesized.mp3',
          hash: 'a'.repeat(64),
          voiceId: 'en-US-Chirp3-HD-Charon',
          cached: false,
          byteLength: 4096,
        },
      });
      mockHttpsCallable.mockReturnValue(callableFn);

      const res = await resolveZineChapterAudio({
        rawMarkdown: sampleText,
        isAuthenticated: true,
        projectId: 'proj-123',
      });
      expect(res.status).toBe('ready');
      if (res.status === 'ready') {
        expect(res.audioUrl).toBe('https://storage.example.com/synthesized.mp3');
        expect(res.cached).toBe(false);
      }
      expect(mockHttpsCallable).toHaveBeenCalledTimes(1);
      expect(callableFn).toHaveBeenCalledWith(
        expect.objectContaining({
          voiceId: 'en-US-Chirp3-HD-Charon',
          projectId: 'proj-123',
        })
      );
    });
  });

  describe('Zine Chapter Queue, Personal Note Exclusion & Design System Parity', () => {
    it('excludes Personal Notes and custom scene titles from narration text and renders rounded-xl chapter button', () => {
      const scenes: any[] = [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          customName: 'My Custom Title',
          zineIntro: 'This personal dedication note must NEVER be narrated.',
          synthesisRationale: 'Curated essay paragraph for scene one covering underground bands and labels.',
          graphData: { nodes: [] },
        },
        {
          sceneId: 'scene-2',
          sceneIndex: 1,
          customName: 'Second Scene',
          zineIntro: 'Another editable personal note excluded from audio cache hash.',
          synthesisRationale: 'Curated essay paragraph for scene two covering touring circuits and zines.',
          graphData: { nodes: [] },
        },
      ];

      const chapters = buildZineAudioChapters({
        scenes,
        sanitizedOverarchingRationale:
          'Master overarching synthesis connecting both scenes cleanly without editable personal notes.',
        sanitizedSingleRationale: '',
        activeSceneFilterKey: null,
        activeOverlapSceneKeys: null,
        isAllBridgesFilterActive: false,
        singleSceneTitle: 'Demo',
        getSceneChapterTitle: (s) => s.customName || 'Scene',
      });

      expect(chapters.map((c) => c.id)).toEqual(['overarching', 'scene-1', 'scene-2']);
      for (const ch of chapters) {
        expect(ch.rawMarkdown).not.toContain('NEVER be narrated');
        expect(ch.rawMarkdown).not.toContain('personal note excluded');
        expect(ch.rawMarkdown).not.toContain('My Custom Title');
      }

      render(
        <ZineChapterListenButton
          chapterId="scene-1"
          testId="zine-chapter-listen-scene-1"
          ariaLabel="Listen to Scene 1"
          isPlaying={false}
          isPaused={false}
          isLoading={false}
          onClick={() => {}}
        />
      );
      const btn = screen.getByTestId('zine-chapter-listen-scene-1');
      expect(btn.className).toContain('rounded-xl');
      expect(btn.className).toContain('h-7');
      expect(btn.className).toContain('px-2.5');
      expect(btn.className).toContain('before:inset-[-4px]');

      // Confirm sticky toolbar does not duplicate per-chapter Listen triggers
      const detailsSrc = fs.readFileSync(
        path.resolve(__dirname, '../components/DetailsPanel.tsx'),
        'utf8'
      );
      expect(detailsSrc).toContain('zine-chapter-listen-');
      expect(detailsSrc).not.toContain('zine-listen-btn');
      expect(detailsSrc).not.toContain('zine-listen-btn-mobile');
      expect(
        detailsSrc.match(/flex items-start md:items-center justify-between gap-4/g) || []
      ).toHaveLength(3);
      expect(
        detailsSrc.match(/min-w-0 flex-1 pt-1\.5 md:pt-0 print:pt-0/g) || []
      ).toHaveLength(3);
    });

    it('documents #audio, #magazine-view, and preserved Floating Audio Pill specimens in /design with zero em-dashes', () => {
      const { container } = render(
        <StyleGuidePage
          onNavigate={vi.fn()}
          onNavigateMenu={vi.fn()}
          isActive={true}
          profile={{ tokenBalance: 50 }}
          onUpdateProfile={vi.fn()}
          user={{ uid: 'u-admin', email: 'zcene.online@gmail.com' }}
          onLogoClick={vi.fn()}
          isSmallScreen={false}
          stackCount={0}
          isStackNew={false}
          onOpenStack={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isAdmin={true}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
          tokenBalance={50}
        />
      );

      const audioSection = screen.getByTestId('design-system-audio-section');
      expect(audioSection.id).toBe('audio');
      expect(audioSection.querySelectorAll('.print-preserve-surface').length).toBeGreaterThanOrEqual(2);
      expect(audioSection.textContent).toContain('Outbound YouTube and Bandcamp links pause playback');
      expect(audioSection.textContent).not.toContain('\u2014');
      expect(container.querySelector('#magazine-view')).not.toBeNull();

      // Confirm FloatingAudioPill source itself uses zero text-[11px] and zero literal em-dashes
      const pillSrc = fs.readFileSync(
        path.resolve(__dirname, '../components/FloatingAudioPill.tsx'),
        'utf8'
      );
      expect(pillSrc).not.toContain('text-[11px]');
      expect(pillSrc).not.toContain('\u2014');
    });

    it('sizes narration Spinner crisply (xs/sm primary) without altering default md Spinner', async () => {
      const { rerender } = render(<Spinner />);
      const defaultSpinner = screen.getByRole('status');
      expect(defaultSpinner.className).toContain('w-8');
      expect(defaultSpinner.className).toContain('h-8');
      expect(defaultSpinner.className).toContain('border-t-zinc-200');

      rerender(<Spinner size="xs" tone="primary" />);
      const xsSpinner = screen.getByRole('status');
      expect(xsSpinner.className).toContain('w-3.5');
      expect(xsSpinner.className).toContain('h-3.5');
      expect(xsSpinner.className).toContain('border-t-primary');
      expect(xsSpinner.className).not.toContain('w-8');

      rerender(
        <ZineChapterListenButton
          chapterId="scene-1"
          testId="zine-chapter-listen-loading"
          ariaLabel="Preparing Scene 1"
          isPlaying={false}
          isPaused={false}
          isLoading={true}
          onClick={() => {}}
        />
      );
      const chapterBtn = screen.getByTestId('zine-chapter-listen-loading');
      const chapterSpinner = chapterBtn.querySelector('[role="status"]');
      expect(chapterSpinner?.className).toContain('w-3.5');
      expect(chapterSpinner?.className).toContain('border-t-primary');
      expect(chapterSpinner?.className).not.toContain('w-8');

      // Pill loading state uses sm (16px) primary Spinner
      mockGetDownloadURL.mockImplementationOnce(() => new Promise(() => {}));
      rerender(
        <FloatingAudioPill isSmallScreen={false} isMobileWorkspace={false} isMobileZineOpen={false} />
      );
      act(() => {
        void audioController.playNarrationQueue({
          projectId: 'proj-spin',
          zceneTitle: 'Radiohead + Madball',
          chapters: [
            {
              id: 'scene-1',
              sectionKey: 'scene-1',
              chapterLabel: 'Scene 1 · Widescreen Alt Rock',
              rawMarkdown: 'A pending cold synthesis essay for testing the crisp spinner size in the floating audio pill.',
            },
          ],
          isAuthenticated: true,
        });
      });

      await waitFor(() => {
        const playBtn = screen.getByTestId('floating-audio-play-pause');
        const pillSpinner = playBtn.querySelector('[role="status"]');
        expect(pillSpinner).not.toBeNull();
        expect(pillSpinner?.className).toContain('w-4');
        expect(pillSpinner?.className).toContain('h-4');
        expect(pillSpinner?.className).toContain('border-t-primary');
        expect(pillSpinner?.className).not.toContain('w-8');
        expect(screen.getByTestId('floating-audio-secondary-label')).toHaveTextContent('Preparing audio...');
        const progressFill = screen.getByTestId('floating-audio-progress-fill');
        expect(progressFill).toHaveStyle({ width: '0%' });
        expect(progressFill.className).not.toContain('w-2/5');
        expect(progressFill.className).not.toContain('animate-pulse');
        expect(screen.getByTestId('floating-audio-progress-slider')).toHaveAttribute('aria-valuenow', '0');
      });

      // Verify no stale progress leaks when switching from a mid-playback chapter to a loading chapter
      mockGetDownloadURL
        .mockResolvedValueOnce('https://storage.example.com/ch-mid.mp3')
        .mockImplementationOnce(() => new Promise(() => {}));
      await act(async () => {
        await audioController.playNarrationQueue({
          projectId: 'proj-switch',
          zceneTitle: 'Madball',
          chapters: [
            {
              id: 'scene-1',
              sectionKey: 'scene-1',
              chapterLabel: 'Scene 1 · NYHC Crossover',
              rawMarkdown: 'First chapter editorial essay for mid-playback chapter switch reset test.',
            },
            {
              id: 'scene-2',
              sectionKey: 'scene-2',
              chapterLabel: 'Scene 2 · Second Wave',
              rawMarkdown: 'Second chapter editorial essay that remains pending during load test.',
            },
          ],
          isAuthenticated: true,
        });
      });

      const activeAudio = createdAudioInstances[createdAudioInstances.length - 1];
      Object.defineProperty(activeAudio, 'duration', { value: 60, configurable: true, writable: true });
      Object.defineProperty(activeAudio, 'currentTime', { value: 30, configurable: true, writable: true });
      act(() => {
        activeAudio.dispatchEvent(new Event('timeupdate'));
      });
      expect(screen.getByTestId('floating-audio-progress-fill')).toHaveStyle({ width: '50%' });

      act(() => {
        void audioController.nextChapter();
      });
      await waitFor(() => {
        expect(screen.getByTestId('floating-audio-secondary-label')).toHaveTextContent('Preparing audio...');
        expect(screen.getByTestId('floating-audio-progress-fill')).toHaveStyle({ width: '0%' });
        expect(screen.getByTestId('floating-audio-progress-slider')).toHaveAttribute('aria-valuenow', '0');
      });
    });

    it('uses calm mixed-case chapter labels and audio-specific error fallback copy', () => {
      const chapters = buildZineAudioChapters({
        scenes: [
          {
            sceneId: 'scene-1',
            sceneIndex: 0,
            customName: 'Widescreen Alt Rock',
            synthesisRationale: 'Curated essay paragraph for scene one covering widescreen alternative rock.',
            graphData: { nodes: [] },
          } as any,
          {
            sceneId: 'scene-2',
            sceneIndex: 1,
            synthesisRationale: 'Curated essay paragraph for scene two covering underground crossover roots.',
            graphData: { nodes: [] },
          } as any,
        ],
        sanitizedOverarchingRationale:
          'Overarching Zine essay connecting both curated scenes across independent labels.',
        sanitizedSingleRationale: '',
        activeSceneFilterKey: null,
        activeOverlapSceneKeys: null,
        isAllBridgesFilterActive: false,
        singleSceneTitle: 'Demo',
        getSceneChapterTitle: (s, idx) => s.customName || `Scene ${idx + 1}`,
      });

      expect(chapters.map((c) => c.chapterLabel)).toEqual([
        'Overarching Zine',
        'Scene 1 · Widescreen Alt Rock',
        'Scene 2',
      ]);

      expect(translateAudioNarrationError(new Error('TTS_DAILY_LIMIT_REACHED: cap hit'))).toBe(
        'Daily audio narration limit reached. Already-cached chapters remain free to play.'
      );
      expect(translateAudioNarrationError({ code: 'functions/unauthenticated', message: 'Denied' })).toBe(
        'Please sign in to generate audio narration.'
      );
      expect(translateAudioNarrationError(new Error('Failed to fetch'))).toBe(
        'Could not load audio narration. Check your connection and try again.'
      );
      expect(translateAudioNarrationError(new Error('Random TTS codec error'))).toBe(
        'Could not play audio narration right now. Please try again.'
      );
      expect(translateAudioNarrationError(new Error('Random TTS codec error'))).not.toContain(
        'Something unexpected interrupted this Zcene'
      );
    });
  });

  describe('Interactive Progress Seek & Manual Next Artist Preview Skip', () => {
    it('supports release-commit pointer drag scrubbing, pointercancel safety, keyboard seek, and clamping', () => {
      render(
        <FloatingAudioPill isSmallScreen={false} isMobileWorkspace={false} isMobileZineOpen={false} />
      );

      act(() => {
        audioController.play('artist-1', 'https://audio-ssl.itunes.apple.com/a1.m4a', undefined, 'Track One', {
          artistName: 'Artist One',
        });
      });

      const audioEl = createdAudioInstances[0];
      Object.defineProperty(audioEl, 'duration', { value: 30, configurable: true, writable: true });
      Object.defineProperty(audioEl, 'currentTime', { value: 5, configurable: true, writable: true });
      act(() => {
        audioEl.dispatchEvent(new Event('loadedmetadata'));
      });

      const slider = screen.getByTestId('floating-audio-progress-slider');
      slider.getBoundingClientRect = () =>
        ({ left: 100, width: 200, top: 0, bottom: 2, right: 300, height: 2, x: 100, y: 0, toJSON: () => {} }) as DOMRect;

      const seekSpy = vi.spyOn(audioController, 'seek');

      // Drag updates visual fill on pointermove WITHOUT spamming seek()
      fireEvent.pointerDown(slider, { pointerId: 1, clientX: 150 });
      fireEvent.pointerMove(slider, { pointerId: 1, clientX: 200 });
      expect(seekSpy).not.toHaveBeenCalled();
      expect(screen.getByTestId('floating-audio-progress-fill')).toHaveStyle({ width: '50%' });

      // Release commits seek cleanly once
      fireEvent.pointerUp(slider, { pointerId: 1, clientX: 250 });
      expect(seekSpy).toHaveBeenCalledTimes(1);
      expect(seekSpy).toHaveBeenCalledWith(22.5);
      expect(audioEl.currentTime).toBe(22.5);

      // pointercancel aborts without committing seek
      seekSpy.mockClear();
      fireEvent.pointerDown(slider, { pointerId: 2, clientX: 120 });
      fireEvent.pointerMove(slider, { pointerId: 2, clientX: 180 });
      fireEvent.pointerCancel(slider, { pointerId: 2 });
      expect(seekSpy).not.toHaveBeenCalled();

      // Keyboard nudging (+2s preview, Home -> 0, End -> clamped safely below duration)
      fireEvent.keyDown(slider, { key: 'ArrowRight' });
      expect(audioEl.currentTime).toBe(24.5);
      fireEvent.keyDown(slider, { key: 'ArrowLeft' });
      expect(audioEl.currentTime).toBe(22.5);
      fireEvent.keyDown(slider, { key: 'Home' });
      expect(audioEl.currentTime).toBe(0);
      fireEvent.keyDown(slider, { key: 'End' });
      expect(audioEl.currentTime).toBe(29.9);

      // Safe no-op when duration is 0 / unavailable
      Object.defineProperty(audioEl, 'duration', { value: 0, configurable: true, writable: true });
      audioEl.currentTime = 4;
      audioController.seek(20);
      expect(audioEl.currentTime).toBe(4);
      seekSpy.mockRestore();
    });

    it('never auto-advances 30s previews on ended even with a multi-artist deck registered', () => {
      const onStepToArtist = vi.fn();
      audioController.setPreviewDeckContext({
        projectId: 'proj-no-auto',
        artists: [
          {
            node: { id: 'scene-1::artist-1', type: 'artist', label: 'Artist One' },
            nodeId: 'scene-1::artist-1',
            canonicalTrackId: 'artist-1',
            artistName: 'Artist One',
            artworkUrl: null,
            previewUrl: 'https://audio-ssl.itunes.apple.com/a1.m4a',
          },
          {
            node: { id: 'scene-1::artist-2', type: 'artist', label: 'Artist Two' },
            nodeId: 'scene-1::artist-2',
            canonicalTrackId: 'artist-2',
            artistName: 'Artist Two',
            artworkUrl: null,
            previewUrl: 'https://audio-ssl.itunes.apple.com/a2.m4a',
          },
        ],
        onStepToArtist,
      });

      act(() => {
        audioController.play('scene-1::artist-1', 'https://audio-ssl.itunes.apple.com/a1.m4a', undefined, 'One');
      });

      act(() => {
        createdAudioInstances[0].dispatchEvent(new Event('ended'));
      });

      expect(onStepToArtist).not.toHaveBeenCalled();
      expect(audioController.getUnifiedState().mode).toBe('idle');
      expect(audioController.getUnifiedState().isVisible).toBe(false);
      audioController.setPreviewDeckContext(null);
    });

    it('manually skips unplayable artists with bounded lookahead, syncs workspace, and preserves pill on NotAllowedError', async () => {
      const onStepToArtist = vi.fn();
      const onPreviewResolved = vi.fn();
      const onNoPlayableNext = vi.fn();
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              wrapperType: 'track',
              kind: 'song',
              artistId: 222,
              trackName: 'Resolved Song',
              previewUrl: 'https://audio-ssl.itunes.apple.com/resolved-222.m4a',
            },
          ],
        }),
      });
      global.fetch = fetchMock;

      render(
        <FloatingAudioPill isSmallScreen={false} isMobileWorkspace={false} isMobileZineOpen={false} />
      );

      audioController.setPreviewDeckContext({
        projectId: 'proj-skip',
        artists: [
          {
            node: { id: 'scene-1::artist-1', type: 'artist', label: 'First' },
            nodeId: 'scene-1::artist-1',
            canonicalTrackId: 'artist-1',
            artistName: 'First',
            artworkUrl: null,
            previewUrl: 'https://audio-ssl.itunes.apple.com/first.m4a',
          },
          {
            // No cached preview and no iTunes anchor -> skipped with 0 network calls
            node: { id: 'scene-1::artist-unanchored', type: 'artist', label: 'Unanchored' },
            nodeId: 'scene-1::artist-unanchored',
            canonicalTrackId: 'artist-unanchored',
            artistName: 'Unanchored',
            artworkUrl: null,
          },
          {
            node: { id: 'scene-1::artist-2', type: 'artist', label: 'Second' },
            nodeId: 'scene-1::artist-2',
            canonicalTrackId: 'artist-2',
            artistName: 'Second',
            artworkUrl: 'https://img.example.com/second.jpg',
            itunesArtistId: 222,
          },
        ],
        onStepToArtist,
        onPreviewResolved,
        onNoPlayableNext,
      });

      act(() => {
        audioController.play('scene-1::artist-1', 'https://audio-ssl.itunes.apple.com/first.m4a', undefined, 'First Track', {
          artistName: 'First',
        });
      });

      const nextBtn = screen.getByTestId('floating-audio-next-artist');
      expect(nextBtn).toBeInTheDocument();

      // Simulate iOS NotAllowedError on async playback start
      const notAllowedErr = new Error('Gesture expired');
      notAllowedErr.name = 'NotAllowedError';
      vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockRejectedValueOnce(notAllowedErr);

      await act(async () => {
        fireEvent.click(nextBtn);
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(onStepToArtist).toHaveBeenCalledWith(expect.objectContaining({ id: 'scene-1::artist-2' }));
      });
      expect(onPreviewResolved).toHaveBeenCalledWith(
        'scene-1::artist-2',
        expect.objectContaining({ previewUrl: 'https://audio-ssl.itunes.apple.com/resolved-222.m4a' })
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(onNoPlayableNext).not.toHaveBeenCalled();

      // Pill stays visible with one-tap retry copy
      expect(audioController.getUnifiedState().needsGestureRetry).toBe(true);
      expect(screen.getByTestId('floating-audio-secondary-label')).toHaveTextContent('Tap play to listen');
      expect(MAX_PREVIEW_SKIP_LOOKAHEAD).toBe(3);

      audioController.setPreviewDeckContext(null);
    });

    it('hides skip_next outside projects, at end of deck, and on Selected Works album tracks, and notifies when no playable next exists', async () => {
      const onNoPlayableNext = vi.fn();

      render(
        <FloatingAudioPill isSmallScreen={false} isMobileWorkspace={false} isMobileZineOpen={false} />
      );

      audioController.setPreviewDeckContext({
        projectId: 'proj-hide',
        artists: [
          {
            node: { id: 'scene-1::artist-1', type: 'artist', label: 'Artist 1' },
            nodeId: 'scene-1::artist-1',
            canonicalTrackId: 'artist-1',
            artistName: 'Artist 1',
            artworkUrl: null,
            previewUrl: 'https://audio-ssl.itunes.apple.com/a1.m4a',
          },
          {
            node: { id: 'scene-1::artist-last', type: 'artist', label: 'Last Artist' },
            nodeId: 'scene-1::artist-last',
            canonicalTrackId: 'artist-last',
            artistName: 'Last Artist',
            artworkUrl: null,
          },
        ],
        onStepToArtist: vi.fn(),
        onNoPlayableNext,
      });

      // 1. Selected Works album track -> skip_next hidden
      act(() => {
        audioController.play('scene-1::artist-1::album::0', 'https://audio-ssl.itunes.apple.com/alb.m4a', undefined, 'Album Cut');
      });
      expect(screen.queryByTestId('floating-audio-next-artist')).toBeNull();

      // 2. Hero preview on final artist -> skip_next hidden
      act(() => {
        audioController.play('scene-1::artist-last', 'https://audio-ssl.itunes.apple.com/last.m4a', undefined, 'Last Cut');
      });
      expect(screen.queryByTestId('floating-audio-next-artist')).toBeNull();

      // 3. Hero preview on artist-1 outside project (deck cleared) -> skip_next hidden
      act(() => {
        audioController.play('scene-1::artist-1', 'https://audio-ssl.itunes.apple.com/a1.m4a', undefined, 'First Cut');
        audioController.setPreviewDeckContext(null);
      });
      expect(screen.queryByTestId('floating-audio-next-artist')).toBeNull();

      // 4. Re-register deck with unplayable remaining artist -> calls onNoPlayableNext and stops cleanly
      act(() => {
        audioController.setPreviewDeckContext({
          projectId: 'proj-hide',
          artists: [
            {
              node: { id: 'scene-1::artist-1', type: 'artist', label: 'Artist 1' },
              nodeId: 'scene-1::artist-1',
              canonicalTrackId: 'artist-1',
              artistName: 'Artist 1',
              artworkUrl: null,
              previewUrl: 'https://audio-ssl.itunes.apple.com/a1.m4a',
            },
            {
              node: { id: 'scene-1::artist-last', type: 'artist', label: 'Last Artist' },
              nodeId: 'scene-1::artist-last',
              canonicalTrackId: 'artist-last',
              artistName: 'Last Artist',
              artworkUrl: null,
            },
          ],
          onStepToArtist: vi.fn(),
          onNoPlayableNext,
        });
      });

      await act(async () => {
        await audioController.nextPreviewArtist();
      });
      expect(onNoPlayableNext).toHaveBeenCalledTimes(1);
      expect(audioController.getUnifiedState().mode).toBe('idle');
      audioController.setPreviewDeckContext(null);
    });

    it('preserves active mobile CONNECTIONS and ROOTS tabs when stepping Next Artist Preview', () => {
      // Mobile on CONNECTIONS or ROOTS steps silently (keeps tab, spotlights node, no Deep Cuts Opened)
      expect(
        shouldStepPreviewArtistSilently({
          isMagazineViewOpen: false,
          isCollapsed: false,
          isSmallScreen: true,
          activeMobileTab: 'spiderweb',
        })
      ).toBe(true);
      expect(
        shouldStepPreviewArtistSilently({
          isMagazineViewOpen: false,
          isCollapsed: false,
          isSmallScreen: true,
          activeMobileTab: 'artists',
        })
      ).toBe(true);

      // Zine View and desktop collapsed Deep Cuts also step silently
      expect(
        shouldStepPreviewArtistSilently({
          isMagazineViewOpen: true,
          isCollapsed: false,
          isSmallScreen: true,
          activeMobileTab: 'details',
        })
      ).toBe(true);
      expect(
        shouldStepPreviewArtistSilently({
          isMagazineViewOpen: false,
          isCollapsed: true,
          isSmallScreen: false,
          activeMobileTab: undefined,
        })
      ).toBe(true);

      // Mobile already on DEEP CUTS and desktop expanded Deep Cuts update in place directly
      expect(
        shouldStepPreviewArtistSilently({
          isMagazineViewOpen: false,
          isCollapsed: false,
          isSmallScreen: true,
          activeMobileTab: 'details',
        })
      ).toBe(false);
      expect(
        shouldStepPreviewArtistSilently({
          isMagazineViewOpen: false,
          isCollapsed: false,
          isSmallScreen: false,
          activeMobileTab: undefined,
        })
      ).toBe(false);

      // Verify GraphPage passes activeMobileTab into DetailsPanel
      const graphPageSrc = fs.readFileSync(
        path.resolve(__dirname, '../components/GraphPage.tsx'),
        'utf8'
      );
      expect(graphPageSrc).toContain('activeMobileTab={isSmallScreen ? activeTab : undefined}');
    });
  });

  describe('Admin-Only Discovery Ledger TTS (Chirp 3: HD) Cost Tracking', () => {
    const baseAnalyticsProps = (overrides: Record<string, any> = {}) => ({
      onNavigate: vi.fn(),
      isActive: true,
      user: { uid: 'u-member-1', email: 'member@zcene.online' } as any,
      isAdmin: false,
      profile: { tokenBalance: 50, lifetimeTokensPurchased: 100, lifetimeTokensSpent: 50 },
      isProfileOpen: false,
      setIsProfileOpen: vi.fn(),
      isDeleteAccountModalOpen: false,
      setIsDeleteAccountModalOpen: vi.fn(),
      isMenuOpen: false,
      setIsMenuOpen: vi.fn(),
      isSmallScreen: false,
      stackCount: 0,
      isStackNew: false,
      onOpenStack: vi.fn(),
      onLogoClick: vi.fn(),
      onLogout: vi.fn(),
      onDeleteAccount: vi.fn(),
      ...overrides,
    });

    it('fetches ttsSyntheses for Admin, rolls cost into Card 2/3 P&L, keeps cold curation avg clean, and has zero em-dashes', async () => {
      const mockedGetDocs = vi.mocked(mockGetDocsFn);
      mockedGetDocs.mockImplementation(async (ref: any) => {
        if (ref?.path === 'users') {
          return {
            docs: [
              {
                id: 'u-cust-1',
                data: () => ({
                  email: 'fan@example.com',
                  tokenBalance: 95,
                  lifetimeTokensPurchased: 100,
                  lifetimeTokensSpent: 5,
                }),
              },
            ],
            forEach: () => {},
          } as any;
        }
        if (ref?.path === 'users/u-cust-1/projects') {
          return {
            docs: [
              {
                id: 'proj-cold-1',
                data: () => ({
                  name: 'Fugazi',
                  seedArtists: 'Fugazi',
                  status: 'completed',
                  generationType: 'Root Generation',
                  tokensSpent: 5,
                  apiUsage: {
                    'gemini-3.1-pro-preview': { prompt: 100000, candidates: 10000, total: 110000 },
                  },
                  createdAt: { toMillis: () => 1762300000000 },
                }),
              },
            ],
            forEach: () => {},
          } as any;
        }
        if (ref?.path === 'adminLedger/system/ttsSyntheses') {
          return {
            docs: [
              {
                id: 'tts-1',
                data: () => ({
                  voiceId: 'en-US-Chirp3-HD-Charon',
                  characterCount: 4000,
                  chunkCount: 1,
                  byteLength: 180000,
                  costUsd: 0.12,
                  isAdmin: false,
                  audioHashPrefix: 'abcdef123456',
                  createdAtMs: 1762300100000,
                }),
              },
              {
                id: 'tts-2',
                data: () => ({
                  voiceId: 'en-US-Chirp3-HD-Charon',
                  characterCount: 1000,
                  chunkCount: 1,
                  byteLength: 45000,
                  costUsd: 0.03,
                  isAdmin: true,
                  audioHashPrefix: '123456abcdef',
                  createdAtMs: 1762300200000,
                }),
              },
            ],
            forEach: () => {},
          } as any;
        }
        return { docs: [], forEach: () => {} } as any;
      });

      render(
        <UsageAnalyticsPage
          {...baseAnalyticsProps({
            user: { uid: ADMIN_UID, email: ADMIN_EMAIL },
            isAdmin: true,
            profile: { tokenBalance: 0, lifetimeTokensPurchased: 0, lifetimeTokensSpent: 0 },
          })}
        />
      );

      const ttsLine = await screen.findByTestId('kpi-tts-audio-line');
      await waitFor(() => {
        expect(ttsLine).toHaveTextContent('Zine Audio (Chirp 3: HD): $0.1500 (2 cold · 5,000 chars)');
      });
      expect(ttsLine.textContent).not.toContain('\u2014');

      // Card 2 total = Gemini ($0.4550) + TTS ($0.1500) = $0.6050
      expect(screen.getByText('$0.6050')).toBeInTheDocument();
      // Cold curation avg stays strictly Gemini-only (~$0.46)
      expect(screen.getByText(/Avg Cold Scene:/).textContent).toContain('~$0.46');
      expect(mockedGetDocs.mock.calls.some(([r]: any) => r?.path === 'adminLedger/system/ttsSyntheses')).toBe(true);

      // Card 2 retains zcene-print-keep for Save as PDF parity
      expect(ttsLine.closest('.zcene-print-keep')).not.toBeNull();
    });

    it('performs zero reads on ttsSyntheses and hides TTS cost/chars for normal users and Admin preview mode', async () => {
      const mockedGetDocs = vi.mocked(mockGetDocsFn);
      mockedGetDocs.mockResolvedValue({ docs: [], forEach: () => {} } as any);

      // 1. Standard non-admin user
      const { unmount } = render(<UsageAnalyticsPage {...baseAnalyticsProps()} />);
      await waitFor(() => {
        expect(screen.getByText('The Discovery Ledger')).toBeInTheDocument();
      });
      expect(screen.queryByTestId('kpi-tts-audio-line')).toBeNull();
      expect(screen.queryByText(/Chirp 3: HD/i)).toBeNull();
      expect(mockedGetDocs.mock.calls.some(([r]: any) => r?.path === 'adminLedger/system/ttsSyntheses')).toBe(false);
      unmount();

      // 2. Admin switching to Preview as Standard User
      mockedGetDocs.mockClear();
      mockedGetDocs.mockImplementation(async (ref: any) => {
        if (ref?.path === 'users') {
          return {
            docs: [{ id: 'u-1', data: () => ({ email: 'fan@example.com', tokenBalance: 10 }) }],
            forEach: () => {},
          } as any;
        }
        return { docs: [], forEach: () => {} } as any;
      });
      render(
        <UsageAnalyticsPage
          {...baseAnalyticsProps({
            user: { uid: ADMIN_UID, email: ADMIN_EMAIL },
            isAdmin: true,
          })}
        />
      );
      await screen.findByTestId('kpi-tts-audio-line');
      mockedGetDocs.mockClear();

      fireEvent.click(screen.getByRole('button', { name: /^Preview$/i }));
      await waitFor(() => {
        expect(screen.queryByTestId('kpi-tts-audio-line')).toBeNull();
      });
      expect(mockedGetDocs.mock.calls.some(([r]: any) => r?.path === 'adminLedger/system/ttsSyntheses')).toBe(false);

      // Unit guard: TelemetryOverviewCards returns null when isNormalUserView is true
      const emptyMetrics = computeAggregateMetrics([], [], [], [], [
        {
          id: 't1',
          voiceId: 'en-US-Chirp3-HD-Charon',
          characterCount: 1000,
          chunkCount: 1,
          byteLength: 5000,
          costUsd: 0.03,
          isAdmin: false,
          audioHashPrefix: 'abc',
          createdAtMs: 1,
        },
      ]);
      const { container } = render(
        <TelemetryOverviewCards aggregateMetrics={emptyMetrics} isNormalUserView={true} />
      );
      expect(container.firstChild).toBeNull();
    });
  });

  describe('OS Media Session API, Artwork Hierarchy & Lock-Screen Controls', () => {
    const origMediaSessionDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
    const origMediaMetadata = (globalThis as any).MediaMetadata;

    type MockMediaSessionHandle = {
      session: {
        metadata: any;
        playbackState: MediaSessionPlaybackState;
        setActionHandler: ReturnType<typeof vi.fn>;
        setPositionState: ReturnType<typeof vi.fn>;
      };
      handlers: Map<MediaSessionAction, MediaSessionActionHandler | null>;
    };

    const installMockMediaSession = (overrides?: {
      setActionHandler?: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => void;
      setPositionState?: (state?: MediaPositionState) => void;
    }): MockMediaSessionHandle => {
      const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
      const session = {
        metadata: null as any,
        playbackState: 'none' as MediaSessionPlaybackState,
        setActionHandler: vi.fn((action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
          if (overrides?.setActionHandler) {
            overrides.setActionHandler(action, handler);
            return;
          }
          handlers.set(action, handler);
        }),
        setPositionState: vi.fn((state?: MediaPositionState) => {
          if (overrides?.setPositionState) {
            overrides.setPositionState(state);
          }
        }),
      };

      (globalThis as any).MediaMetadata = class MockMediaMetadata {
        title: string;
        artist: string;
        album: string;
        artwork: MediaImage[];
        constructor(init: MediaMetadataInit = {}) {
          this.title = init.title || '';
          this.artist = init.artist || '';
          this.album = init.album || '';
          this.artwork = Array.isArray(init.artwork) ? [...init.artwork] : [];
        }
      };

      Object.defineProperty(navigator, 'mediaSession', {
        configurable: true,
        writable: true,
        value: session,
      });

      return { session, handlers };
    };

    afterEach(() => {
      if (origMediaSessionDescriptor) {
        Object.defineProperty(navigator, 'mediaSession', origMediaSessionDescriptor);
      } else {
        delete (navigator as any).mediaSession;
      }
      if (origMediaMetadata === undefined) {
        delete (globalThis as any).MediaMetadata;
      } else {
        (globalThis as any).MediaMetadata = origMediaMetadata;
      }
    });

    it('sets Zine Listen metadata, upgrades 100x100bb artwork to 600x600bb, uses 1024x1024 fallback, and updates on chapter changes', async () => {
      const { session } = installMockMediaSession();
      mockGetDownloadURL.mockResolvedValue('https://storage.example.com/ch.mp3');

      await act(async () => {
        await audioController.playNarrationQueue({
          projectId: 'proj-ms-1',
          zceneTitle: 'Kingston to Accra',
          chapters: [
            {
              id: 'overarching',
              sectionKey: 'overarching',
              chapterLabel: 'Overarching Zine',
              rawMarkdown: 'Overarching essay connecting reggae sound systems with West African highlife.',
              artworkUrl: null,
            },
            {
              id: 'scene-1',
              sectionKey: 'scene-1',
              chapterLabel: 'Scene 1 · Bob Marley',
              rawMarkdown: 'Bob Marley pioneered global roots reggae out of Trench Town recording studios.',
              artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/aa/bb/cc/source/100x100bb.jpg',
            },
            {
              id: 'bridge-1',
              sectionKey: 'bridge-1',
              chapterLabel: 'Scene 2 · Bridge',
              rawMarkdown: 'Cross-scene bridge essay linking rhythmic guitar syncopation across two scenes.',
              artworkUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a9/Example.jpg',
            },
          ],
          isAuthenticated: true,
        });
      });

      expect(session.metadata.title).toBe('Overarching Zine');
      expect(session.metadata.artist).toBe('Kingston to Accra');
      expect(session.metadata.album).toBe('Zcene');
      expect(session.metadata.artwork).toHaveLength(1);
      expect(session.metadata.artwork[0].src).toBe(`${window.location.origin}/zcene-media-artwork-1024.png`);
      expect(session.metadata.artwork[0].sizes).toBe('1024x1024');
      expect(session.metadata.artwork[0].type).toBe('image/png');

      await act(async () => {
        createdAudioInstances[0].dispatchEvent(new Event('ended'));
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(session.metadata.title).toBe('Scene 1 · Bob Marley');
      });
      expect(session.metadata.artwork).toHaveLength(1);
      expect(session.metadata.artwork[0]).toEqual({
        src: 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/aa/bb/cc/source/600x600bb.jpg',
        sizes: '600x600',
        type: 'image/jpeg',
      });

      await act(async () => {
        await audioController.nextChapter();
      });
      expect(session.metadata.title).toBe('Scene 2 · Bridge');
      expect(session.metadata.artwork).toHaveLength(1);
      expect(session.metadata.artwork[0].src).toBe(`${window.location.origin}/zcene-media-artwork-1024.png`);

      await act(async () => {
        await audioController.previousChapter();
      });
      expect(session.metadata.title).toBe('Scene 1 · Bob Marley');
      expect(session.metadata.artwork[0].src).toBe(
        'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/aa/bb/cc/source/600x600bb.jpg'
      );
    });

    it('publishes Deep Cut preview metadata, updates on nextPreviewArtist, restores narration on handoff, and clears on stop/dismiss/beforeprint', async () => {
      const { session, handlers } = installMockMediaSession();
      mockGetDownloadURL.mockResolvedValue('https://storage.example.com/narr.mp3');

      await act(async () => {
        await audioController.playNarrationQueue({
          projectId: 'proj-handoff',
          zceneTitle: 'Post-Punk Lineage',
          chapters: [
            {
              id: 'scene-1',
              sectionKey: 'scene-1',
              chapterLabel: 'Scene 1 · Wire',
              rawMarkdown: 'Wire stripped punk down to angular minimalism across three landmark studio albums.',
              artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music1/v4/11/22/33/source/300x300bb.jpg',
            },
          ],
          isAuthenticated: true,
        });
      });

      expect(session.metadata.title).toBe('Scene 1 · Wire');
      expect(session.playbackState).toBe('playing');

      audioController.setPreviewDeckContext({
        projectId: 'proj-handoff',
        artists: [
          {
            node: { id: 'scene-1::wire-uk', label: 'Wire', type: 'artist' },
            nodeId: 'scene-1::wire-uk',
            canonicalTrackId: 'wire-uk',
            artistName: 'Wire',
            artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music1/v4/11/22/33/source/100x100bb.jpg',
            previewUrl: 'https://audio-ssl.itunes.apple.com/wire.m4a',
            previewTrackName: 'Pink Flag',
            previewCollectionId: 1001,
            heroCollectionId: 1001,
            heroAlbumName: 'Pink Flag',
          },
          {
            node: { id: 'scene-1::gang-of-four-uk', label: 'Gang of Four', type: 'artist' },
            nodeId: 'scene-1::gang-of-four-uk',
            canonicalTrackId: 'gang-of-four-uk',
            artistName: 'Gang of Four',
            artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music2/v4/44/55/66/source/100x100bb.jpg',
            previewUrl: 'https://audio-ssl.itunes.apple.com/gof.m4a',
            previewTrackName: 'Damaged Goods',
            previewCollectionId: 1002,
            heroCollectionId: 1002,
            heroAlbumName: 'Entertainment!',
          },
        ],
        onStepToArtist: vi.fn(),
      });

      act(() => {
        audioController.play('scene-1::wire-uk', 'https://audio-ssl.itunes.apple.com/wire.m4a', undefined, 'Pink Flag', {
          artistName: 'Wire',
          albumName: 'Pink Flag',
          artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music1/v4/11/22/33/source/100x100bb.jpg',
          collectionId: 1001,
        });
      });

      expect(session.metadata.title).toBe('Pink Flag');
      expect(session.metadata.artist).toBe('Wire');
      expect(session.metadata.album).toBe('Pink Flag');
      expect(session.metadata.artwork[0].src).toBe(
        'https://is1-ssl.mzstatic.com/image/thumb/Music1/v4/11/22/33/source/600x600bb.jpg'
      );

      await act(async () => {
        await audioController.nextPreviewArtist();
      });
      expect(session.metadata.title).toBe('Damaged Goods');
      expect(session.metadata.artist).toBe('Gang of Four');
      expect(session.metadata.album).toBe('Entertainment!');
      expect(session.metadata.artwork[0].src).toBe(
        'https://is1-ssl.mzstatic.com/image/thumb/Music2/v4/44/55/66/source/600x600bb.jpg'
      );

      await act(async () => {
        const resumed = await audioController.resumePausedNarration();
        expect(resumed).toBe(true);
      });
      expect(session.metadata.title).toBe('Scene 1 · Wire');
      expect(session.metadata.artist).toBe('Post-Punk Lineage');
      expect(session.metadata.album).toBe('Zcene');

      const assertCleared = () => {
        expect(session.playbackState).toBe('none');
        expect(session.metadata).toBeNull();
        for (const action of [
          'play',
          'pause',
          'stop',
          'previoustrack',
          'nexttrack',
          'seekto',
          'seekbackward',
          'seekforward',
        ] as MediaSessionAction[]) {
          expect(handlers.get(action)).toBeNull();
        }
      };

      act(() => {
        audioController.stop();
      });
      assertCleared();

      act(() => {
        audioController.play('t-dismiss', 'https://audio-ssl.itunes.apple.com/d.m4a', undefined, 'Cut');
      });
      expect(session.metadata.title).toBe('Cut');
      act(() => {
        audioController.dismiss();
      });
      assertCleared();

      act(() => {
        audioController.play('t-print', 'https://audio-ssl.itunes.apple.com/p.m4a', undefined, 'Print Cut');
      });
      expect(session.metadata.title).toBe('Print Cut');
      act(() => {
        window.dispatchEvent(new Event('beforeprint'));
      });
      assertCleared();
    });

    it('wires idempotent play, pause, stop, seekto, seekbackward/seekforward, nexttrack, and previoustrack handlers per mode', async () => {
      const { session, handlers } = installMockMediaSession();
      mockGetDownloadURL.mockResolvedValue('https://storage.example.com/ctrl.mp3');

      await act(async () => {
        await audioController.playNarrationQueue({
          projectId: 'proj-ctrl',
          zceneTitle: 'Control Tests',
          chapters: [
            {
              id: 'ch-0',
              sectionKey: 'ch-0',
              chapterLabel: 'Overarching Zine',
              rawMarkdown: 'First chapter text long enough for narration handler verification tests.',
            },
            {
              id: 'ch-1',
              sectionKey: 'ch-1',
              chapterLabel: 'Scene 1 · Second',
              rawMarkdown: 'Second chapter text long enough for narration handler verification tests.',
            },
          ],
          isAuthenticated: true,
        });
      });

      const el0 = createdAudioInstances[0];
      const playSpy = vi.spyOn(el0, 'play');
      const pauseSpy = vi.spyOn(el0, 'pause');

      // play handler is idempotent (must NOT pause an already-playing track)
      act(() => {
        handlers.get('play')?.({ action: 'play' });
      });
      expect(pauseSpy).not.toHaveBeenCalled();

      act(() => {
        handlers.get('pause')?.({ action: 'pause' });
      });
      expect(pauseSpy).toHaveBeenCalledTimes(1);
      expect(session.playbackState).toBe('paused');

      playSpy.mockClear();
      act(() => {
        handlers.get('play')?.({ action: 'play' });
      });
      expect(playSpy).toHaveBeenCalledTimes(1);
      expect(session.playbackState).toBe('playing');

      // seekto and default 15s + custom seekOffset in narration mode
      act(() => {
        handlers.get('seekto')?.({ action: 'seekto', seekTime: 25 });
      });
      expect(el0.currentTime).toBe(25);

      act(() => {
        handlers.get('seekforward')?.({ action: 'seekforward' });
      });
      expect(el0.currentTime).toBe(40);

      act(() => {
        handlers.get('seekbackward')?.({ action: 'seekbackward', seekOffset: 10 });
      });
      expect(el0.currentTime).toBe(30);

      // nexttrack advances chapter 0 -> chapter 1, then disables nexttrack at end of queue
      expect(typeof handlers.get('nexttrack')).toBe('function');
      await act(async () => {
        handlers.get('nexttrack')?.({ action: 'nexttrack' });
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(audioController.getUnifiedState().activeChapterId).toBe('ch-1');
      });
      expect(handlers.get('nexttrack')).toBeNull();
      expect(typeof handlers.get('previoustrack')).toBe('function');

      // previoustrack restarts current chapter when currentTime > 3
      const el1 = createdAudioInstances[1];
      Object.defineProperty(el1, 'currentTime', { value: 12, configurable: true, writable: true });
      await act(async () => {
        handlers.get('previoustrack')?.({ action: 'previoustrack' });
        await Promise.resolve();
      });
      expect(el1.currentTime).toBe(0);
      expect(audioController.getUnifiedState().activeChapterId).toBe('ch-1');

      // previoustrack jumps to prior chapter when currentTime <= 3
      await act(async () => {
        handlers.get('previoustrack')?.({ action: 'previoustrack' });
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(audioController.getUnifiedState().activeChapterId).toBe('ch-0');
      });

      // previoustrack on chapter 0 restarts chapter 0 to 0
      const el0Back = createdAudioInstances[2];
      Object.defineProperty(el0Back, 'currentTime', { value: 8, configurable: true, writable: true });
      await act(async () => {
        handlers.get('previoustrack')?.({ action: 'previoustrack' });
        await Promise.resolve();
      });
      expect(el0Back.currentTime).toBe(0);

      // stop handler clears playback and Media Session
      act(() => {
        handlers.get('stop')?.({ action: 'stop' });
      });
      expect(audioController.getUnifiedState().mode).toBe('idle');
      expect(session.metadata).toBeNull();

      // Preview mode clears seekbackward/seekforward/previoustrack and gates nexttrack
      audioController.setPreviewDeckContext(null);
      act(() => {
        audioController.play('solo-prev', 'https://audio-ssl.itunes.apple.com/solo.m4a', undefined, 'Solo');
      });
      expect(handlers.get('seekbackward')).toBeNull();
      expect(handlers.get('seekforward')).toBeNull();
      expect(handlers.get('previoustrack')).toBeNull();
      expect(handlers.get('nexttrack')).toBeNull();

      audioController.setPreviewDeckContext({
        projectId: 'proj-ctrl',
        artists: [
          {
            node: { id: 'solo-prev', label: 'Artist A', type: 'artist' },
            nodeId: 'solo-prev',
            canonicalTrackId: 'solo-prev',
            artistName: 'Artist A',
            artworkUrl: null,
          },
          {
            node: { id: 'next-prev', label: 'Artist B', type: 'artist' },
            nodeId: 'next-prev',
            canonicalTrackId: 'next-prev',
            artistName: 'Artist B',
            artworkUrl: null,
          },
        ],
        onStepToArtist: vi.fn(),
      });
      expect(typeof handlers.get('nexttrack')).toBe('function');
    });

    it('guards setPositionState against loading and non-finite durations, clamps position, and syncs on media events', () => {
      const { session } = installMockMediaSession();

      act(() => {
        audioController.play('pos-track', 'https://audio-ssl.itunes.apple.com/pos.m4a', undefined, 'Pos Track');
      });

      const el = createdAudioInstances[0];
      session.setPositionState.mockClear();

      // Invalid durations must be skipped
      Object.defineProperty(el, 'duration', { value: NaN, configurable: true, writable: true });
      act(() => {
        el.dispatchEvent(new Event('loadedmetadata'));
      });
      expect(session.setPositionState).not.toHaveBeenCalled();

      Object.defineProperty(el, 'duration', { value: Infinity, configurable: true, writable: true });
      act(() => {
        el.dispatchEvent(new Event('ratechange'));
      });
      expect(session.setPositionState).not.toHaveBeenCalled();

      Object.defineProperty(el, 'duration', { value: 0, configurable: true, writable: true });
      act(() => {
        el.dispatchEvent(new Event('pause'));
      });
      expect(session.setPositionState).not.toHaveBeenCalled();

      // Valid duration syncs and clamps position within [0, duration]
      Object.defineProperty(el, 'duration', { value: 30, configurable: true, writable: true });
      Object.defineProperty(el, 'currentTime', { value: 99, configurable: true, writable: true });
      act(() => {
        el.dispatchEvent(new Event('loadedmetadata'));
      });
      expect(session.setPositionState).toHaveBeenLastCalledWith({
        duration: 30,
        playbackRate: 1,
        position: 30,
      });

      Object.defineProperty(el, 'playbackRate', { value: 1.5, configurable: true, writable: true });
      Object.defineProperty(el, 'currentTime', { value: 12, configurable: true, writable: true });
      act(() => {
        el.dispatchEvent(new Event('ratechange'));
      });
      expect(session.setPositionState).toHaveBeenLastCalledWith({
        duration: 30,
        playbackRate: 1.5,
        position: 12,
      });

      act(() => {
        audioController.seek(18);
      });
      expect(session.setPositionState).toHaveBeenLastCalledWith({
        duration: 30,
        playbackRate: 1.5,
        position: 18,
      });
    });

    it('degrades gracefully when navigator.mediaSession or MediaMetadata is missing or throws TypeError', () => {
      delete (navigator as any).mediaSession;
      delete (globalThis as any).MediaMetadata;

      expect(() => {
        audioController.play('no-ms', 'https://audio-ssl.itunes.apple.com/noms.m4a', undefined, 'No MS');
        audioController.seek(5);
        audioController.pause();
        audioController.resume();
        audioController.stop();
      }).not.toThrow();

      installMockMediaSession({
        setActionHandler: () => {
          throw new TypeError('Unsupported action');
        },
        setPositionState: () => {
          throw new TypeError('Invalid position state');
        },
      });

      expect(() => {
        audioController.play('throw-ms', 'https://audio-ssl.itunes.apple.com/throw.m4a', undefined, 'Throw MS');
        createdAudioInstances[createdAudioInstances.length - 1].dispatchEvent(new Event('loadedmetadata'));
        audioController.seek(10);
        audioController.stop();
      }).not.toThrow();
    });

    it('attaches root artist artwork only to non-bridge chapters in buildZineAudioChapters without altering SHA-256 hash keys', async () => {
      const rootMarkdown =
        'Bob Marley transformed Jamaican roots reggae into an international musical vocabulary.';
      const bridgeMarkdown =
        'Bridge essay tracing studio engineering links between Kingston dub and Accra highlife.';
      const overarchingMarkdown =
        'Overarching synthesis tying both scenes together across Atlantic vinyl distribution.';

      const scenes: any[] = [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          seedArtists: ['Bob Marley'],
          synthesisRationale: rootMarkdown,
          graphData: { nodes: [] },
        },
        {
          sceneId: 'bridge-1',
          sceneIndex: 1,
          isAutoBridge: true,
          seedArtists: ['Bob Marley', 'Ebo Taylor'],
          synthesisRationale: bridgeMarkdown,
          graphData: { nodes: [] },
        },
      ];

      const withArtwork = buildZineAudioChapters({
        scenes,
        sanitizedOverarchingRationale: overarchingMarkdown,
        sanitizedSingleRationale: '',
        activeSceneFilterKey: null,
        activeOverlapSceneKeys: null,
        isAllBridgesFilterActive: false,
        singleSceneTitle: 'Bob Marley',
        getSceneChapterTitle: (_s, i) => `Chapter ${i + 1}`,
        getSceneChapterArtwork: () =>
          'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/aa/bb/cc/source/600x600bb.jpg',
      });

      const withoutArtwork = buildZineAudioChapters({
        scenes,
        sanitizedOverarchingRationale: overarchingMarkdown,
        sanitizedSingleRationale: '',
        activeSceneFilterKey: null,
        activeOverlapSceneKeys: null,
        isAllBridgesFilterActive: false,
        singleSceneTitle: 'Bob Marley',
        getSceneChapterTitle: (_s, i) => `Chapter ${i + 1}`,
      });

      expect(withArtwork[0].artworkUrl).toBeNull();
      expect(withArtwork[1].artworkUrl).toBe(
        'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/aa/bb/cc/source/600x600bb.jpg'
      );
      expect(withArtwork[2].artworkUrl).toBeNull();

      expect(withArtwork[1].rawMarkdown).toBe(withoutArtwork[1].rawMarkdown);
      const keyWith = await computeChapterAudioKey(withArtwork[1].rawMarkdown);
      const keyWithout = await computeChapterAudioKey(withoutArtwork[1].rawMarkdown);
      expect(keyWith.hash).toBe(keyWithout.hash);
      expect(keyWith.storagePath).toBe(keyWithout.storagePath);
    });

    it('ships public/zcene-media-artwork-1024.png as a valid 1024x1024 PNG asset', () => {
      const assetPath = path.resolve(__dirname, '../public/zcene-media-artwork-1024.png');
      expect(fs.existsSync(assetPath)).toBe(true);
      const buf = fs.readFileSync(assetPath);
      expect(buf.length).toBeGreaterThan(24);
      // PNG 8-byte signature
      expect(Array.from(buf.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      // IHDR chunk width and height at bytes 16..24 (big-endian uint32)
      expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
      expect(buf.readUInt32BE(16)).toBe(1024);
      expect(buf.readUInt32BE(20)).toBe(1024);
    });
  });
});
