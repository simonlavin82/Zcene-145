import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { NodeDetailsCard, DetailsPanel, resolveHeroPreviewTarget, extractSearchGenre, buildYoutubeSearchUrl, extractBlockArtistChips, buildGoogleImagesSearchUrl, estimateEditorialBlockHeight, partitionBlockIndicesIntoThreeColumns, partitionBlocksIntoThreeColumns, ZineEditorialHeading, ZineIntroNote, resolveDeepCutSwipeAxis, evaluateDeepCutSwipeCommit } from './DetailsPanel';
import CollectionIntelligenceVisual from './CollectionIntelligenceVisual';
import { audioController, stopGlobalAudio, AudioPreviewPlayer, AlbumAudioPreviewButton } from './AudioPreviewPlayer';
import GraphPage from './GraphPage';
import Header from './Header';
import { clearPreviewMemoryCacheForTests } from '../services/itunesPreviewService';
import { streamNodeChat, streamLocalHeuristicChat } from '../services/geminiService';
import { INPUT_LIMITS } from '../shared/inputLimits';
import { normalizeZineTitle, normalizeZineIntro, resolveZineImageSlot } from '../shared/multiSceneUtils';
import { isArtistIdMatch } from '../services/artistCacheService';
import { resolveZineChapterCustomTitle, resolveZineChapterDefaultTitle } from '../utils/sceneUiUtils';
import { buildQaArtistLinkIndex, tokenizeQaMessageWithArtistLinks } from '../utils/qaArtistLinks';
import { Button } from './DesignSystem';
import { SegmentedTextToggle } from './ui/SegmentedTextToggle';
import { ModalBackdrop } from './ui/Dialog';
import { GravityReadout } from './GravityReadout';
import * as qaContextBuilder from '../services/qaContextBuilder';
import * as gravityModule from '../shared/gravity';
import {
    buildQaChipPlan,
    buildConnectionDropdownGroups,
    buildQaEntityContext,
    buildDeepWebProjectBrief,
    filterLiveChatHistory,
    computeSteppingStonePath,
    serializePersistedChatHistories,
    formatSubjectPredicate,
    formatPairedPredicates,
    formatMarkerCriterionLabel,
    polishInstantProse,
    QaChatMessage,
} from '../services/qaContextBuilder';
import { RADIUS_TOKENS } from '../types';
import type { Node, NodeDetails, ProjectScene, ChatMessage } from '../types';

vi.mock('react-markdown', () => ({
    default: (props: any) => <div data-testid="markdown">{props.children}</div>
}));
vi.mock('lucide-react', async (importOriginal) => {
    const actual: any = await importOriginal();
    return {
        ...actual,
        Pin: () => <div data-testid="pin-icon" />,
    };
});
vi.mock('../services/geminiService', () => ({
    streamNodeChat: vi.fn(),
    streamLocalHeuristicChat: vi.fn(),
    fetchNodeDetails: vi.fn(),
}));
vi.mock('../services/artistCacheService', async (importOriginal) => {
    const actual: any = await importOriginal();
    return {
        ...actual,
        normalizeArtistId: (id: string) => id,
        titleCaseArtistId: (id: string) => id,
        cleanArtistDisplayName: (id: string) => id,
        cleanLabelDisplayName: actual.cleanLabelDisplayName,
        isNodeInSeedList: () => false,
        getArtistDocWithRedirect: vi.fn(),
        enforceArtistCacheSchema: vi.fn(),
        isArtistIdMatch: vi.fn(() => false),
    };
});
vi.mock('../services/analyticsService', () => ({
    analyticsService: { track: vi.fn() }
}));
const mockHttpsCallable = vi.fn();
vi.mock('firebase/functions', () => ({
    httpsCallable: (...args: any[]) => mockHttpsCallable(...args),
}));
vi.mock('../services/firebase', () => ({
    db: {},
    auth: {
        currentUser: {
            getIdToken: vi.fn().mockResolvedValue('mock-firebase-id-token'),
        },
    },
    functions: {},
    doc: vi.fn(),
    updateDoc: vi.fn(),
}));

describe('DetailsPanel', () => {
    it('renders Bandcamp and Official Website links with human-readable artist display name', async () => {
        const mockNode = { id: 'static-dress-gb', type: 'artist', label: 'Static Dress' };
        const mockDetails = {
            summary: 'A cool band.',
            details: { artist: 'Static Dress' },
            links: []
        };

        render(
            <NodeDetailsCard
                node={mockNode as any}
                details={mockDetails as any}
                isLoading={false}
                isGlobalLoading={false}
                graphData={{ nodes: [], links: [] } as any}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={() => { }}
                isSmallScreen={false}
                onClose={() => { }}
                onNodeClick={() => { }}
                onNavigate={() => { }}
                chatHistory={[]}
                onSendMessage={() => { }}
                isChatLoading={false}
                chatMode="instant"
                onChatModeChange={() => { }}
                liveMessageCount={0}
                isInStack={false}
                onToggleStack={() => { }}
                stack={[]}
            />
        );

        const bandcampLink = (await screen.findByText('Bandcamp')).closest('a');
        expect(bandcampLink).toHaveAttribute('href', 'https://bandcamp.com/search?q=Static%20Dress');

        const officialLink = (await screen.findByText('Official Website')).closest('a');
        expect(officialLink).toHaveAttribute('href', 'https://www.google.com/search?q=Static%20Dress+official+website');
    });

    describe('YouTube search link genre disambiguation', () => {
        it('extractSearchGenre extracts primary genre and filters sentinel/empty values', () => {
            expect(extractSearchGenre('Metalcore')).toBe('Metalcore');
            expect(extractSearchGenre('Hardcore Punk / Metalcore')).toBe('Hardcore Punk');
            expect(extractSearchGenre('Contemporary Christian Music, Christian Rock')).toBe('Contemporary Christian Music');
            expect(extractSearchGenre('Unknown')).toBe('');
            expect(extractSearchGenre('Not listed')).toBe('');
            expect(extractSearchGenre('Various')).toBe('');
            expect(extractSearchGenre('N/A')).toBe('');
            expect(extractSearchGenre('')).toBe('');
            expect(extractSearchGenre(undefined)).toBe('');
            expect(extractSearchGenre(null)).toBe('');
        });

        it('buildYoutubeSearchUrl appends primary genre when valid and omits it when sentinel/empty', () => {
            expect(buildYoutubeSearchUrl('Cataract', 'Metalcore')).toBe(
                'https://www.youtube.com/results?search_query=Cataract+official+music+video+Metalcore'
            );
            expect(buildYoutubeSearchUrl('Turnstile', 'Hardcore Punk / Metalcore')).toBe(
                'https://www.youtube.com/results?search_query=Turnstile+official+music+video+Hardcore%20Punk'
            );
            expect(buildYoutubeSearchUrl('Static Dress', 'Unknown')).toBe(
                'https://www.youtube.com/results?search_query=Static%20Dress+official+music+video'
            );
            expect(buildYoutubeSearchUrl('Static Dress', 'Not listed')).toBe(
                'https://www.youtube.com/results?search_query=Static%20Dress+official+music+video'
            );
            expect(buildYoutubeSearchUrl('Static Dress', undefined)).toBe(
                'https://www.youtube.com/results?search_query=Static%20Dress+official+music+video'
            );
        });

        it('renders genre-enriched YouTube search link on NodeDetailsCard when youtubeVideoId is absent', async () => {
            const mockNode = { id: 'cataract-ch', type: 'artist', label: 'Cataract' };
            const mockDetails = {
                summary: 'Cataract was an influential Swiss metalcore band formed in Zurich in 1998.',
                details: {
                    artist: 'Cataract',
                    genre: 'Metalcore',
                },
                links: [],
            };

            render(
                <NodeDetailsCard
                    node={mockNode as any}
                    details={mockDetails as any}
                    isLoading={false}
                    isGlobalLoading={false}
                    graphData={{ nodes: [], links: [] } as any}
                    libraryArtists={[]}
                    seedArtists={[]}
                    onAddArtist={() => { }}
                    isSmallScreen={false}
                    onTogglePin={() => { }}
                    isPinned={false}
                    onNodeClick={() => { }}
                    onNavigate={() => { }}
                    chatHistory={[]}
                    onSendMessage={() => { }}
                    isChatLoading={false}
                    chatMode="instant"
                    onChatModeChange={() => { }}
                    liveMessageCount={0}
                    onAddToStack={() => { }}
                />
            );

            const youtubeLink = (await screen.findByText('YouTube')).closest('a');
            expect(youtubeLink).toHaveAttribute(
                'href',
                'https://www.youtube.com/results?search_query=Cataract+official+music+video+Metalcore'
            );
        });

        it('preserves direct watch?v= link on NodeDetailsCard when an 11-character youtubeVideoId is present', async () => {
            const mockNode = { id: 'cataract-ch', type: 'artist', label: 'Cataract' };
            const mockDetails = {
                summary: 'Cataract was an influential Swiss metalcore band formed in Zurich in 1998.',
                details: {
                    artist: 'Cataract',
                    genre: 'Metalcore',
                },
                youtubeVideoId: 'dQw4w9WgXcQ',
                links: [],
            };

            render(
                <NodeDetailsCard
                    node={mockNode as any}
                    details={mockDetails as any}
                    isLoading={false}
                    isGlobalLoading={false}
                    graphData={{ nodes: [], links: [] } as any}
                    libraryArtists={[]}
                    seedArtists={[]}
                    onAddArtist={() => { }}
                    isSmallScreen={false}
                    onTogglePin={() => { }}
                    isPinned={false}
                    onNodeClick={() => { }}
                    onNavigate={() => { }}
                    chatHistory={[]}
                    onSendMessage={() => { }}
                    isChatLoading={false}
                    chatMode="instant"
                    onChatModeChange={() => { }}
                    liveMessageCount={0}
                    onAddToStack={() => { }}
                />
            );

            const youtubeLink = (await screen.findByText('YouTube')).closest('a');
            expect(youtubeLink).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        });
    });

    it('renders a 2-row layout displaying Label, Genre, Style, Origin, and Founded for an artist node with an associated label', async () => {
        const mockNode = { id: 'tenth-avenue-north', type: 'artist', label: 'Tenth Avenue North' };
        const mockDetails = {
            summary: 'Tenth Avenue North was an American contemporary Christian band formed in West Palm Beach.',
            details: {
                genre: 'Contemporary Christian Music, Christian Rock',
                style: 'Melodic Hardcore',
                origin: 'West Palm Beach, Florida, USA',
                founded: '2000'
            },
            links: []
        };
        const mockGraphData = {
            nodes: [
                { id: 'tenth-avenue-north', type: 'artist', label: 'Tenth Avenue North' },
                { id: 'essential-records', type: 'label', label: 'Essential Records' }
            ],
            links: [
                { source: 'tenth-avenue-north', target: 'essential-records', value: 1 }
            ]
        };

        render(
            <NodeDetailsCard
                node={mockNode as any}
                details={mockDetails as any}
                isLoading={false}
                isGlobalLoading={false}
                graphData={mockGraphData as any}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={() => { }}
                isSmallScreen={false}
                onTogglePin={() => { }}
                isPinned={false}
                onNodeClick={() => { }}
                onNavigate={() => { }}
                chatHistory={[]}
                onSendMessage={() => { }}
                isChatLoading={false}
                chatMode="instant"
                onChatModeChange={() => { }}
                liveMessageCount={0}
                onAddToStack={() => { }}
            />
        );

        // Verify Row 1: Label, Genre, and Style
        expect(await screen.findByText('Label')).toBeInTheDocument();
        expect(screen.getByText('Essential')).toBeInTheDocument();
        expect(screen.getByText('Genre')).toBeInTheDocument();
        expect(screen.getByText('Contemporary Christian Music, Christian Rock')).toBeInTheDocument();
        expect(screen.getByText('Style')).toBeInTheDocument();
        expect(screen.getByText('Melodic Hardcore')).toBeInTheDocument();

        // Verify Row 2: Origin, Founded
        expect(screen.getByText('Origin')).toBeInTheDocument();
        expect(screen.getByText('West Palm Beach, Florida, USA')).toBeInTheDocument();
        expect(screen.getByText('Founded')).toBeInTheDocument();
        expect(screen.getByText('2000')).toBeInTheDocument();
    });

    it('renders robust fallbacks (Unknown for LABEL, — for STYLE and FOUNDED) when an artist has no mapped label, style, or founded year', async () => {
        const mockNode = { id: 'indie-band', type: 'artist', label: 'Indie Band' };
        const mockDetails = {
            summary: 'An independent DIY artist who released music independently without a record label.',
            details: {
                genre: 'Indie Rock',
                origin: 'Brooklyn, NY'
            },
            links: []
        };
        const mockGraphData = {
            nodes: [{ id: 'indie-band', type: 'artist', label: 'Indie Band' }],
            links: []
        };

        render(
            <NodeDetailsCard
                node={mockNode as any}
                details={mockDetails as any}
                isLoading={false}
                isGlobalLoading={false}
                graphData={mockGraphData as any}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={() => { }}
                isSmallScreen={false}
                onTogglePin={() => { }}
                isPinned={false}
                onNodeClick={() => { }}
                onNavigate={() => { }}
                chatHistory={[]}
                onSendMessage={() => { }}
                isChatLoading={false}
                chatMode="instant"
                onChatModeChange={() => { }}
                liveMessageCount={0}
                onAddToStack={() => { }}
            />
        );

        expect(await screen.findByText('Label')).toBeInTheDocument();
        expect(screen.getByText('Style')).toBeInTheDocument();
        expect(screen.getByText('Founded')).toBeInTheDocument();
        // Label, Style, and Founded all fall back cleanly to Unknown (zero em-dash UI copy)
        expect(screen.getAllByText('Unknown')).toHaveLength(3);
    });

    it('renders canonical STYLE from details.details.style (e.g. Aggressive) and from top-level style fallback', async () => {
        const mockNode = { id: 'spaced-us', type: 'artist', label: 'Spaced' };
        const mockDetailsWithNestedStyle = {
            summary: 'Hardcore punk band from Buffalo, NY.',
            details: {
                genre: 'Hardcore Punk',
                style: 'Aggressive',
                origin: 'Buffalo, NY',
                founded: '2019'
            },
            links: []
        };
        const mockGraphData = {
            nodes: [{ id: 'spaced-us', type: 'artist', label: 'Spaced' }],
            links: []
        };

        const { rerender } = render(
            <NodeDetailsCard
                node={mockNode as any}
                details={mockDetailsWithNestedStyle as any}
                isLoading={false}
                isGlobalLoading={false}
                graphData={mockGraphData as any}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={() => { }}
                isSmallScreen={false}
                onTogglePin={() => { }}
                isPinned={false}
                onNodeClick={() => { }}
                onNavigate={() => { }}
                chatHistory={[]}
                onSendMessage={() => { }}
                isChatLoading={false}
                chatMode="instant"
                onChatModeChange={() => { }}
                liveMessageCount={0}
                onAddToStack={() => { }}
            />
        );

        expect(await screen.findByText('Style')).toBeInTheDocument();
        expect(screen.getByText('Aggressive')).toBeInTheDocument();

        // Also verify top-level style fallback when details.details.style is undefined
        const mockDetailsWithTopLevelStyle = {
            summary: 'Hardcore punk band from Buffalo, NY.',
            style: 'Groove-Heavy',
            details: {
                genre: 'Hardcore Punk',
                origin: 'Buffalo, NY',
                founded: '2019'
            },
            links: []
        };

        rerender(
            <NodeDetailsCard
                node={mockNode as any}
                details={mockDetailsWithTopLevelStyle as any}
                isLoading={false}
                isGlobalLoading={false}
                graphData={mockGraphData as any}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={() => { }}
                isSmallScreen={false}
                onTogglePin={() => { }}
                isPinned={false}
                onNodeClick={() => { }}
                onNavigate={() => { }}
                chatHistory={[]}
                onSendMessage={() => { }}
                isChatLoading={false}
                chatMode="instant"
                onChatModeChange={() => { }}
                liveMessageCount={0}
                onAddToStack={() => { }}
            />
        );

        expect(screen.getByText('Groove-Heavy')).toBeInTheDocument();
    });

    it('preserves the 3-column row layout and does NOT render LABEL or STYLE when the active node is a label', async () => {
        const mockNode = { id: 'essential-records', type: 'label', label: 'Essential Records' };
        const mockDetails = {
            summary: 'Essential Records was an influential American Christian music record label founded in 1992.',
            details: {
                genre: 'Christian Rock, Christian Pop, Alternative Rock',
                origin: 'Franklin, Tennessee, USA',
                founded: '1992'
            },
            links: []
        };
        const mockGraphData = {
            nodes: [{ id: 'essential-records', type: 'label', label: 'Essential Records' }],
            links: []
        };

        render(
            <NodeDetailsCard
                node={mockNode as any}
                details={mockDetails as any}
                isLoading={false}
                isGlobalLoading={false}
                graphData={mockGraphData as any}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={() => { }}
                isSmallScreen={false}
                onTogglePin={() => { }}
                isPinned={false}
                onNodeClick={() => { }}
                onNavigate={() => { }}
                chatHistory={[]}
                onSendMessage={() => { }}
                isChatLoading={false}
                chatMode="instant"
                onChatModeChange={() => { }}
                liveMessageCount={0}
                onAddToStack={() => { }}
            />
        );

        // Label node should NOT display Label or Style fields
        expect(screen.queryByText('Label')).not.toBeInTheDocument();
        expect(screen.queryByText('Style')).not.toBeInTheDocument();

        // Label node MUST display the existing 3-column values: Genre, Origin, Founded
        expect(await screen.findByText('Genre')).toBeInTheDocument();
        expect(screen.getByText('Christian Rock, Christian Pop, Alternative Rock')).toBeInTheDocument();
        expect(screen.getByText('Origin')).toBeInTheDocument();
        expect(screen.getByText('Franklin, Tennessee, USA')).toBeInTheDocument();
        expect(screen.getByText('Founded')).toBeInTheDocument();
        expect(screen.getByText('1992')).toBeInTheDocument();
    });

    it('renders multiple associated labels comma-separated without overflow', async () => {
        const mockNode = { id: 'multi-label-artist', type: 'artist', label: 'Multi Label Artist' };
        const mockDetails = {
            summary: 'A prolific band released across multiple partner record labels over their career.',
            details: {
                genre: 'Post-Hardcore',
                origin: 'Chicago, USA',
                founded: '2005'
            },
            links: []
        };
        const mockGraphData = {
            nodes: [
                { id: 'multi-label-artist', type: 'artist', label: 'Multi Label Artist' },
                { id: 'sub-pop', type: 'label', label: 'Sub Pop' },
                { id: 'epitaph', type: 'label', label: 'Epitaph Records' }
            ],
            links: [
                { source: 'multi-label-artist', target: 'sub-pop', value: 1 },
                { source: 'multi-label-artist', target: 'epitaph', value: 1 }
            ]
        };

        render(
            <NodeDetailsCard
                node={mockNode as any}
                details={mockDetails as any}
                isLoading={false}
                isGlobalLoading={false}
                graphData={mockGraphData as any}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={() => { }}
                isSmallScreen={false}
                onTogglePin={() => { }}
                isPinned={false}
                onNodeClick={() => { }}
                onNavigate={() => { }}
                chatHistory={[]}
                onSendMessage={() => { }}
                isChatLoading={false}
                chatMode="instant"
                onChatModeChange={() => { }}
                liveMessageCount={0}
                onAddToStack={() => { }}
            />
        );

        expect(await screen.findByText('Label')).toBeInTheDocument();
        expect(screen.getByText('Sub Pop, Epitaph')).toBeInTheDocument();
    });

    it('unlocks a 3-message Deep Connections session via unlockDeepWebSessionCallable (3T) and forwards Bearer + session lease to streamNodeChat', async () => {
        const mockUnlockFn = vi.fn().mockResolvedValue({ data: { sessionId: 'dw-session-123', remainingMessages: 3 } });
        mockHttpsCallable.mockReturnValue(mockUnlockFn);
        (streamNodeChat as any).mockResolvedValueOnce('Mock stream result');

        const mockNode = { id: 'needtobreathe-us', type: 'artist' as const, label: 'Needtobreathe' };
        const mockDetails = { summary: 'Rock band', details: { artist: 'Needtobreathe' }, links: [] };
        const detailsCache = new Map([['needtobreathe-us', mockDetails as any]]);
        const onUpdateChatHistories = vi.fn();

        render(
            <DetailsPanel
                projectId="mock-proj-1"
                selectedNode={mockNode}
                activeNodes={[mockNode]}
                tokenBalance={25}
                isAdmin={false}
                detailsCache={detailsCache}
                loadingNodeIds={new Set<string>()}
                onTogglePinNode={vi.fn()}
                pinnedNodes={new Set<string>()}
                onRefreshNode={vi.fn()}
                error={null}
                systemError={null}
                graphData={{ nodes: [mockNode], links: [] }}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={vi.fn()}
                isCollapsed={false}
                onToggleCollapse={vi.fn()}
                isSmallScreen={false}
                onNodeClick={vi.fn()}
                onNavigate={vi.fn()}
                isGlobalLoading={false}
                onCancelGlobalLoading={vi.fn()}
                unreadCount={0}
                isActive={true}
                isMagazineViewOpen={false}
                onMagazineViewToggle={vi.fn()}
                chatHistories={new Map()}
                onUpdateChatHistories={onUpdateChatHistories}
                onAddToStack={vi.fn()}
            />
        );

        // Switch to Deep Web mode
        const deepWebToggle = screen.getByText('Deep Web');
        fireEvent.click(deepWebToggle);

        // Type query in chat input
        const chatInput = screen.getByPlaceholderText('Ask Deep Web about Needtobreathe...');
        fireEvent.change(chatInput, { target: { value: 'what is their latest release?' } });

        // Click Send button to submit
        const sendBtn = screen.getByTitle('Send');
        fireEvent.click(sendBtn);

        // Verify passwordless TokenConfirmationDialog opens showing 3 Tokens (no password input)
        expect(screen.queryByTestId('token-password-input')).not.toBeInTheDocument();
        expect(await screen.findByTestId('token-gate-cost')).toHaveTextContent('3 Tokens');

        // Click Confirm (3 Tokens)
        const confirmBtn = screen.getByTestId('token-authorize-button');
        fireEvent.click(confirmBtn);

        await waitFor(() => {
            expect(mockUnlockFn).toHaveBeenCalledWith(
                expect.objectContaining({
                    projectId: 'mock-proj-1',
                    nodeId: 'needtobreathe-us',
                    nodeName: 'Needtobreathe',
                })
            );
            expect(streamNodeChat).toHaveBeenCalledWith(
                expect.objectContaining({ id: 'needtobreathe-us' }),
                expect.any(Array),
                'what is their latest release?',
                expect.anything(),
                expect.any(Function),
                expect.objectContaining({
                    idToken: 'mock-firebase-id-token',
                    deepWebSessionId: 'dw-session-123',
                })
            );
        });
    });

    it('disables authorize button and shows Unlocking... spinner when confirming Deep Connections unlock', async () => {
        let resolveUnlock: (val: any) => void = () => { };
        const pendingUnlockPromise = new Promise(resolve => { resolveUnlock = resolve; });
        const mockUnlockFn = vi.fn().mockReturnValue(pendingUnlockPromise);
        mockHttpsCallable.mockReturnValue(mockUnlockFn);

        const mockNode = { id: 'needtobreathe-us', type: 'artist' as const, label: 'Needtobreathe' };
        const mockDetails = { summary: 'Rock band', details: { artist: 'Needtobreathe' }, links: [] };
        const detailsCache = new Map([['needtobreathe-us', mockDetails as any]]);

        render(
            <DetailsPanel
                projectId="mock-proj-1"
                selectedNode={mockNode}
                activeNodes={[mockNode]}
                tokenBalance={25}
                isAdmin={false}
                detailsCache={detailsCache}
                loadingNodeIds={new Set<string>()}
                onTogglePinNode={vi.fn()}
                pinnedNodes={new Set<string>()}
                onRefreshNode={vi.fn()}
                error={null}
                systemError={null}
                graphData={{ nodes: [mockNode], links: [] }}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={vi.fn()}
                isCollapsed={false}
                onToggleCollapse={vi.fn()}
                isSmallScreen={false}
                onNodeClick={vi.fn()}
                onNavigate={vi.fn()}
                isGlobalLoading={false}
                onCancelGlobalLoading={vi.fn()}
                unreadCount={0}
                isActive={true}
                isMagazineViewOpen={false}
                onMagazineViewToggle={vi.fn()}
                chatHistories={new Map()}
                onUpdateChatHistories={vi.fn()}
                onAddToStack={vi.fn()}
            />
        );

        fireEvent.click(screen.getByText('Deep Web'));
        fireEvent.change(screen.getByPlaceholderText('Ask Deep Web about Needtobreathe...'), { target: { value: 'tell me more' } });
        fireEvent.click(screen.getByTitle('Send'));

        const confirmBtn = await screen.findByTestId('token-authorize-button');
        expect(confirmBtn).not.toBeDisabled();
        expect(confirmBtn.textContent?.trim()).toBe('Confirm');

        fireEvent.click(confirmBtn);

        // While unlock callable promise is pending:
        expect(confirmBtn).toBeDisabled();
        expect(confirmBtn).toHaveTextContent('Unlocking...');

        // Resolve unlock
        await act(async () => {
            resolveUnlock({ data: { sessionId: 'dw-session-123', remainingMessages: 3 } });
        });
    });

    it('resets liveMessageCount quota on 401/403/SESSION_EXHAUSTED rejection and displays session expiry message', async () => {
        const mockUnlockFn = vi.fn().mockResolvedValue({ data: { sessionId: 'dw-session-expired', remainingMessages: 3 } });
        mockHttpsCallable.mockReturnValue(mockUnlockFn);
        (streamNodeChat as any).mockRejectedValueOnce(new Error('403 SESSION_EXHAUSTED'));

        const mockNode = { id: 'needtobreathe-us', type: 'artist' as const, label: 'Needtobreathe' };
        const mockDetails = { summary: 'Rock band', details: { artist: 'Needtobreathe' }, links: [] };
        const detailsCache = new Map([['needtobreathe-us', mockDetails as any]]);
        const onUpdateChatHistories = vi.fn();

        render(
            <DetailsPanel
                projectId="mock-proj-1"
                selectedNode={mockNode}
                activeNodes={[mockNode]}
                tokenBalance={25}
                isAdmin={false}
                detailsCache={detailsCache}
                loadingNodeIds={new Set<string>()}
                onTogglePinNode={vi.fn()}
                pinnedNodes={new Set<string>()}
                onRefreshNode={vi.fn()}
                error={null}
                systemError={null}
                graphData={{ nodes: [mockNode], links: [] }}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={vi.fn()}
                isCollapsed={false}
                onToggleCollapse={vi.fn()}
                isSmallScreen={false}
                onNodeClick={vi.fn()}
                onNavigate={vi.fn()}
                isGlobalLoading={false}
                onCancelGlobalLoading={vi.fn()}
                unreadCount={0}
                isActive={true}
                isMagazineViewOpen={false}
                onMagazineViewToggle={vi.fn()}
                chatHistories={new Map()}
                onUpdateChatHistories={onUpdateChatHistories}
                onAddToStack={vi.fn()}
            />
        );

        // Switch to Deep Web mode
        fireEvent.click(screen.getByText('Deep Web'));

        // Type query in chat input
        const chatInput = screen.getByPlaceholderText('Ask Deep Web about Needtobreathe...');
        fireEvent.change(chatInput, { target: { value: 'what is their latest release?' } });
        fireEvent.click(screen.getByTitle('Send'));

        // Confirm passwordless 3-Token unlock
        const confirmBtn = await screen.findByTestId('token-authorize-button');
        fireEvent.click(confirmBtn);

        // Wait for error handling
        await waitFor(() => {
            expect(onUpdateChatHistories).toHaveBeenCalledTimes(2);
            const rawArgs = onUpdateChatHistories.mock.calls[1][0];
            const lastCallMap = typeof rawArgs === 'function' ? rawArgs(new Map()) : rawArgs;
            const messages = lastCallMap.get('needtobreathe-us');
            const lastMessage = messages[messages.length - 1];
            expect(lastMessage.text).toContain('Deep Web session expired or unauthorized');
        });
    });

    it('preserves active Deep Connections session and rolls back liveMessageCount on transient/401 error so retry does not double-charge 3 Tokens', async () => {
        const mockUnlockFn = vi.fn().mockResolvedValue({ data: { sessionId: 'dw-session-fiddlehead', remainingMessages: 3 } });
        mockHttpsCallable.mockReturnValue(mockUnlockFn);
        (streamNodeChat as any)
            .mockRejectedValueOnce(new Error('401 Invalid or expired authentication token'))
            .mockImplementationOnce(async (_node: any, _hist: any, _msg: string, _graph: any, onChunk: (t: string) => void) => {
                onChunk('Fiddlehead toured extensively across the Northeast.');
                return 'Fiddlehead toured extensively across the Northeast.';
            });

        const mockNode = { id: 'fiddlehead-us', type: 'artist' as const, label: 'Fiddlehead' };
        const mockDetails = { summary: 'Post-hardcore band', details: { artist: 'Fiddlehead' }, links: [] };
        const detailsCache = new Map([['fiddlehead-us', mockDetails as any]]);
        const onUpdateChatHistories = vi.fn();

        render(
            <DetailsPanel
                projectId="mock-proj-1"
                selectedNode={mockNode}
                activeNodes={[mockNode]}
                tokenBalance={88}
                isAdmin={false}
                detailsCache={detailsCache}
                loadingNodeIds={new Set<string>()}
                onTogglePinNode={vi.fn()}
                pinnedNodes={new Set<string>()}
                onRefreshNode={vi.fn()}
                error={null}
                systemError={null}
                graphData={{ nodes: [mockNode], links: [] }}
                libraryArtists={[]}
                seedArtists={[]}
                onAddArtist={vi.fn()}
                isCollapsed={false}
                onToggleCollapse={vi.fn()}
                isSmallScreen={false}
                onNodeClick={vi.fn()}
                onNavigate={vi.fn()}
                isGlobalLoading={false}
                onCancelGlobalLoading={vi.fn()}
                unreadCount={0}
                isActive={true}
                isMagazineViewOpen={false}
                onMagazineViewToggle={vi.fn()}
                chatHistories={new Map()}
                onUpdateChatHistories={onUpdateChatHistories}
                onAddToStack={vi.fn()}
            />
        );

        // Switch to Deep Web mode
        fireEvent.click(screen.getByText('Deep Web'));

        // Send 1st message -> triggers 3-Token unlock modal
        const chatInput = screen.getByPlaceholderText('Ask Deep Web about Fiddlehead...');
        fireEvent.change(chatInput, { target: { value: 'have they toured with spaced?' } });
        fireEvent.click(screen.getByTitle('Send'));

        const confirmBtn = await screen.findByTestId('token-authorize-button');
        fireEvent.click(confirmBtn);

        await waitFor(() => {
            expect(mockUnlockFn).toHaveBeenCalledTimes(1);
            expect(streamNodeChat).toHaveBeenCalledTimes(1);
        });

        // Verify counter rolled back to 0 / 3 Messages (0 used) and session is preserved
        expect(await screen.findByText('0 / 3 Messages')).toBeInTheDocument();

        // Retry sending the message — should NOT open TokenConfirmationDialog or call unlockDeepWebSessionCallable a 2nd time!
        fireEvent.change(chatInput, { target: { value: 'have they toured with spaced?' } });
        fireEvent.click(screen.getByTitle('Send'));

        await waitFor(() => {
            expect(streamNodeChat).toHaveBeenCalledTimes(2);
        });
        expect(mockUnlockFn).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('token-authorize-button')).not.toBeInTheDocument();
        expect(await screen.findByText('1 / 3 Messages')).toBeInTheDocument();
    });

    it('expands mobile style breakdown when tapped and collapses on click/pointerdown outside', async () => {
        const mockNode = { id: 'needtobreathe-us', type: 'artist', label: 'NEEDTOBREATHE' };
        const mockDetails = {
            summary: 'American rock band.',
            details: {
                artist: 'NEEDTOBREATHE',
                genre: 'Alternative Rock',
                origin: 'Seneca, South Carolina',
                founded: '2001'
            },
            links: []
        };
        const mockUserTaste = [
            {
                id: 'taste-1',
                name: 'Rock',
                isActive: true,
                color: 'purple',
                favoriteGenre: 'Alternative Rock',
                style: 'Southern Rock',
                favoriteOrigin: 'Seneca, South Carolina',
                eraMin: 2001,
                eraMax: null
            }
        ];

        render(
            <div>
                <div data-testid="outside-element">Outside Area</div>
                <NodeDetailsCard
                    node={mockNode as any}
                    details={mockDetails as any}
                    isLoading={false}
                    isGlobalLoading={false}
                    graphData={{ nodes: [mockNode], links: [] } as any}
                    libraryArtists={[]}
                    seedArtists={[]}
                    onAddArtist={() => { }}
                    isSmallScreen={true}
                    onNodeClick={() => { }}
                    onNavigate={() => { }}
                    chatHistory={[]}
                    onSendMessage={() => { }}
                    isChatLoading={false}
                    chatMode="instant"
                    onChatModeChange={() => { }}
                    liveMessageCount={0}
                    userTaste={mockUserTaste as any}
                />
            </div>
        );

        // Initially on mobile view, MarkerInkPopover is not rendered and legacy bar meter is absent
        expect(screen.queryByTestId('markers-meter-section')).toBeNull();
        expect(screen.queryByTestId('marker-ink-popover')).not.toBeInTheDocument();

        // Tap the matched Genre ink loop directly to solo and show the popover
        const genreLoop = screen.getByTestId('metadata-loop-genre');
        fireEvent.click(genreLoop);

        // Popover showing the matching Marker name should now be rendered
        expect(await screen.findByTestId('marker-ink-popover')).toBeInTheDocument();
        expect(screen.getByText('Rock')).toBeInTheDocument();

        // Touch-scroll (pointerdown -> pointermove > 8px -> pointerup) must NOT dismiss
        const outsideElement = screen.getByTestId('outside-element');
        fireEvent.pointerDown(outsideElement, { pointerId: 1, clientX: 20, clientY: 20 });
        fireEvent.pointerMove(outsideElement, { pointerId: 1, clientX: 20, clientY: 60 });
        fireEvent.pointerUp(outsideElement, { pointerId: 1, clientX: 20, clientY: 60 });
        expect(screen.getByTestId('marker-ink-popover')).toBeInTheDocument();

        // Explicit tap outside element dismisses popover and solo focus
        fireEvent.pointerDown(outsideElement, { pointerId: 2, clientX: 20, clientY: 20 });
        fireEvent.pointerUp(outsideElement, { pointerId: 2, clientX: 21, clientY: 21 });

        await waitFor(() => {
            expect(screen.queryByTestId('marker-ink-popover')).not.toBeInTheDocument();
        });
    });

    describe('Architecture V45.1 — Style Bar Canonical Matching & Zero Prose Bleed', () => {
        const mockNode = { id: 'the-jealous-sound-us', type: 'artist', label: 'The Jealous Sound' };
        const mockDetailsWithCanonicalStyle = {
            summary: 'The Jealous Sound was an American indie rock band from Los Angeles, California.',
            recommendationReason: 'The Jealous Sound defined the early 2000s transition from aggressive post-hardcore into articulate, highly melodic indie rock through impeccably crafted guitar work and emotional songwriting.',
            details: {
                artist: 'The Jealous Sound',
                genre: 'Emo / Indie Rock',
                style: 'Melodic',
                origin: 'Los Angeles, USA',
                founded: '2000'
            },
            links: []
        };

        it('strictly matches canonical details.details.style without bleeding into recommendationReason or summary prose (0/5 hits for Nails, 1/1 hits for Melodic profile)', async () => {
            const mockUserTaste = [
                {
                    id: 'nails-profile',
                    name: 'Nails',
                    isActive: true,
                    color: 'teal',
                    favoriteLabel: 'Southern Lord',
                    favoriteGenre: 'Metallic Hardcore',
                    style: 'Aggressive',
                    favoriteOrigin: 'Oxnard, California, USA',
                    eraMin: 2007,
                    eraMax: null
                },
                {
                    id: 'melodic-profile',
                    name: 'Melodic Only',
                    isActive: true,
                    color: 'purple',
                    favoriteLabel: '',
                    favoriteGenre: '',
                    style: 'Melodic',
                    favoriteOrigin: '',
                    eraMin: null,
                    eraMax: null
                }
            ];

            render(
                <NodeDetailsCard
                    node={mockNode as any}
                    details={mockDetailsWithCanonicalStyle as any}
                    isLoading={false}
                    isGlobalLoading={false}
                    graphData={{ nodes: [mockNode], links: [] } as any}
                    libraryArtists={[]}
                    seedArtists={[]}
                    onAddArtist={() => { }}
                    isSmallScreen={false}
                    onNodeClick={() => { }}
                    onNavigate={() => { }}
                    chatHistory={[]}
                    onSendMessage={() => { }}
                    isChatLoading={false}
                    chatMode="instant"
                    onChatModeChange={() => { }}
                    liveMessageCount={0}
                    userTaste={mockUserTaste as any}
                />
            );

            // Nails profile has canonical Style "Aggressive", while this node's canonical style is "Melodic".
            // Even though recommendationReason contains "aggressive", Melodic Only matches and Nails does NOT.
            const styleLoop = await screen.findByTestId('metadata-loop-style');
            expect(styleLoop).toHaveAttribute('data-marker-names', 'Melodic Only');
            expect(styleLoop).toHaveAttribute('data-visible-strokes', '1');
            expect(screen.queryByTestId('markers-meter-section')).toBeNull();
        });

        it('falls back cleanly to checking genre, summary, and recommendationReason for legacy unhydrated nodes where details.details.style is undefined', async () => {
            const mockLegacyNode = { id: 'legacy-band-us', type: 'artist', label: 'Legacy Band' };
            const mockLegacyDetails = {
                summary: 'Formed in 1998, this underground band pioneered heavy breakdowns.',
                recommendationReason: 'Known for their raw and aggressive post-hardcore sound.',
                details: {
                    artist: 'Legacy Band',
                    genre: 'Post-Hardcore',
                    // style is intentionally undefined/missing
                    origin: 'Chicago, USA',
                    founded: '1998'
                },
                links: []
            };

            const mockUserTaste = [
                {
                    id: 'aggressive-taste',
                    name: 'Aggressive Seeker',
                    isActive: true,
                    color: 'orange',
                    favoriteLabel: '',
                    favoriteGenre: '',
                    style: 'Aggressive',
                    favoriteOrigin: '',
                    eraMin: null,
                    eraMax: null
                }
            ];

            render(
                <NodeDetailsCard
                    node={mockLegacyNode as any}
                    details={mockLegacyDetails as any}
                    isLoading={false}
                    isGlobalLoading={false}
                    graphData={{ nodes: [mockLegacyNode], links: [] } as any}
                    libraryArtists={[]}
                    seedArtists={[]}
                    onAddArtist={() => { }}
                    isSmallScreen={false}
                    onNodeClick={() => { }}
                    onNavigate={() => { }}
                    chatHistory={[]}
                    onSendMessage={() => { }}
                    isChatLoading={false}
                    chatMode="instant"
                    onChatModeChange={() => { }}
                    liveMessageCount={0}
                    userTaste={mockUserTaste as any}
                />
            );

            // Because style is undefined on the legacy node, the fallback activates and underlines "aggressive" in the quote/bio.
            await waitFor(() => {
                const quoteEl = screen.getByTestId('curator-summary-quote');
                expect(quoteEl.querySelector('[data-marker-annotation="underline"]')).not.toBeNull();
            });
            expect(screen.queryByTestId('markers-meter-section')).toBeNull();
        });
    });

    describe('Magazine button conditional visibility', () => {
        const mockNode = { id: 'spaced-us', type: 'artist' as const, label: 'Spaced' };
        const mockDetails = { summary: 'Hardcore punk band from Buffalo, NY', details: { artist: 'Spaced' }, links: [] };
        const defaultProps = {
            selectedNode: mockNode,
            activeNodes: [mockNode],
            detailsCache: new Map([['spaced-us', mockDetails as any]]),
            loadingNodeIds: new Set<string>(),
            onTogglePinNode: vi.fn(),
            pinnedNodes: new Set<string>(),
            onRefreshNode: vi.fn(),
            error: null,
            systemError: null,
            graphData: { nodes: [mockNode], links: [] },
            libraryArtists: [],
            seedArtists: ['Spaced'],
            onAddArtist: vi.fn(),
            isCollapsed: false,
            onToggleCollapse: vi.fn(),
            isSmallScreen: false,
            onNodeClick: vi.fn(),
            onNavigate: vi.fn(),
            isGlobalLoading: false,
            onCancelGlobalLoading: vi.fn(),
            unreadCount: 0,
            isActive: true,
            isMagazineViewOpen: false,
            onMagazineViewToggle: vi.fn(),
            chatHistories: new Map(),
            onUpdateChatHistories: vi.fn(),
            onAddToStack: vi.fn(),
        };

        it('suppresses Magazine button while isGlobalLoading is true (initial synthesis / graph mapping)', () => {
            render(<DetailsPanel {...defaultProps} isGlobalLoading={true} />);
            expect(screen.queryByRole('button', { name: /zine/i })).not.toBeInTheDocument();
        });

        it('suppresses Zine button when activeNodes is empty', () => {
            render(<DetailsPanel {...defaultProps} activeNodes={[]} selectedNode={null} />);
            expect(screen.queryByRole('button', { name: /zine/i })).not.toBeInTheDocument();
        });

        it('suppresses Zine button while the active profile details are loading', () => {
            render(<DetailsPanel {...defaultProps} loadingNodeIds={new Set(['spaced-us'])} />);
            expect(screen.queryByRole('button', { name: /zine/i })).not.toBeInTheDocument();
        });

        it('renders Zine button when graph mapping is complete and active profile is displayed', () => {
            render(<DetailsPanel {...defaultProps} />);
            expect(screen.getByRole('button', { name: /zine/i })).toBeInTheDocument();
        });

        it('renders Create Your Zcene empty state instead of stuck Scanning live cultural archives spinner when Box 4 is cancelled on an empty graph with staged seedArtists', () => {
            render(
                <DetailsPanel
                    {...defaultProps}
                    selectedNode={null}
                    activeNodes={[]}
                    detailsCache={new Map()}
                    loadingNodeIds={new Set()}
                    graphData={{ nodes: [], links: [] }}
                    seedArtists={['Korn']}
                    isGlobalLoading={false}
                />
            );
            expect(screen.getByText('Create Your Zcene')).toBeInTheDocument();
            expect(screen.queryByText(/Scanning live cultural archives/i)).not.toBeInTheDocument();
        });

        it('stably orders artists before record labels in pagination dots preserving traversal order', () => {
            const artist1 = { id: 'spaced-us', type: 'artist' as const, label: 'Spaced' };
            const label1 = { id: 'revelation-records', type: 'label' as const, label: 'Revelation Records' };
            const artist2 = { id: 'scowl-us', type: 'artist' as const, label: 'Scowl' };
            const detailsMap = new Map([
                ['spaced-us', { summary: 'Spaced summary', details: { artist: 'Spaced' }, links: [] } as any],
                ['revelation-records', { summary: 'Revelation summary', details: { label: 'Revelation Records' }, links: [] } as any],
                ['scowl-us', { summary: 'Scowl summary', details: { artist: 'Scowl' }, links: [] } as any],
            ]);

            // Feed raw activeNodes with label randomly interleaved between artists
            const { container } = render(
                <DetailsPanel
                    {...defaultProps}
                    selectedNode={artist1}
                    activeNodes={[artist1, label1, artist2]}
                    detailsCache={detailsMap}
                />
            );

            // Locate dot titles in the pagination track
            const dotElements = container.querySelectorAll('.scrollbar-hide [title]');
            const dotTitles = Array.from(dotElements)
                .map(el => el.getAttribute('title'))
                .filter(title => title && (title.includes('Spaced') || title.includes('Revelation') || title.includes('Scowl')));

            // Artists must precede Labels, and Spaced must precede Scowl
            expect(dotTitles).toEqual([
                'Spaced',
                'Scowl',
                'Revelation',
            ]);
        });

        it('renders Multi-Scene Zine view without throwing when scene.seedArtists is a "::"-delimited string (e.g. "Sense Field::Reason To Believe")', () => {
            const artist1 = { id: 'sense-field-us', type: 'artist' as const, label: 'Sense Field' };
            const artist2 = { id: 'reason-to-believe-us', type: 'artist' as const, label: 'Reason To Believe' };
            const artist3 = { id: 'jimmy-eat-world-us', type: 'artist' as const, label: 'Jimmy Eat World' };
            const detailsMap = new Map([
                ['sense-field-us', { summary: 'Sense Field pioneered melodic post-hardcore.', details: { artist: 'Sense Field', origin: 'Los Angeles, USA', genre: 'Post-Hardcore' }, links: [] } as any],
                ['reason-to-believe-us', { summary: 'Reason To Believe bridged hardcore and melody.', details: { artist: 'Reason To Believe', origin: 'Orange County, USA', genre: 'Hardcore Punk' }, links: [] } as any],
                ['jimmy-eat-world-us', { summary: 'Jimmy Eat World defined 2000s alternative emo.', details: { artist: 'Jimmy Eat World', origin: 'Mesa, Arizona, USA', genre: 'Emo' }, links: [] } as any],
            ]);

            const mockScenes: any[] = [
                {
                    id: 'scene-1',
                    sceneId: 'scene-1',
                    sceneIndex: 0,
                    title: 'Scene 1',
                    seedArtists: 'Sense Field::Reason To Believe',
                    seedIds: ['sense-field-us', 'reason-to-believe-us'],
                    synthesisRationale: 'Scene 1 explores Southern California post-hardcore roots.',
                    graphData: {
                        nodes: [artist1, artist2],
                        links: [],
                    },
                },
                {
                    id: 'scene-2',
                    sceneId: 'scene-2',
                    sceneIndex: 1,
                    title: 'Scene 2',
                    seedArtists: 'Jimmy Eat World',
                    seedIds: ['jimmy-eat-world-us'],
                    synthesisRationale: 'Scene 2 traces the Arizona emo crossover.',
                    graphData: {
                        nodes: [artist3],
                        links: [],
                    },
                },
            ];

            render(
                <DetailsPanel
                    {...defaultProps}
                    selectedNode={artist1}
                    activeNodes={[artist1, artist2, artist3]}
                    detailsCache={detailsMap}
                    seedArtists={['Sense Field', 'Reason To Believe']}
                    scenes={mockScenes}
                    activeSceneId="scene-1"
                    overarchingRationale="Overarching editorial connecting Sense Field, Reason To Believe, and Jimmy Eat World."
                    isMagazineViewOpen={true}
                />
            );

            // Verify stacked Zine renders both Scene breakdown headers with formatted "::"-delimited seedArtists without throwing
            const scene1 = screen.getByTestId('zine-scene-section-scene-1');
            const scene2 = screen.getByTestId('zine-scene-section-scene-2');
            expect(scene1.textContent).toContain('ROOTSSense Field, Reason To Believe');
            expect(scene2.textContent).toContain('ROOTSJimmy Eat World');
            expect(screen.getByRole('heading', { name: 'Sense Field, Reason To Believe', level: 2 })).toBeInTheDocument();
            expect(screen.getByRole('heading', { name: 'Jimmy Eat World', level: 2 })).toBeInTheDocument();
        });

        describe('Multi-Scene Scene Membership & ROOT Badge Parity ([Rule 29], [Rule 44])', () => {
            const ptw: any = { id: 'poison-the-well-us', label: 'Poison The Well', type: 'artist', isSeed: true };
            const shai: any = { id: 'shai-hulud-us', label: 'Shai Hulud', type: 'artist' };
            const harms: any = { id: 'harms-way-us', label: "Harm's Way", type: 'artist', isSeed: true };
            const toKill: any = { id: 'to-kill-it', label: 'To Kill', type: 'artist', isSeed: true };
            const bridgeLabel: any = { id: 'closed-casket', label: 'Closed Casket Activities', type: 'label' };

            const multiScenes: any[] = [
                {
                    id: 'scene-1',
                    sceneId: 'scene-1',
                    sceneIndex: 0,
                    title: 'Poison The Well',
                    seedArtists: 'Poison The Well',
                    curatedSeedArtists: 'Poison The Well',
                    seedIds: ['poison-the-well-us'],
                    graphData: {
                        nodes: [ptw, shai, bridgeLabel],
                        links: [],
                    },
                },
                {
                    id: 'scene-2',
                    sceneId: 'scene-2',
                    sceneIndex: 1,
                    title: "Harm's Way",
                    seedArtists: "Harm's Way",
                    curatedSeedArtists: "Harm's Way",
                    seedIds: ['harms-way-us'],
                    graphData: {
                        nodes: [harms, bridgeLabel],
                        links: [],
                    },
                },
                {
                    id: 'scene-3',
                    sceneId: 'scene-3',
                    sceneIndex: 2,
                    title: 'To Kill',
                    seedArtists: 'To Kill',
                    curatedSeedArtists: 'To Kill',
                    seedIds: ['to-kill-it'],
                    graphData: {
                        nodes: [toKill],
                        links: [],
                    },
                },
            ];

            const detailsCache = new Map<string, any>([
                ['poison-the-well-us', { summary: 'PTW summary with enough characters for rich data display test', imageUrl: 'https://example.com/ptw.jpg', details: { artist: 'Poison The Well' } }],
                ['shai-hulud-us', { summary: 'Shai summary with enough characters for rich data display test', imageUrl: 'https://example.com/shai.jpg', details: { artist: 'Shai Hulud' } }],
                ['harms-way-us', { summary: 'Harms summary with enough characters for rich data display test', imageUrl: 'https://example.com/harms.jpg', details: { artist: "Harm's Way" } }],
                ['to-kill-it', { summary: 'To Kill summary with enough characters for rich data display test', imageUrl: 'https://example.com/tokill.jpg', details: { artist: 'To Kill' } }],
                ['closed-casket', { summary: 'CCA summary with enough characters for rich data display test', details: { name: 'Closed Casket Activities' } }],
            ]);

            it('renders separate SCENE 1 and SCENE 2 pills for shared cards in multi-scene project', () => {
                render(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, shai, harms, toKill, bridgeLabel]}
                        detailsCache={detailsCache}
                        seedArtists={['Poison The Well']}
                        scenes={multiScenes}
                        isMagazineViewOpen={true}
                    />
                );

                // Section header badges in Zine view
                expect(screen.getAllByText('SCENE 1').length).toBeGreaterThan(0);
                expect(screen.getAllByText('SCENE 2').length).toBeGreaterThan(0);
                expect(screen.getAllByText('SCENE 3').length).toBeGreaterThan(0);
                expect(screen.queryByText('SCENE 1 & 2')).not.toBeInTheDocument();

                // Shared card ("Closed Casket Activities") renders hairline-separated SCENE 1, SCENE 2, and LABEL (zero pill soup)
                const bridgePills = screen
                    .getAllByTestId('zine-expanded-pills')
                    .find(el => el.parentElement?.textContent?.includes('Closed Casket Activities'))!;
                const bridgeTextLabels = Array.from(bridgePills.querySelectorAll('span'))
                    .filter(s => s.getAttribute('data-hairline') !== 'true' && s.children.length === 0)
                    .map(s => s.textContent?.trim());
                expect(bridgeTextLabels).toEqual([
                    'SCENE 1',
                    'SCENE 2',
                    'LABEL',
                ]);

                // Verify print-safe border-l hairline dividers between scene kicker items (no neutral rounded-full pill)
                expect(bridgePills.querySelectorAll('[data-hairline="true"]').length).toBe(2);
                const sceneItem = Array.from(bridgePills.querySelectorAll('span')).find(s => s.textContent === 'SCENE 1')!;
                expect(sceneItem).not.toHaveClass('rounded-full');
                expect(sceneItem).not.toHaveClass('bg-zinc-800/60');
            });

            it('resolves custom scene names as separate pills and preserves literal & inside a scene name', () => {
                const customNamedScenes = [
                    { ...multiScenes[0], customName: 'PTW' },
                    { ...multiScenes[1], customName: "Harm's Way" },
                    multiScenes[2],
                ];

                const { rerender } = render(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, shai, harms, toKill, bridgeLabel]}
                        detailsCache={detailsCache}
                        seedArtists={['Poison The Well']}
                        scenes={customNamedScenes}
                        isMagazineViewOpen={true}
                    />
                );

                // Section header badges in Zine view are strictly positional SCENE N while chapter headlines show customName
                expect(screen.getAllByText('SCENE 1').length).toBeGreaterThan(0);
                expect(screen.getAllByText('SCENE 2').length).toBeGreaterThan(0);
                expect(screen.getAllByText('SCENE 3').length).toBeGreaterThan(0);
                expect(screen.getByTestId('zine-heading-scene-1')).toHaveTextContent('PTW');
                expect(screen.getByTestId('zine-heading-scene-2')).toHaveTextContent("Harm's Way");

                // Shared card renders separate hairline labels instead of joining with &
                expect(screen.queryByText("PTW & HARM'S WAY")).not.toBeInTheDocument();
                const bridgePills = screen
                    .getAllByTestId('zine-expanded-pills')
                    .find(el => el.parentElement?.textContent?.includes('Closed Casket Activities'))!;
                expect(
                    Array.from(bridgePills.querySelectorAll('span'))
                        .filter(s => s.getAttribute('data-hairline') !== 'true' && s.children.length === 0)
                        .map(s => s.textContent?.trim())
                ).toEqual([
                    'PTW',
                    "HARM'S WAY",
                    'LABEL',
                ]);

                // Custom scene name containing & stays intact inside its own label
                rerender(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, shai, harms, toKill, bridgeLabel]}
                        detailsCache={detailsCache}
                        seedArtists={['Poison The Well']}
                        scenes={[
                            { ...multiScenes[0], customName: 'R&B & Soul' },
                            { ...multiScenes[1], customName: 'Bridge Scene' },
                            multiScenes[2],
                        ]}
                        isMagazineViewOpen={true}
                    />
                );
                const ampersandBridgePills = screen
                    .getAllByTestId('zine-expanded-pills')
                    .find(el => el.parentElement?.textContent?.includes('Closed Casket Activities'))!;
                expect(
                    Array.from(ampersandBridgePills.querySelectorAll('span'))
                        .filter(s => s.getAttribute('data-hairline') !== 'true' && s.children.length === 0)
                        .map(s => s.textContent?.trim())
                ).toEqual([
                    'R&B & SOUL',
                    'BRIDGE SCENE',
                    'LABEL',
                ]);
            });

            it('resolves mixed custom and default names as separate PTW and SCENE 2 pills', () => {
                const mixedScenes = [
                    { ...multiScenes[0], customName: 'PTW' },
                    multiScenes[1], // default Scene 2
                ];

                render(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, shai, harms, bridgeLabel]}
                        detailsCache={detailsCache}
                        seedArtists={['Poison The Well']}
                        scenes={mixedScenes}
                        isMagazineViewOpen={true}
                    />
                );

                expect(screen.queryByText('PTW & SCENE 2')).not.toBeInTheDocument();
                const bridgePills = screen
                    .getAllByTestId('zine-expanded-pills')
                    .find(el => el.parentElement?.textContent?.includes('Closed Casket Activities'))!;
                expect(
                    Array.from(bridgePills.querySelectorAll('span'))
                        .filter(s => s.getAttribute('data-hairline') !== 'true' && s.children.length === 0)
                        .map(s => s.textContent?.trim())
                ).toEqual([
                    'PTW',
                    'SCENE 2',
                    'LABEL',
                ]);
            });

            it('renders curatedSceneName as separate pills for Deep Cuts membership badges while keeping SCENE N pill non-repetitive', () => {
                const curatedNamedScenes = [
                    { ...multiScenes[0], curatedSceneName: '90s NYHC' },
                    { ...multiScenes[1], customName: 'Bridge Scene', curatedSceneName: 'Heavy Bridge' },
                    multiScenes[2],
                ];

                render(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, shai, harms, bridgeLabel]}
                        detailsCache={detailsCache}
                        seedArtists={['Poison The Well']}
                        scenes={curatedNamedScenes}
                        isMagazineViewOpen={true}
                    />
                );

                // Zine pill stays SCENE 1 while headline shows 90s NYHC (zero repetition)
                expect(screen.getByText('SCENE 1')).toBeInTheDocument();
                expect(screen.getByTestId('zine-heading-scene-1')).toHaveTextContent('90s NYHC');
                // Bridge Scene preserves customName ('Bridge Scene') ahead of curatedSceneName
                expect(screen.getByTestId('zine-heading-scene-2')).toHaveTextContent('Bridge Scene');
                // Deep Cuts membership kicker emits separate hairline labels for curatedSceneName and Bridge Scene
                expect(screen.queryByText('90S NYHC & BRIDGE SCENE')).not.toBeInTheDocument();
                const bridgePills = screen
                    .getAllByTestId('zine-expanded-pills')
                    .find(el => el.parentElement?.textContent?.includes('Closed Casket Activities'))!;
                expect(
                    Array.from(bridgePills.querySelectorAll('span'))
                        .filter(s => s.getAttribute('data-hairline') !== 'true' && s.children.length === 0)
                        .map(s => s.textContent?.trim())
                ).toEqual([
                    '90S NYHC',
                    'BRIDGE SCENE',
                    'LABEL',
                ]);
            });

            it('renders ROOT badge for seed artists across all scenes (multi-scene ROOT badge parity)', () => {
                render(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, shai, harms, toKill]}
                        detailsCache={detailsCache}
                        seedArtists={['Poison The Well']}
                        scenes={multiScenes}
                        isMagazineViewOpen={true}
                    />
                );

                const rootBadges = screen.getAllByText('ROOT');
                expect(rootBadges.length).toBe(3);
            });

            it('uses slimmer mobile pagination bar with 44px arrow touch halo and smaller curator quote in panel mode only', () => {
                const quoteCache = new Map<string, any>([
                    ['poison-the-well-us', { recommendationReason: 'A cornerstone of melodic metallic hardcore.', summary: 'PTW summary with enough characters for rich data display test', imageUrl: 'https://example.com/ptw.jpg', details: { artist: 'Poison The Well' } }],
                    ['shai-hulud-us', { summary: 'Shai summary with enough characters for rich data display test', imageUrl: 'https://example.com/shai.jpg', details: { artist: 'Shai Hulud' } }],
                ]);

                const { rerender } = render(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, shai]}
                        detailsCache={quoteCache}
                        seedArtists={['Poison The Well']}
                        scenes={[multiScenes[0]]}
                        isMagazineViewOpen={false}
                    />
                );

                const paginationBar = screen.getByTestId('deep-cuts-pagination-bar');
                expect(paginationBar).toHaveClass('relative', 'z-50', 'py-0.5', 'md:py-2');
                for (const arrowId of ['deep-cuts-pagination-prev', 'deep-cuts-pagination-next']) {
                    const arrow = screen.getByTestId(arrowId);
                    expect(arrow).toHaveClass(
                        'relative',
                        'before:-inset-x-1.5',
                        'before:-top-0.5',
                        'before:-bottom-2.5',
                        'md:before:hidden'
                    );
                }

                const panelQuotes = screen.getAllByTestId('curator-summary-quote');
                expect(panelQuotes.length).toBeGreaterThan(0);
                for (const q of panelQuotes) {
                    expect(q).toHaveClass('text-base', 'md:text-lg', 'leading-snug');
                    expect(q).not.toHaveClass('text-xl');
                }

                rerender(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, shai]}
                        detailsCache={quoteCache}
                        seedArtists={['Poison The Well']}
                        scenes={[multiScenes[0]]}
                        isMagazineViewOpen={true}
                    />
                );

                const zineQuotes = screen.getAllByTestId('curator-summary-quote');
                expect(zineQuotes.length).toBeGreaterThan(0);
                for (const q of zineQuotes) {
                    expect(q).toHaveClass('text-xl', 'leading-tight');
                    expect(q).not.toHaveClass('text-base');
                }
            });

            it('suppresses SCENE badge when project has only 1 populated scene', () => {
                render(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, shai]}
                        detailsCache={detailsCache}
                        seedArtists={['Poison The Well']}
                        scenes={[multiScenes[0]]}
                        isMagazineViewOpen={true}
                    />
                );

                expect(screen.queryByText(/^SCENE/)).not.toBeInTheDocument();
            });
        });

        describe('Mobile Zine Heading Scale Alignment', () => {
            const ptw: any = { id: 'poison-the-well-us', label: 'Poison The Well', type: 'artist', isSeed: true };
            const harms: any = { id: 'harms-way-us', label: "Harm's Way", type: 'artist', isSeed: true };
            const detailsCache = new Map([
                ['poison-the-well-us', { summary: 'Poison The Well details', details: { artist: 'Poison The Well' } }],
                ['harms-way-us', { summary: "Harm's Way details", details: { artist: "Harm's Way" } }]
            ]);

            it('renders responsive classes on single-scene Zine H1 (text-4xl lg:text-7xl font-bold tracking-tighter)', () => {
                render(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw]}
                        detailsCache={detailsCache}
                        seedArtists={['Poison The Well']}
                        scenes={[]}
                        projectName="Dashboard Confessional"
                        graphData={{
                            nodes: [ptw],
                            links: [],
                            synthesisRationale: 'Single scene rationale for testing heading scale.'
                        } as any}
                        isMagazineViewOpen={true}
                    />
                );

                const h1 = screen.getByRole('heading', { level: 1, name: 'Dashboard Confessional' });
                expect(h1).toHaveClass('text-4xl');
                expect(h1).toHaveClass('lg:text-7xl');
                expect(h1).toHaveClass('font-bold');
                expect(h1).toHaveClass('tracking-tighter');
            });

            it('renders responsive classes on multi-scene overarching H1 and per-scene H2', () => {
                const multiScenes: any[] = [
                    {
                        id: 'scene-1',
                        sceneId: 'scene-1',
                        title: 'Poison The Well',
                        seedArtists: 'Poison The Well',
                        synthesisRationale: 'Scene 1 editorial.',
                        graphData: { nodes: [ptw], links: [] }
                    },
                    {
                        id: 'scene-2',
                        sceneId: 'scene-2',
                        title: "Harm's Way",
                        seedArtists: "Harm's Way",
                        synthesisRationale: 'Scene 2 editorial.',
                        graphData: { nodes: [harms], links: [] }
                    }
                ];

                render(
                    <DetailsPanel
                        {...defaultProps}
                        selectedNode={ptw}
                        activeNodes={[ptw, harms]}
                        detailsCache={detailsCache}
                        seedArtists={['Poison The Well', "Harm's Way"]}
                        scenes={multiScenes}
                        projectName="Multi-Scene Sound System"
                        overarchingRationale="Overarching rationale connecting Florida and Chicago hardcore."
                        isMagazineViewOpen={true}
                    />
                );

                const overarchingH1 = screen.getByRole('heading', { level: 1, name: 'Multi-Scene Sound System' });
                expect(overarchingH1).toHaveClass('text-4xl');
                expect(overarchingH1).toHaveClass('lg:text-7xl');
                expect(overarchingH1).toHaveClass('font-bold');
                expect(overarchingH1).toHaveClass('tracking-tighter');

                const sceneH2 = screen.getByRole('heading', { level: 2, name: 'Poison The Well' });
                expect(sceneH2).toHaveClass('text-3xl');
                expect(sceneH2).toHaveClass('lg:text-5xl');
                expect(sceneH2).toHaveClass('font-bold');
                expect(sceneH2).toHaveClass('tracking-tight');
            });

            it('renders responsive classes on NodeDetailsCard heading in fullscreen Zine mode (text-3xl lg:text-5xl)', () => {
                render(
                    <NodeDetailsCard
                        node={ptw}
                        details={{ summary: 'Summary', details: { artist: 'Poison The Well' } } as any}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{ nodes: [ptw], links: [] } as any}
                        libraryArtists={[]}
                        seedArtists={['Poison The Well']}
                        onAddArtist={() => { }}
                        isSmallScreen={false}
                        onClose={() => { }}
                        onNodeClick={() => { }}
                        onNavigate={() => { }}
                        chatHistory={[]}
                        onSendMessage={() => { }}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={() => { }}
                        liveMessageCount={0}
                        isInStack={false}
                        onToggleStack={() => { }}
                        stack={[]}
                        isFullScreenMode={true}
                    />
                );

                const cardHeading = screen.getByRole('heading', { level: 3 });
                expect(cardHeading).toHaveClass('text-3xl');
                expect(cardHeading).toHaveClass('lg:text-5xl');
                expect(cardHeading).toHaveClass('font-bold');
                expect(cardHeading).toHaveClass('tracking-tight');
            });
        });
    });

    describe('Power-User Edit Zine Mode (Editorial Column Images)', () => {
        const threeParagraphMarkdown = [
            'Paragraph one explores the raw DIY basement roots of the late nineties scene.',
            'Paragraph two traces the label partnerships that carried these bands nationwide.',
            'Paragraph three synthesizes the enduring sonic legacy across later generations.'
        ].join('\n\n');

        const baseZineScenes: any[] = [
            {
                id: 'scene-1',
                sceneId: 'scene-1',
                seedArtists: 'Dashboard Confessional',
                synthesisRationale: threeParagraphMarkdown,
                graphData: {
                    nodes: [{ id: 'scene-1::dc', label: 'Dashboard Confessional', type: 'artist' }],
                    links: [],
                },
                status: 'completed',
            },
            {
                id: 'scene-2',
                sceneId: 'scene-2',
                seedArtists: 'American Football',
                synthesisRationale: 'Scene two col 1 copy.\n\nScene two col 2 copy.\n\nScene two col 3 copy.',
                graphData: {
                    nodes: [{ id: 'scene-2::af', label: 'American Football', type: 'artist' }],
                    links: [],
                },
                status: 'completed',
            },
        ];

        const baseZineGraph = {
            nodes: [
                { id: 'scene-1::dc', label: 'Dashboard Confessional', type: 'artist' },
                { id: 'scene-2::af', label: 'American Football', type: 'artist' },
            ],
            links: [],
            synthesisRationale: threeParagraphMarkdown,
        } as any;

        const baseProps = (overrides: Record<string, any> = {}) => ({
            selectedNode: baseZineGraph.nodes[0],
            activeNodes: baseZineGraph.nodes,
            detailsCache: new Map(),
            loadingNodeIds: new Set<string>(),
            onTogglePinNode: () => { },
            pinnedNodes: new Set<string>(),
            onRefreshNode: () => { },
            error: null,
            systemError: null,
            graphData: baseZineGraph,
            libraryArtists: [],
            seedArtists: ['Dashboard Confessional', 'American Football'],
            onAddArtist: () => { },
            isCollapsed: false,
            onToggleCollapse: () => { },
            isSmallScreen: false,
            onNodeClick: () => { },
            onNavigate: () => { },
            isGlobalLoading: false,
            onCancelGlobalLoading: () => { },
            unreadCount: 0,
            isActive: true,
            isMagazineViewOpen: true,
            onMagazineViewToggle: () => { },
            chatHistories: new Map(),
            onUpdateChatHistories: () => { },
            onAddToStack: () => { },
            scenes: baseZineScenes,
            overarchingRationale: threeParagraphMarkdown,
            user: { uid: 'owner-1' },
            isGuest: false,
            onUpdateZineImages: vi.fn(),
            ...overrides,
        });

        it('keeps unedited Zine rendering 100% clean (columns-3 container, zero edit chrome) in default reading mode and enforces desktop header button geometry parity', () => {
            const { container } = render(<DetailsPanel {...baseProps()} />);

            const editToggleBtn = screen.getByTestId('zine-edit-toggle-btn');
            const closeBtn = screen.getByTitle('Close Zine View');
            expect(editToggleBtn).toHaveTextContent('Edit');
            expect(editToggleBtn).toHaveClass('h-9', 'pl-3', 'pr-4', 'gap-1.5');
            expect(closeBtn).toHaveClass('h-9', 'pl-4', 'pr-3', 'gap-1.5');
            expect(screen.queryByTestId('zine-editorial-grid-overarching')).not.toBeInTheDocument();
            expect(screen.queryByText('+ Add Photo')).not.toBeInTheDocument();
            expect(screen.queryByText('+ Add Image')).not.toBeInTheDocument();
            expect(screen.queryByText('+ Add Image URL')).not.toBeInTheDocument();
            expect(container.querySelector('.columns-1.md\\:columns-2.lg\\:columns-3')).toBeInTheDocument();
        });

        it('strictly hides Edit Zine controls when viewing as guest or logged-out user', () => {
            const { rerender } = render(<DetailsPanel {...baseProps({ isGuest: true })} />);
            expect(screen.queryByTestId('zine-edit-toggle-btn')).not.toBeInTheDocument();
            expect(screen.queryByTestId('zine-edit-toggle-btn-mobile')).not.toBeInTheDocument();

            rerender(<DetailsPanel {...baseProps({ isGuest: false, user: null })} />);
            expect(screen.queryByTestId('zine-edit-toggle-btn')).not.toBeInTheDocument();

            rerender(<DetailsPanel {...baseProps({ isGuest: false, user: { uid: 'owner-1' }, onUpdateZineImages: undefined })} />);
            expect(screen.queryByTestId('zine-edit-toggle-btn')).not.toBeInTheDocument();
        });

        it('reveals 3 column-width slots in Edit Mode, validates https:// URLs, and commits valid saves to onUpdateZineImages', () => {
            const onUpdateZineImages = vi.fn();
            render(<DetailsPanel {...baseProps({ onUpdateZineImages })} />);

            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
            expect(screen.getByTestId('zine-edit-toggle-btn')).toHaveTextContent('Done');
            expect(screen.getByTestId('zine-editorial-grid-overarching')).toBeInTheDocument();
            expect(screen.getByTestId('zine-slot-add-overarching-0')).toHaveClass('aspect-[16/10]');
            expect(screen.getByTestId('zine-slot-add-overarching-1')).toHaveClass('aspect-[16/10]');
            expect(screen.getByTestId('zine-slot-add-overarching-2')).toHaveClass('aspect-[16/10]');

            // Open Column 2 slot editor
            fireEvent.click(screen.getByTestId('zine-slot-add-overarching-1'));
            const urlInput = screen.getByTestId('zine-slot-input-overarching-1');
            expect(urlInput).toHaveClass('h-10');

            // Reject insecure http:// URL
            fireEvent.change(urlInput, { target: { value: 'http://example.com/photo.jpg' } });
            fireEvent.click(screen.getByTestId('zine-slot-save-overarching-1'));
            expect(screen.getByTestId('zine-slot-error-overarching-1')).toHaveTextContent('https://');
            expect(onUpdateZineImages).not.toHaveBeenCalled();

            // Accept valid https:// URL
            fireEvent.change(urlInput, { target: { value: '  https://i.scdn.co/image/cb812efb7d836138  ' } });
            fireEvent.click(screen.getByTestId('zine-slot-save-overarching-1'));
            expect(onUpdateZineImages).toHaveBeenCalledTimes(1);
            expect(onUpdateZineImages).toHaveBeenCalledWith(
                'overarching',
                1,
                'https://i.scdn.co/image/cb812efb7d836138'
            );
        });

        it('renders editorial photos with referrerPolicy="no-referrer", loading="lazy", and interleaves images between paragraph buckets in DOM order', () => {
            render(
                <DetailsPanel
                    {...baseProps({
                        overarchingZineImages: [null, 'https://i.guim.co.uk/band.jpg', null],
                    })}
                />
            );

            const grid = screen.getByTestId('zine-editorial-grid-overarching');
            const fig = screen.getByTestId('zine-image-figure-overarching-1');
            expect(fig).toHaveClass('rounded-xl');
            expect(fig).toHaveClass('border-zinc-800/80');
            expect(fig).toHaveClass('bg-zinc-900/50');

            const img = fig.querySelector('img') as HTMLImageElement;
            expect(img).not.toBeNull();
            expect(img.getAttribute('src')).toBe('https://i.guim.co.uk/band.jpg');
            expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
            expect(img.getAttribute('loading')).toBe('lazy');

            // Verify interleaved reading order for mobile single-column stacking:
            // Col 1 paragraph comes BEFORE Col 2 image, which comes BEFORE Col 2 paragraph.
            const htmlOrder = grid.innerHTML;
            const col1Idx = htmlOrder.indexOf('Paragraph one explores');
            const col2ImgIdx = htmlOrder.indexOf('https://i.guim.co.uk/band.jpg');
            const col2TextIdx = htmlOrder.indexOf('Paragraph two traces');
            expect(col1Idx).toBeGreaterThan(-1);
            expect(col2ImgIdx).toBeGreaterThan(col1Idx);
            expect(col2TextIdx).toBeGreaterThan(col2ImgIdx);
        });

        it('collapses broken images cleanly in Reading Mode and offers Change URL + Remove recovery in Edit Mode', () => {
            const onUpdateZineImages = vi.fn();
            const singleSceneOnly = [baseZineScenes[0]];
            render(
                <DetailsPanel
                    {...baseProps({
                        scenes: [
                            {
                                ...singleSceneOnly[0],
                                zineImages: ['https://broken.example.com/missing.jpg', null, null],
                            },
                        ],
                        overarchingRationale: undefined,
                        onUpdateZineImages,
                    })}
                />
            );

            // In Reading Mode, figure initially renders, then collapses to null when onError fires
            const img = screen.getByTestId('zine-image-figure-scene-1-0').querySelector('img') as HTMLImageElement;
            fireEvent.error(img);
            expect(screen.queryByTestId('zine-image-figure-scene-1-0')).not.toBeInTheDocument();

            // Switching to Edit Mode reveals diagnostic box with Change URL and Remove actions
            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
            expect(screen.getByTestId('zine-slot-broken-scene-1-0')).toHaveTextContent('Image failed to load');

            fireEvent.click(screen.getByTestId('zine-slot-remove-scene-1-0'));
            expect(onUpdateZineImages).toHaveBeenCalledWith('scene-1', 0, null);
        });

        it('renders mobile Edit Zine button on small screens and allows editing a specific scene slot', () => {
            const onUpdateZineImages = vi.fn();
            render(
                <DetailsPanel
                    {...baseProps({
                        isSmallScreen: true,
                        scenes: [
                            baseZineScenes[0],
                            {
                                ...baseZineScenes[1],
                                zineImages: [null, null, 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTest'],
                            },
                        ],
                        onUpdateZineImages,
                    })}
                />
            );

            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn-mobile'));
            expect(screen.getByTestId('zine-edit-toggle-btn-mobile')).toHaveTextContent('Done');
            fireEvent.click(screen.getByTestId('zine-slot-remove-scene-2-2'));
            expect(onUpdateZineImages).toHaveBeenCalledWith('scene-2', 2, null);
        });

        it('fuses colon lead-in + bullet lists and pairs per-block images (including Block 4) across Desktop (3-col), Tablet (2 even/odd flex cols), and Mobile (1-col)', () => {
            const fourBlockEditorial = [
                'In Chicago, **American Football** slowed punk into twilight across shimmering telecasters and odd meters.',
                'In South Florida, **Rocking Horse Winner** traded breakdowns for soaring indie rock hooks.',
                'From that crucible, **Dashboard Confessional** turned bedroom confessions into anthems alongside Further Seems Forever.',
                'The secret architecture of this evolution relies on a few critical crossover points:\n\n* **The Get Up Kids** bridged Midwest emo into pop-punk velocity.\n* **Rainer Maria** elevated dual-vocal Midwestern indie rock.',
            ].join('\n\n');

            const images: string[] = [
                'https://i.guim.co.uk/af.jpg',
                'https://i.scdn.co/rhw.jpg',
                'https://encrypted-tbn0.gstatic.com/dc.jpg',
                'https://i.scdn.co/getupkids.jpg',
            ];

            const originalInnerWidth = window.innerWidth;
            try {
                // 1. Desktop (1280px): 3 independent vertical columns, Col 3 holds Block 3 (Image 3 + Para 3) then Block 4 (Image 4 + Lead-in + Bullets)
                Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
                fireEvent(window, new Event('resize'));
                const { rerender } = render(
                    <DetailsPanel
                        {...baseProps({
                            isSmallScreen: false,
                            overarchingRationale: fourBlockEditorial,
                            overarchingZineImages: images,
                        })}
                    />
                );

                const desktopGrid = screen.getByTestId('zine-editorial-grid-overarching');
                expect(desktopGrid).toHaveClass('grid-cols-3');
                expect(desktopGrid.children).toHaveLength(3);
                // Under dynamic balancing [[0, 1], [2], [3]], Col 1 has Block 0 + Block 1, Col 2 has Block 2, Col 3 has Block 3
                expect(desktopGrid.children[0].innerHTML).toContain('https://i.guim.co.uk/af.jpg');
                expect(desktopGrid.children[0].textContent).toContain('American Football');
                expect(desktopGrid.children[0].innerHTML).toContain('https://i.scdn.co/rhw.jpg');
                expect(desktopGrid.children[0].textContent).toContain('Rocking Horse Winner');

                expect(desktopGrid.children[1].innerHTML).toContain('https://encrypted-tbn0.gstatic.com/dc.jpg');
                expect(desktopGrid.children[1].textContent).toContain('Dashboard Confessional');

                const col3Html = desktopGrid.children[2].innerHTML;
                expect(col3Html).toContain('https://i.scdn.co/getupkids.jpg');
                expect(col3Html).toContain('The secret architecture of this evolution relies on a few critical crossover points:');
                expect(col3Html).toContain('The Get Up Kids');
                expect(col3Html.indexOf('https://i.scdn.co/getupkids.jpg')).toBeLessThan(col3Html.indexOf('The Get Up Kids'));

                // 2. Tablet (820px): 2 independent vertical flex columns ([Block 0, Block 2] left & [Block 1, Block 3] right)
                Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 820 });
                fireEvent(window, new Event('resize'));
                rerender(
                    <DetailsPanel
                        {...baseProps({
                            isSmallScreen: false,
                            overarchingRationale: fourBlockEditorial,
                            overarchingZineImages: images,
                        })}
                    />
                );

                const tabletCols = screen.getByTestId('zine-editorial-tablet-columns-overarching');
                expect(tabletCols).toHaveClass('grid-cols-2');
                expect(tabletCols.children).toHaveLength(2);
                const leftColHtml = tabletCols.children[0].innerHTML;
                const rightColHtml = tabletCols.children[1].innerHTML;
                expect(leftColHtml).toContain('https://i.guim.co.uk/af.jpg');
                expect(leftColHtml).toContain('American Football');
                expect(leftColHtml).toContain('https://encrypted-tbn0.gstatic.com/dc.jpg');
                expect(leftColHtml).toContain('Dashboard Confessional');
                expect(leftColHtml.indexOf('https://encrypted-tbn0.gstatic.com/dc.jpg')).toBeLessThan(
                    leftColHtml.indexOf('Dashboard Confessional')
                );
                expect(leftColHtml).not.toContain('Rocking Horse Winner');
                expect(leftColHtml).not.toContain('The Get Up Kids');

                expect(rightColHtml).toContain('https://i.scdn.co/rhw.jpg');
                expect(rightColHtml).toContain('Rocking Horse Winner');
                expect(rightColHtml).toContain('https://i.scdn.co/getupkids.jpg');
                expect(rightColHtml).toContain('The Get Up Kids');
                expect(rightColHtml.indexOf('https://i.scdn.co/getupkids.jpg')).toBeLessThan(
                    rightColHtml.indexOf('The Get Up Kids')
                );

                // 3. Mobile (isSmallScreen = true): Sequential Image 1 -> Para 1 -> Image 2 -> Para 2 -> Image 3 -> Para 3 -> Image 4 -> Lead-in + Bullets
                rerender(
                    <DetailsPanel
                        {...baseProps({
                            isSmallScreen: true,
                            overarchingRationale: fourBlockEditorial,
                            overarchingZineImages: images,
                        })}
                    />
                );

                const mobileHtml = screen.getByTestId('zine-editorial-grid-overarching').innerHTML;
                const i1 = mobileHtml.indexOf('https://i.guim.co.uk/af.jpg');
                const p1 = mobileHtml.indexOf('American Football');
                const i2 = mobileHtml.indexOf('https://i.scdn.co/rhw.jpg');
                const p2 = mobileHtml.indexOf('Rocking Horse Winner');
                const i3 = mobileHtml.indexOf('https://encrypted-tbn0.gstatic.com/dc.jpg');
                const p3 = mobileHtml.indexOf('Dashboard Confessional');
                const i4 = mobileHtml.indexOf('https://i.scdn.co/getupkids.jpg');
                const b4 = mobileHtml.indexOf('The Get Up Kids');
                expect(i1).toBeGreaterThan(-1);
                expect(i1).toBeLessThan(p1);
                expect(p1).toBeLessThan(i2);
                expect(i2).toBeLessThan(p2);
                expect(p2).toBeLessThan(i3);
                expect(i3).toBeLessThan(p3);
                expect(p3).toBeLessThan(i4);
                expect(i4).toBeLessThan(b4);
            } finally {
                Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalInnerWidth });
            }
        });

        it('renders Block 1..Block 4 empty slots in Edit Mode only and allows adding an image to Block 4 (index 3)', () => {
            const onUpdateZineImages = vi.fn();
            const fourBlockEditorial = [
                'In Chicago, **American Football** slowed punk into twilight.',
                'In South Florida, **Rocking Horse Winner** traded breakdowns for hooks.',
                'From that crucible, **Dashboard Confessional** built acoustic anthems.',
                'The secret architecture relies on key crossover points:\n\n* **The Get Up Kids** bridged scenes.\n* **Rainer Maria** anchored Midwest emo.',
            ].join('\n\n');

            render(
                <DetailsPanel
                    {...baseProps({
                        overarchingRationale: fourBlockEditorial,
                        overarchingZineImages: ['https://i.guim.co.uk/af.jpg'],
                        onUpdateZineImages,
                    })}
                />
            );

            // In Reading Mode, Block 1 has an image and Blocks 2..4 render zero placeholder chrome
            expect(screen.getByTestId('zine-image-figure-overarching-0')).toBeInTheDocument();
            expect(screen.queryByTestId('zine-slot-add-overarching-1')).not.toBeInTheDocument();
            expect(screen.queryByTestId('zine-slot-add-overarching-2')).not.toBeInTheDocument();
            expect(screen.queryByTestId('zine-slot-add-overarching-3')).not.toBeInTheDocument();

            // Entering Edit Mode reveals clean empty slots with + Add Photo and zero Block N / 16:10 labels
            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
            for (const idx of [1, 2, 3]) {
                const slot = screen.getByTestId(`zine-slot-add-overarching-${idx}`);
                expect(slot).toHaveTextContent('+ Add Photo');
                expect(slot.textContent).not.toContain('Block ');
                expect(slot.textContent).not.toContain('16:10');
            }

            // Add an image directly onto Block 4 (index 3)
            fireEvent.click(screen.getByTestId('zine-slot-add-overarching-3'));
            fireEvent.change(screen.getByTestId('zine-slot-input-overarching-3'), {
                target: { value: 'https://i.scdn.co/getupkids.jpg' },
            });
            fireEvent.click(screen.getByTestId('zine-slot-save-overarching-3'));

            expect(onUpdateZineImages).toHaveBeenCalledWith('overarching', 3, 'https://i.scdn.co/getupkids.jpg');
        });

        it('hydrates mixed URL strings and ZineImageSlot captions, transparently migrates legacy blockOffset: 1, and supports caption saving', () => {
            const onUpdateZineImages = vi.fn();
            const sixBlockEditorial = [
                'Block 1 covers American Football.',
                'Block 2 covers Owls.',
                'Block 3 covers Rocking Horse Winner in Florida.',
                'Block 4 covers Discount and Hey Mercedes.',
                'Block 5 covers Dashboard Confessional.',
                'Block 6 covers Further Seems Forever.',
            ].join('\n\n');

            const originalInnerWidth = window.innerWidth;
            try {
                Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
                render(
                    <DetailsPanel
                        {...baseProps({
                            overarchingRationale: sixBlockEditorial,
                            overarchingZineImages: [
                                'https://i.guim.co.uk/af.jpg',
                                {
                                    url: 'https://i.scdn.co/rhw.jpg',
                                    caption: 'Rocking Horse Winner (1999)',
                                    blockOffset: 1,
                                },
                                null,
                            ],
                            onUpdateZineImages,
                        })}
                    />
                );

                // Plain URL string slot has no caption; legacy blockOffset: 1 at index 1 transparently migrates to Block 3 (index 2)
                expect(screen.queryByTestId('zine-image-caption-overarching-0')).not.toBeInTheDocument();
                expect(screen.queryByTestId('zine-image-caption-overarching-1')).not.toBeInTheDocument();
                expect(screen.getByTestId('zine-image-caption-overarching-2')).toHaveTextContent('Rocking Horse Winner (1999)');

                // In 6-block Desktop layout with photos on Block 1 & Block 3, image-aware H1 >= H2 >= H3 balancing
                // places [0, 1] in Col 1, [2] in Col 2, and [3, 4, 5] in Col 3 so Image 3 sits directly above Block 3.
                const col2Html = screen.getByTestId('zine-editorial-grid-overarching').children[1].innerHTML;
                const col3Html = screen.getByTestId('zine-editorial-grid-overarching').children[2].innerHTML;
                expect(col2Html.indexOf('https://i.scdn.co/rhw.jpg')).toBeLessThan(
                    col2Html.indexOf('Block 3 covers Rocking Horse Winner')
                );
                expect(col3Html.indexOf('Block 4 covers Discount')).toBeLessThan(
                    col3Html.indexOf('Block 5 covers Dashboard Confessional')
                );

                // Edit Block 1 slot to add a caption
                fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                fireEvent.click(screen.getByTestId('zine-slot-change-overarching-0'));
                fireEvent.change(screen.getByTestId('zine-slot-caption-input-overarching-0'), {
                    target: { value: 'American Football — Urbana' },
                });
                fireEvent.click(screen.getByTestId('zine-slot-save-overarching-0'));

                expect(onUpdateZineImages).toHaveBeenCalledWith('overarching', 0, {
                    url: 'https://i.guim.co.uk/af.jpg',
                    caption: 'American Football — Urbana',
                });
            } finally {
                Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalInnerWidth });
            }
        });

        it('supports one-click ← / → adjacent block swap across Block 1..Block N slots without legacy blockOffset toggles', () => {
            const onUpdateZineImages = vi.fn();
            const onSwapZineImages = vi.fn();
            const fourBlockEditorial = Array.from({ length: 4 }, (_, i) => `Paragraph ${i + 1} explores the scene.`).join('\n\n');

            render(
                <DetailsPanel
                    {...baseProps({
                        overarchingRationale: fourBlockEditorial,
                        overarchingZineImages: [
                            'https://a.example.com/1.jpg',
                            'https://b.example.com/2.jpg',
                            'https://c.example.com/3.jpg',
                            'https://d.example.com/4.jpg',
                        ],
                        onUpdateZineImages,
                        onSwapZineImages,
                    })}
                />
            );

            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));

            const swapLeft0 = screen.getByTestId('zine-slot-swap-left-overarching-0') as HTMLButtonElement;
            const swapRight0 = screen.getByTestId('zine-slot-swap-right-overarching-0') as HTMLButtonElement;
            expect(swapLeft0.disabled).toBe(true);
            expect(swapRight0.disabled).toBe(false);

            fireEvent.click(swapRight0);
            expect(onSwapZineImages).toHaveBeenCalledWith('overarching', 0, 1);

            fireEvent.click(screen.getByTestId('zine-slot-swap-right-overarching-2'));
            expect(onSwapZineImages).toHaveBeenCalledWith('overarching', 2, 3);

            const swapLeft3 = screen.getByTestId('zine-slot-swap-left-overarching-3') as HTMLButtonElement;
            const swapRight3 = screen.getByTestId('zine-slot-swap-right-overarching-3') as HTMLButtonElement;
            expect(swapRight3.disabled).toBe(true);
            fireEvent.click(swapLeft3);
            expect(onSwapZineImages).toHaveBeenCalledWith('overarching', 3, 2);

            expect(screen.queryByTestId('zine-slot-placement-overarching-0')).not.toBeInTheDocument();
        });

        it('keeps empty Intro / Dedication hidden in Reading/Guest Mode and allows owners to add, edit, and remove it', () => {
            const onUpdateZineIntro = vi.fn();
            const { rerender } = render(
                <DetailsPanel
                    {...baseProps({
                        onUpdateZineIntro,
                    })}
                />
            );

            // Empty intro stays invisible outside Edit Mode
            expect(screen.queryByTestId('zine-intro-note-overarching')).not.toBeInTheDocument();
            expect(screen.queryByTestId('zine-intro-add-overarching')).not.toBeInTheDocument();

            // Owner enters Edit Mode and saves a dedication note
            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
            fireEvent.click(screen.getByTestId('zine-intro-add-overarching'));
            fireEvent.change(screen.getByTestId('zine-intro-input-overarching'), {
                target: { value: 'For the 1999 Champaign & Pompano Beach basement tape circle.' },
            });
            const introSaveBtn = screen.getByTestId('zine-intro-save-overarching');
            expect(introSaveBtn).toHaveTextContent('Save');
            expect(introSaveBtn).toHaveAttribute('aria-label', 'Save overarching personal note');
            expect(introSaveBtn.className).toContain('h-8');
            expect(introSaveBtn.className).toContain('rounded-xl');
            expect(screen.getByTestId('zine-intro-cancel-overarching')).toHaveAttribute(
                'aria-label',
                'Cancel editing overarching personal note'
            );
            fireEvent.click(introSaveBtn);

            expect(onUpdateZineIntro).toHaveBeenCalledWith(
                'overarching',
                'For the 1999 Champaign & Pompano Beach basement tape circle.'
            );

            // Exit Edit Mode and verify note renders cleanly in Guest Mode without Edit controls
            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
            rerender(
                <DetailsPanel
                    {...baseProps({
                        isGuest: true,
                        overarchingZineIntro: 'For the 1999 Champaign & Pompano Beach basement tape circle.',
                        onUpdateZineIntro,
                    })}
                />
            );

            expect(screen.getByTestId('zine-intro-note-overarching')).toHaveTextContent(
                'For the 1999 Champaign & Pompano Beach basement tape circle.'
            );
            expect(screen.queryByTestId('zine-intro-edit-overarching')).not.toBeInTheDocument();
            expect(screen.queryByTestId('zine-intro-remove-overarching')).not.toBeInTheDocument();

            // Re-enter owner Edit Mode: no standalone Remove Note link; open Edit Note and use far-left trash icon
            rerender(
                <DetailsPanel
                    {...baseProps({
                        isGuest: false,
                        overarchingZineIntro: 'For the 1999 Champaign & Pompano Beach basement tape circle.',
                        onUpdateZineIntro,
                    })}
                />
            );
            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
            expect(screen.queryByTestId('zine-intro-remove-overarching')).not.toBeInTheDocument();
            fireEvent.click(screen.getByTestId('zine-intro-edit-overarching'));
            fireEvent.click(screen.getByTestId('zine-intro-remove-overarching'));
            expect(onUpdateZineIntro).toHaveBeenCalledWith('overarching', null);
        });

        describe('Zine Ephemeral Scene Filter (All Scenes / Chapter View — V47.20)', () => {
            const madballNode: Node = { id: 'madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', group: 1 };
            const agnosticFrontNode: Node = { id: 'agnostic-front-us', canonicalId: 'agnostic-front-us', label: 'Agnostic Front', type: 'artist', group: 2 };
            const blurNode: Node = { id: 'blur-gb', canonicalId: 'blur-gb', label: 'Blur', type: 'artist', group: 2 };
            const pulpNode: Node = { id: 'pulp-gb', canonicalId: 'pulp-gb', label: 'Pulp', type: 'artist', group: 1 };
            const revLabelNode: Node = { id: 'revelation-records', canonicalId: 'revelation-records', label: 'Revelation Records', type: 'label', group: 3 };

            const filterDetailsCache = new Map<string, NodeDetails>([
                ['madball-us', { summary: 'NYHC torchbearers bridging both scenes.', details: { artist: 'Madball', genre: 'Hardcore', origin: 'New York, USA', founded: '1988' }, members: [], discography: [], links: [] } as any],
                ['agnostic-front-us', { summary: 'Foundational Lower East Side hardcore.', details: { artist: 'Agnostic Front', genre: 'Hardcore', origin: 'New York, USA', founded: '1980' }, members: [], discography: [], links: [] } as any],
                ['blur-gb', { summary: 'UK alt-rock pioneers bridging crossover and indie.', details: { artist: 'Blur', genre: 'Britpop', origin: 'London, UK', founded: '1988' }, members: [], discography: [], links: [] } as any],
                ['pulp-gb', { summary: 'Sheffield art-pop and Britpop icons.', details: { artist: 'Pulp', genre: 'Britpop', origin: 'Sheffield, UK', founded: '1978' }, members: [], discography: [], links: [] } as any],
                ['revelation-records', { summary: 'Essential East Coast hardcore record label.', details: { artist: 'Revelation Records', genre: 'Hardcore', origin: 'New Haven, USA', founded: '1987' }, members: [], discography: [], links: [] } as any],
            ]);

            const buildThreeSceneList = (includeTrailingDraft = false): ProjectScene[] => {
                const list: ProjectScene[] = [
                    {
                        sceneId: 'scene-1',
                        sceneIndex: 0,
                        title: 'Madball',
                        customName: 'NYCHC',
                        seedArtists: 'Madball',
                        seedIds: ['madball-us'],
                        discoveryFilters: {},
                        graphData: {
                            nodes: [
                                { id: 'scene-1::madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', group: 1, isSeed: true },
                                { id: 'scene-1::agnostic-front-us', canonicalId: 'agnostic-front-us', label: 'Agnostic Front', type: 'artist', group: 2 },
                                { id: 'scene-1::revelation-records', canonicalId: 'revelation-records', label: 'Revelation Records', type: 'label', group: 3 },
                            ],
                            links: [],
                        },
                        synthesisRationale: 'New York hardcore street foundation.',
                        centerOffset: { x: 1000, y: 1000 },
                        status: 'ready',
                        updatedAt: Date.now(),
                    },
                    {
                        sceneId: 'scene-2',
                        sceneIndex: 1,
                        title: 'Madball + Radiohead',
                        customName: 'Crossover',
                        seedArtists: 'Madball::Radiohead',
                        seedIds: ['madball-us', 'radiohead-gb'],
                        discoveryFilters: {},
                        graphData: {
                            nodes: [
                                { id: 'scene-2::madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', group: 1, isSeed: true },
                                { id: 'scene-2::blur-gb', canonicalId: 'blur-gb', label: 'Blur', type: 'artist', group: 2 },
                            ],
                            links: [],
                        },
                        synthesisRationale: 'Crossover bridge connecting hardcore and alternative.',
                        centerOffset: { x: 2050, y: 1000 },
                        status: 'ready',
                        updatedAt: Date.now(),
                    },
                    {
                        sceneId: 'scene-3',
                        sceneIndex: 2,
                        title: 'Pulp',
                        customName: 'Brit Indie',
                        zineTitle: '90s Britpop & Indie',
                        seedArtists: 'Pulp',
                        seedIds: ['pulp-gb'],
                        discoveryFilters: {},
                        graphData: {
                            nodes: [
                                { id: 'scene-3::pulp-gb', canonicalId: 'pulp-gb', label: 'Pulp', type: 'artist', group: 1, isSeed: true },
                                { id: 'scene-3::blur-gb', canonicalId: 'blur-gb', label: 'Blur', type: 'artist', group: 2 },
                            ],
                            links: [],
                        },
                        synthesisRationale: 'Sheffield and London 1990s indie pop canon.',
                        centerOffset: { x: 3100, y: 1000 },
                        status: 'ready',
                        updatedAt: Date.now(),
                    },
                ];
                if (includeTrailingDraft) {
                    list.push({
                        sceneId: 'scene-4',
                        sceneIndex: 3,
                        title: 'Draft Scene',
                        customName: 'Uncurated Draft',
                        seedArtists: 'Fugazi',
                        seedIds: [],
                        discoveryFilters: {},
                        graphData: { nodes: [], links: [] },
                        synthesisRationale: '',
                        centerOffset: { x: 4150, y: 1000 },
                        status: 'unmapped',
                        updatedAt: Date.now(),
                    });
                }
                return list;
            };

            const buildFilterProps = (overrides: Partial<React.ComponentProps<typeof DetailsPanel>> = {}) => ({
                ...baseProps({
                    projectId: 'proj-scene-filter',
                    projectName: 'Madball + Radiohead (Mix 2)',
                    selectedNode: madballNode,
                    activeNodes: [madballNode, agnosticFrontNode, blurNode, pulpNode, revLabelNode],
                    detailsCache: filterDetailsCache,
                    graphData: { nodes: [madballNode, agnosticFrontNode, blurNode, pulpNode, revLabelNode], links: [] },
                    seedArtists: ['Madball', 'Pulp'],
                    scenes: buildThreeSceneList(),
                    overarchingRationale: 'Overarching multi-scene editorial connecting NYCHC, Crossover, and Brit Indie.',
                    overarchingZineTitle: 'Master Multi-Scene Zine',
                    onUpdateZineTitle: vi.fn(),
                    ...overrides,
                }),
            });

            it('adapts Filter/Sort triggers across single-scene & multi-scene boards and renders unified checkmark-row ZineViewMenu popover & audio-safe mobile sheet with zero native selects or segmented tabs (V47.20)', () => {
                const threeScenes = buildThreeSceneList(true);

                // (a) Single-scene artist-only board (nothing to filter) adapts trigger to Sort-only (w-60, unified checkmark rows, zero radiogroup, zero native <select>)
                const { rerender, container } = render(
                    <DetailsPanel
                        {...buildFilterProps({
                            scenes: [threeScenes[0]],
                            activeNodes: [madballNode, agnosticFrontNode],
                        })}
                    />
                );
                expect(container.querySelector('select')).toBeNull();
                const singleSortTrigger = screen.getByTestId('zine-view-menu-trigger');
                expect(singleSortTrigger).toHaveTextContent('Sort');
                fireEvent.click(singleSortTrigger);
                const singleSortPopover = screen.getByTestId('zine-view-menu-popover');
                expect(singleSortPopover.className).toContain('w-60');
                expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
                expect(screen.queryByTestId('zine-scene-filter-option-all')).not.toBeInTheDocument();
                expect(screen.queryByTestId('zine-type-filter-option-all')).not.toBeInTheDocument();
                expect(screen.getByTestId('zine-sort-option-default')).toHaveAttribute('role', 'option');
                expect(screen.getByTestId('zine-sort-option-default')).toHaveTextContent('Default');
                expect(screen.getByTestId('zine-sort-option-az')).toHaveTextContent('A–Z');
                expect(screen.getByTestId('zine-sort-option-za')).toHaveTextContent('Z–A');
                fireEvent.click(singleSortTrigger);

                // (b) Single-scene board with BOTH Artists & Labels shows Filter (w-72) with TYPE + SORT ORDER (omits Scenes)
                rerender(<DetailsPanel {...buildFilterProps({ scenes: [threeScenes[0], threeScenes[3]] })} />);
                const singleMixedTrigger = screen.getByTestId('zine-view-menu-trigger');
                expect(singleMixedTrigger).toHaveTextContent('Filter');
                fireEvent.click(singleMixedTrigger);
                expect(screen.getByTestId('zine-view-menu-popover').className).toContain('w-72');
                expect(screen.queryByTestId('zine-scene-filter-option-all')).not.toBeInTheDocument();
                expect(screen.getByTestId('zine-type-filter-option-all')).toHaveTextContent('All5');
                expect(screen.getByTestId('zine-type-filter-option-artist')).toHaveTextContent('Artists4');
                expect(screen.getByTestId('zine-type-filter-option-label')).toHaveTextContent('Labels1');
                fireEvent.click(singleMixedTrigger);

                // (c) 3 curated + 1 draft on desktop owner: single-word Filter trigger + w-72 unified scrollable popover (zero outer overflow-hidden, zero radiogroup), mutually exclusive counts reconciling to All Scenes (2+0+1+1+1=5)
                rerender(<DetailsPanel {...buildFilterProps({ scenes: threeScenes })} />);
                expect(container.querySelector('select')).toBeNull();
                const trigger = screen.getByTestId('zine-view-menu-trigger');
                expect(trigger).toHaveTextContent('Filter');
                fireEvent.click(trigger);

                const menu = screen.getByTestId('zine-view-menu-popover');
                expect(menu.className).toContain('w-72');
                expect(menu.className).not.toContain('overflow-hidden');
                expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
                expect(screen.getByTestId('zine-scene-filter-option-all')).toHaveTextContent('All Scenes5');
                expect(screen.getByTestId('zine-scene-filter-option-scene-1')).toHaveTextContent('NYCHC2');
                expect(screen.getByTestId('zine-scene-filter-option-scene-2')).toHaveTextContent('Crossover0');
                expect(screen.getByTestId('zine-scene-filter-option-scene-3')).toHaveTextContent('Brit Indie1');
                expect(screen.queryByTestId('zine-scene-filter-option-scene-4')).not.toBeInTheDocument();
                expect(screen.getByTestId('zine-scene-filter-option-bridges-all')).toHaveTextContent('All Cross-Scenes2');
                expect(screen.getByTestId('zine-scene-filter-option-overlap:scene-1+scene-2')).toHaveTextContent('NYCHC & Crossover1');
                expect(screen.getByTestId('zine-scene-filter-option-overlap:scene-2+scene-3')).toHaveTextContent('Crossover & Brit Indie1');
                expect(screen.getByTestId('zine-type-filter-option-all')).toHaveTextContent('All5');
                expect(screen.getByTestId('zine-type-filter-option-artist')).toHaveTextContent('Artists4');
                expect(screen.getByTestId('zine-type-filter-option-label')).toHaveTextContent('Labels1');

                // (c2) Only 1 overlap combo hides redundant All Cross-Scenes; disjoint scenes omit Cross-Scenes
                rerender(<DetailsPanel {...buildFilterProps({ scenes: [threeScenes[0], threeScenes[1]] })} />);
                expect(screen.queryByTestId('zine-scene-filter-option-bridges-all')).not.toBeInTheDocument();
                expect(screen.getByTestId('zine-scene-filter-option-overlap:scene-1+scene-2')).toBeInTheDocument();

                rerender(<DetailsPanel {...buildFilterProps({ scenes: [threeScenes[0], threeScenes[2]] })} />);
                expect(screen.queryByText('Cross-Scenes')).not.toBeInTheDocument();

                // (d) Shared /z/:id guest viewer ALSO gets interactive Filter popover
                rerender(<DetailsPanel {...buildFilterProps({ isGuest: true, user: null })} />);
                const guestTrigger = screen.getByTestId('zine-view-menu-trigger');
                expect(guestTrigger).toBeInTheDocument();
                fireEvent.click(guestTrigger); // close open desktop popover before mobile test

                // (e) Mobile (375px) renders identical single-word Filter trigger alongside Search, PDF, and standard Edit (px-4, zero native <select>) + opens z-[10050] audio-safe sheet with min-h-[44px] unified checkmark rows
                const stopAudioSpy = vi.fn();
                window.addEventListener('zcene:stop-audio', stopAudioSpy);
                try {
                    rerender(<DetailsPanel {...buildFilterProps({ isSmallScreen: true })} />);
                    expect(container.querySelector('select')).toBeNull();
                    const mobileTrigger = screen.getByTestId('zine-view-menu-trigger-mobile');
                    expect(mobileTrigger).toHaveTextContent('Filter');
                    expect(screen.getByTestId('zine-search-trigger-mobile')).toBeInTheDocument();
                    expect(screen.getByTestId('zine-save-pdf-btn-mobile')).toBeInTheDocument();
                    expect(screen.getByTestId('zine-edit-toggle-btn-mobile').className).toContain('w-[88px]');

                    fireEvent.click(mobileTrigger);
                    const sheet = screen.getByTestId('zine-view-menu-sheet');
                    expect(sheet).toHaveAttribute('role', 'dialog');
                    expect(sheet.parentElement?.className).toContain('z-[10050]');
                    expect(screen.getByTestId('zine-type-filter-option-label').className).toContain('min-h-[44px]');
                    expect(screen.getByTestId('zine-sort-option-default').className).toContain('min-h-[44px]');
                    expect(stopAudioSpy).not.toHaveBeenCalled();
                } finally {
                    window.removeEventListener('zcene:stop-audio', stopAudioSpy);
                }
            });

            it('renders real authored editorials across strict exclusive Chapter View, Specific Overlap peer h2s, All Cross-Scenes, TYPE filter (excluding pinned artists on Labels), and tiered A–Z / Z–A Sort preserving original pinSequence badges (V47.20)', () => {
                // Pulp is pin #1, Agnostic Front is pin #2
                render(<DetailsPanel {...buildFilterProps({ pinnedNodes: new Set(['pulp-gb', 'agnostic-front-us']) })} />);

                const getCardOrder = () =>
                    Array.from(screen.getByTestId('deep-cut-cards-container').querySelectorAll('[data-node-id]'))
                        .map((el) => el.getAttribute('data-node-id'));

                const getCardPinNumber = (nodeId: string) => {
                    const card = document.querySelector(`[data-node-id="${nodeId}"]`);
                    const pinBtn = card?.querySelector('button[data-testid="card-pin-btn"]');
                    return pinBtn?.textContent?.trim();
                };

                // Default All Scenes renders Overarching + all 3 scenes + all 5 cards in default pinned (1, 2) -> unpinned order
                expect(screen.getByTestId('overarching-zine-section')).toBeInTheDocument();
                expect(screen.getByTestId('zine-scene-section-scene-1')).toBeInTheDocument();
                expect(screen.getByTestId('zine-scene-section-scene-2')).toBeInTheDocument();
                expect(screen.getByTestId('zine-scene-section-scene-3')).toBeInTheDocument();
                expect(getCardOrder()).toEqual(['pulp-gb', 'agnostic-front-us', 'madball-us', 'blur-gb', 'revelation-records']);
                expect(getCardPinNumber('pulp-gb')).toBe('1');
                expect(getCardPinNumber('agnostic-front-us')).toBe('2');

                // 1) TYPE filter: Labels filters out ALL artists (including pinned Pulp & Agnostic Front!) while keeping editorials intact
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-type-filter-option-label'));
                expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('Labels');
                expect(screen.getByTestId('overarching-zine-section')).toBeInTheDocument();
                expect(getCardOrder()).toEqual(['revelation-records']);

                // TYPE filter: Artists filters out Revelation Records
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-type-filter-option-artist'));
                expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('Artists');
                expect(getCardOrder()).toEqual(['pulp-gb', 'agnostic-front-us', 'madball-us', 'blur-gb']);

                // Reset back to All
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-view-menu-reset'));

                // 2) Select NYCHC (scene-1) -> strict exclusive Chapter View (promoted h1), excludes shared Madball, updates scoped TYPE counts (All 2, Artists 1, Labels 1)
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-scene-filter-option-scene-1'));

                expect(screen.queryByTestId('overarching-zine-section')).not.toBeInTheDocument();
                expect(screen.getByTestId('zine-scene-section-scene-1')).toBeInTheDocument();
                expect(screen.getByTestId('zine-heading-scene-1').tagName).toBe('H1');
                expect(screen.queryByTestId('zine-scene-section-scene-2')).not.toBeInTheDocument();
                expect(screen.queryByTestId('zine-scene-section-scene-3')).not.toBeInTheDocument();
                const activeFilterTrigger = screen.getByTestId('zine-view-menu-trigger');
                expect(activeFilterTrigger.className).toContain('bg-zinc-900');
                expect(activeFilterTrigger.className).toContain('border-zinc-700');
                expect(activeFilterTrigger.className).toContain('text-white');
                expect(activeFilterTrigger.className).not.toContain('bg-primary/10');
                expect(activeFilterTrigger.querySelector('.text-primary')).not.toBeNull();
                expect(document.querySelector('[data-node-id="madball-us"]')).not.toBeInTheDocument();
                expect(document.querySelector('[data-node-id="agnostic-front-us"]')).toBeInTheDocument();
                expect(document.querySelector('[data-node-id="revelation-records"]')).toBeInTheDocument();

                // Verify active badge shows 1 for a single active filter, 2 for two, 3 for three, and clears on Reset
                expect(screen.getByTestId('zine-view-menu-active-badge')).toHaveTextContent('1');
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                expect(screen.getByTestId('zine-type-filter-option-all')).toHaveTextContent('All2');
                expect(screen.getByTestId('zine-type-filter-option-artist')).toHaveTextContent('Artists1');
                expect(screen.getByTestId('zine-type-filter-option-label')).toHaveTextContent('Labels1');
                fireEvent.click(screen.getByTestId('zine-type-filter-option-label'));
                expect(screen.getByTestId('zine-view-menu-active-badge')).toHaveTextContent('2');
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-sort-option-az'));
                expect(screen.getByTestId('zine-view-menu-active-badge')).toHaveTextContent('3');
                expect(getCardOrder()).toEqual(['revelation-records']);

                // Reset restores All Scenes + All Types + Default Sort
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-view-menu-reset'));
                expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('Filter');
                expect(screen.queryByTestId('zine-view-menu-active-badge')).not.toBeInTheDocument();

                // 3) Specific Overlap (NYCHC & Crossover) -> hides Overarching & Brit Indie; renders BOTH NYCHC + Crossover chapters as peer H2s above shared Madball only
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-scene-filter-option-overlap:scene-1+scene-2'));

                expect(screen.queryByTestId('overarching-zine-section')).not.toBeInTheDocument();
                expect(screen.getByTestId('zine-scene-section-scene-1')).toBeInTheDocument();
                expect(screen.getByTestId('zine-scene-section-scene-2')).toBeInTheDocument();
                expect(screen.queryByTestId('zine-scene-section-scene-3')).not.toBeInTheDocument();
                expect(screen.getByTestId('zine-heading-scene-1').tagName).toBe('H2');
                expect(screen.getByTestId('zine-heading-scene-2').tagName).toBe('H2');
                expect(document.querySelector('[data-node-id="madball-us"]')).toBeInTheDocument();

                // 4) All Cross-Scenes -> keeps Overarching Zine (stripped double border + CROSS-SCENES: 2 accent pill), hides individual scene chapters, shows strictly shared cards
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-scene-filter-option-bridges-all'));

                const overarching = screen.getByTestId('overarching-zine-section');
                expect(overarching).toBeInTheDocument();
                expect(overarching.className).not.toContain('border-b');
                const crossScenesMeta = screen.getByTestId('zine-overarching-bridges-pill');
                expect(crossScenesMeta).toHaveTextContent('2 CROSS-SCENES');
                expect(crossScenesMeta.className).not.toContain('rounded-full');
                expect(screen.queryByTestId('scene-editorials-stack')).not.toBeInTheDocument();
                expect(getCardOrder()).toEqual(['madball-us', 'blur-gb']);

                // 5) Reset restores All Scenes, then verify tiered A–Z and Z–A sorting strictly preserves original pinSequence badges (#2 before #1 on A–Z!)
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-view-menu-reset'));

                // A–Z: Pinned tier sorted A–Z [Agnostic Front (#2), Pulp (#1)], then unpinned tier sorted A–Z [Blur, Madball, Revelation Records]
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-sort-option-az'));
                expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('A–Z');
                expect(getCardOrder()).toEqual(['agnostic-front-us', 'pulp-gb', 'blur-gb', 'madball-us', 'revelation-records']);
                expect(getCardPinNumber('agnostic-front-us')).toBe('2');
                expect(getCardPinNumber('pulp-gb')).toBe('1');

                // Z–A: Pinned tier sorted Z–A [Pulp (#1), Agnostic Front (#2)], then unpinned tier sorted Z–A [Revelation Records, Madball, Blur]
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-sort-option-za'));
                expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('Z–A');
                expect(getCardOrder()).toEqual(['pulp-gb', 'agnostic-front-us', 'revelation-records', 'madball-us', 'blur-gb']);
                expect(getCardPinNumber('pulp-gb')).toBe('1');
                expect(getCardPinNumber('agnostic-front-us')).toBe('2');

                // Reset clears sort back to Default and restores Filter trigger
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-view-menu-reset'));
                expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('Filter');
                expect(getCardOrder()).toEqual(['pulp-gb', 'agnostic-front-us', 'madball-us', 'blur-gb', 'revelation-records']);
            });

            it('composes strict Scene/Overlap/Type filters with Find in zine... cleanly, suppresses LoadingSpinner on zero matches, and offers Show All Types & smart Cross-Scenes recovery (V47.20)', () => {
                const { rerender } = render(<DetailsPanel {...buildFilterProps()} />);

                // (a) Filter to Brit Indie, then search for Agnostic Front (belongs to NYCHC)
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-scene-filter-option-scene-3'));
                fireEvent.change(screen.getByTestId('zine-search-input'), { target: { value: 'Agnostic Front' } });

                // Zero matches -> must NOT show LoadingSpinner; shows contextual empty state + both recovery buttons
                expect(screen.queryByText(/Typically takes 20–30 seconds/i)).not.toBeInTheDocument();
                expect(screen.getByText('No results matching "Agnostic Front" in Brit Indie')).toBeInTheDocument();
                expect(screen.getByTestId('zine-empty-clear-search-btn')).toBeInTheDocument();
                const showAllBtn = screen.getByTestId('zine-empty-show-all-scenes-btn');
                expect(showAllBtn).toBeInTheDocument();

                // Clicking Show All Scenes restores Overarching Zine and surfaces the Agnostic Front match
                fireEvent.click(showAllBtn);
                expect(screen.getByTestId('overarching-zine-section')).toBeInTheDocument();
                expect(document.querySelector('[data-node-id="agnostic-front-us"]')).toBeInTheDocument();

                // (b) Clear search, select Brit Indie (0 labels) + TYPE = Labels -> suppresses spinner + offers Show All Types recovery restoring Pulp
                fireEvent.change(screen.getByTestId('zine-search-input'), { target: { value: '' } });
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-scene-filter-option-scene-3'));
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-type-filter-option-label'));

                expect(screen.queryByText(/Typically takes 20–30 seconds/i)).not.toBeInTheDocument();
                expect(screen.getByText('No Labels found in Brit Indie')).toBeInTheDocument();
                fireEvent.click(screen.getByTestId('zine-empty-show-all-types-btn'));
                expect(document.querySelector('[data-node-id="pulp-gb"]')).toBeInTheDocument();

                // (c) Select Crossover (0 exclusive cards — all nodes shared across 2 overlaps) -> keeps h1 chapter, suppresses spinner, Show Cross-Scenes routes to All Cross-Scenes
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-scene-filter-option-scene-2'));

                expect(screen.getByTestId('zine-heading-scene-2').tagName).toBe('H1');
                expect(screen.queryByText(/Typically takes 20–30 seconds/i)).not.toBeInTheDocument();
                expect(screen.getByText('All Deep Cuts in Crossover are shared across scenes.')).toBeInTheDocument();
                const showCrossScenesBtn = screen.getByTestId('zine-empty-show-bridges-btn');
                expect(showCrossScenesBtn).toHaveTextContent('Show Cross-Scenes');
                fireEvent.click(showCrossScenesBtn);
                expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('All Cross-Scenes');
                expect(document.querySelector('[data-node-id="madball-us"]')).toBeInTheDocument();
                expect(document.querySelector('[data-node-id="blur-gb"]')).toBeInTheDocument();

                // (d) On a 2-scene board where only 1 overlap exists, selecting Crossover (only Madball, shared with NYCHC) routes Show Cross-Scenes directly to NYCHC & Crossover
                const twoScenes = buildThreeSceneList().slice(0, 2);
                twoScenes[1].graphData.nodes = [twoScenes[1].graphData.nodes[0]];
                rerender(<DetailsPanel {...buildFilterProps({ scenes: twoScenes, activeNodes: [madballNode, agnosticFrontNode, revLabelNode] })} />);
                fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                fireEvent.click(screen.getByTestId('zine-scene-filter-option-scene-2'));
                expect(screen.getByText('All Deep Cuts in Crossover are shared across scenes.')).toBeInTheDocument();
                fireEvent.click(screen.getByTestId('zine-empty-show-bridges-btn'));
                expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('NYCHC & Crossover');
                expect(document.querySelector('[data-node-id="madball-us"]')).toBeInTheDocument();
            });

            it('does not render Create Your Zcene or How it works during a zero-result Zine search and renders in-flow Clear Search recovery', () => {
                render(<DetailsPanel {...buildFilterProps()} />);

                const searchInput = screen.getByTestId('zine-search-input');
                fireEvent.change(searchInput, { target: { value: 'far' } });

                expect(screen.getByText('No results matching "far"')).toBeInTheDocument();
                const clearBtn = screen.getByTestId('zine-empty-clear-search-btn');
                expect(clearBtn).toBeInTheDocument();
                expect(clearBtn).toHaveTextContent('Clear Search');
                expect(screen.queryByText('Create Your Zcene')).not.toBeInTheDocument();
                expect(screen.queryByText('How it works')).not.toBeInTheDocument();

                // Wrapper in magazine mode uses in-flow col-span-full rather than overlapping absolute inset-0
                const emptyStateWrapper = clearBtn.closest('.col-span-full');
                expect(emptyStateWrapper).not.toBeNull();
                expect(emptyStateWrapper!.className).not.toContain('absolute');

                fireEvent.click(clearBtn);
                expect(screen.queryByText('No results matching "far"')).not.toBeInTheDocument();
                expect(document.querySelector('[data-node-id="pulp-gb"]')).toBeInTheDocument();
            });

            it('preserves active Scene/Overlap/Cross-Scenes filters in Edit Mode, prints WYSIWYG PDF titles, and resets cleanly on Zine close or scene removal (V47.20)', () => {
                const origTitle = document.title;
                let printedTitle = '';
                const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
                    printedTitle = document.title;
                });

                try {
                    const { rerender } = render(<DetailsPanel {...buildFilterProps()} />);

                    // 1) Filter to Brit Indie (custom zineTitle: "90s Britpop & Indie")
                    fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                    fireEvent.click(screen.getByTestId('zine-scene-filter-option-scene-3'));
                    expect(screen.getByTestId('zine-scene-section-scene-3')).toBeInTheDocument();

                    // Toggling Edit Mode keeps the active Brit Indie chapter filter intact
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    expect(screen.getByTestId('zine-scene-section-scene-3')).toBeInTheDocument();
                    expect(screen.queryByTestId('overarching-zine-section')).not.toBeInTheDocument();
                    expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('Brit Indie');

                    // Exit edit mode and trigger WYSIWYG Chapter Save as PDF
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    fireEvent.click(screen.getByTestId('zine-save-pdf-btn'));
                    expect(printSpy).toHaveBeenCalledTimes(1);
                    expect(printedTitle).toBe('Zcene - 90s Britpop & Indie');
                    window.dispatchEvent(new Event('afterprint'));

                    // 2) Specific Overlap (NYCHC & Crossover): both chapters stay editable in Edit Mode & PDF title resolves cleanly
                    fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                    fireEvent.click(screen.getByTestId('zine-scene-filter-option-overlap:scene-1+scene-2'));
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    expect(screen.getByTestId('zine-heading-edit-btn-scene-1')).toBeInTheDocument();
                    expect(screen.getByTestId('zine-heading-edit-btn-scene-2')).toBeInTheDocument();
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    fireEvent.click(screen.getByTestId('zine-save-pdf-btn'));
                    expect(printedTitle).toBe('Zcene - NYCHC & Crossover');
                    window.dispatchEvent(new Event('afterprint'));

                    // 3) All Cross-Scenes: Overarching Zine stays editable & PDF title appends Cross-Scenes
                    fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                    fireEvent.click(screen.getByTestId('zine-scene-filter-option-bridges-all'));
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    expect(screen.getByTestId('zine-heading-edit-btn-overarching')).toBeInTheDocument();
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    fireEvent.click(screen.getByTestId('zine-save-pdf-btn'));
                    expect(printedTitle).toBe('Zcene - Master Multi-Scene Zine - Cross-Scenes');
                    window.dispatchEvent(new Event('afterprint'));

                    // 4) Closing & reopening Zine resets filter cleanly to All Scenes
                    rerender(<DetailsPanel {...buildFilterProps({ isMagazineViewOpen: false })} />);
                    rerender(<DetailsPanel {...buildFilterProps({ isMagazineViewOpen: true })} />);
                    expect(screen.getByTestId('overarching-zine-section')).toBeInTheDocument();
                    expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('Filter');

                    // 5) Removing a scene that invalidates the active overlap automatically falls back to All Scenes
                    fireEvent.click(screen.getByTestId('zine-view-menu-trigger'));
                    fireEvent.click(screen.getByTestId('zine-scene-filter-option-overlap:scene-2+scene-3'));
                    expect(screen.queryByTestId('overarching-zine-section')).not.toBeInTheDocument();

                    const twoScenes = buildThreeSceneList().slice(0, 2);
                    rerender(<DetailsPanel {...buildFilterProps({ scenes: twoScenes })} />);
                    expect(screen.getByTestId('overarching-zine-section')).toBeInTheDocument();
                    expect(screen.getByTestId('zine-view-menu-trigger')).toHaveTextContent('Filter');
                } finally {
                    printSpy.mockRestore();
                    document.title = origTitle;
                    document.documentElement.classList.remove('zcene-printing-zine');
                }
            });
        });

        it('renders default headlines in Reading/Guest Mode and allows owners to edit and reset them via ZineEditorialHeading', () => {
            const onUpdateZineTitle = vi.fn();
            const { rerender } = render(
                <DetailsPanel
                    {...baseProps({
                        projectName: 'Dashboard Confessional + Rocking Horse Winner + American Football',
                        onUpdateZineTitle,
                    })}
                />
            );

            // In Reading Mode, default headline renders without edit controls
            const heading = screen.getByTestId('zine-heading-overarching');
            expect(heading).toHaveTextContent('Dashboard Confessional + Rocking Horse Winner + American Football');
            expect(screen.queryByTestId('zine-heading-edit-btn-overarching')).not.toBeInTheDocument();

            // Owner enters Edit Mode (Done toggle uses Surgical Yellow Button variant="accent")
            const toggleBtn = screen.getByTestId('zine-edit-toggle-btn');
            fireEvent.click(toggleBtn);
            expect(toggleBtn.className).toContain('bg-zinc-900');
            expect(toggleBtn.className).toContain('border-zinc-700');
            expect(toggleBtn.className).toContain('text-white');
            expect(toggleBtn.className).toContain('[&_.material-symbols-outlined]:text-primary');
            expect(toggleBtn.className).not.toContain('bg-primary/10');
            expect(toggleBtn.className).not.toContain('border-primary/70');
            const editBtn = screen.getByTestId('zine-heading-edit-btn-overarching');
            expect(editBtn).toBeInTheDocument();

            // Click Edit Title: input should be pre-filled with default title (Guardrail 1)
            fireEvent.click(editBtn);
            const input = screen.getByTestId('zine-heading-input-overarching') as HTMLInputElement;
            expect(input.value).toBe('Dashboard Confessional + Rocking Horse Winner + American Football');

            // Change to custom editorial headline and commit via Enter (true inline, no Cancel/Save bar)
            fireEvent.change(input, {
                target: { value: '90s Emo Crossover: From Midwest Math Rock to Bedroom Acoustics' },
            });
            expect(screen.queryByTestId('zine-heading-save-btn-overarching')).not.toBeInTheDocument();
            expect(screen.queryByTestId('zine-heading-cancel-btn-overarching')).not.toBeInTheDocument();
            fireEvent.keyDown(input, { key: 'Enter' });

            expect(onUpdateZineTitle).toHaveBeenCalledWith(
                'overarching',
                '90s Emo Crossover: From Midwest Math Rock to Bedroom Acoustics'
            );

            // Re-render in Guest Mode with custom title set: renders custom title without edit chrome
            rerender(
                <DetailsPanel
                    {...baseProps({
                        isGuest: true,
                        overarchingZineTitle: '90s Emo Crossover: From Midwest Math Rock to Bedroom Acoustics',
                        onUpdateZineTitle,
                    })}
                />
            );
            expect(screen.getByTestId('zine-heading-overarching')).toHaveTextContent(
                '90s Emo Crossover: From Midwest Math Rock to Bedroom Acoustics'
            );
            expect(screen.queryByTestId('zine-heading-edit-btn-overarching')).not.toBeInTheDocument();

            // Re-enter Edit Mode as owner and click Reset
            rerender(
                <DetailsPanel
                    {...baseProps({
                        isGuest: false,
                        overarchingZineTitle: '90s Emo Crossover: From Midwest Math Rock to Bedroom Acoustics',
                        onUpdateZineTitle,
                    })}
                />
            );
            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
            fireEvent.click(screen.getByTestId('zine-heading-quick-reset-overarching'));
            expect(onUpdateZineTitle).toHaveBeenCalledWith('overarching', null);
        });

        it('supports Option A single-scene Zine H1 masthead + SCENE 1 pill + standard white Design System H2 header, hides empty H2 in reading mode, and exposes + Add Scene Name in Edit mode', () => {
            const onUpdateZineTitle = vi.fn();
            const mockScene = {
                id: 'scene-1',
                sceneId: 'scene-1',
                sceneIndex: 0,
                title: 'American Football',
                name: 'American Football',
                seedArtists: 'American Football',
                seedIds: ['american-football'],
                discoveryFilters: {},
                graphData: {
                    nodes: [{ id: 'scene-1::american-football', label: 'American Football', type: 'artist' as const, isSeed: true }],
                    links: [],
                    synthesisRationale: 'American Football defined midwest emo.'
                },
                synthesisRationale: 'American Football defined midwest emo.',
                zineTitle: 'Midwest Emo Foundational Blueprint',
                centerOffset: { x: 1000, y: 1000 },
                status: 'completed' as const,
                updatedAt: Date.now(),
            };

            // 1. Single-scene mode with custom scene title: H1 = projectName, SCENE 1 pill + H2 = scene-1
            const { rerender } = render(
                <DetailsPanel
                    {...baseProps({
                        projectName: 'American Football',
                        scenes: [mockScene],
                        onUpdateZineTitle,
                    })}
                />
            );
            expect(screen.getByTestId('zine-heading-overarching').tagName).toBe('H1');
            expect(screen.getByTestId('zine-heading-overarching')).toHaveTextContent('American Football');
            expect(screen.getByText('SCENE 1')).toBeInTheDocument();
            expect(screen.getByText('American Football', { selector: 'p span.text-zinc-300' })).toBeInTheDocument();
            expect(screen.getByTestId('zine-heading-scene-1').tagName).toBe('H2');
            expect(screen.getByTestId('zine-heading-scene-1')).toHaveTextContent('Midwest Emo Foundational Blueprint');

            // 2. Single-scene mode with curatedSceneName (Trip-Hop Noir): H1 = Massive Attack, SCENE 1 dateline + ROOTS subline + H2 = Trip-Hop Noir
            rerender(
                <DetailsPanel
                    {...baseProps({
                        projectName: 'Massive Attack',
                        scenes: [{ ...mockScene, seedArtists: 'Massive Attack', curatedSeedArtists: 'Massive Attack', zineTitle: undefined, curatedSceneName: 'Trip-Hop Noir' }],
                        onUpdateZineTitle,
                        onUpdateZineImages: vi.fn(),
                    })}
                />
            );
            expect(screen.getByTestId('zine-heading-overarching')).toHaveTextContent('Massive Attack');
            expect(screen.getByText('SCENE 1')).toBeInTheDocument();
            expect(screen.getByText('Massive Attack', { selector: 'p span.text-zinc-300' })).toBeInTheDocument();
            const sceneHeading = screen.getByTestId('zine-heading-scene-1');
            expect(sceneHeading.tagName).toBe('H2');
            expect(sceneHeading).toHaveTextContent('Trip-Hop Noir');
            expect(sceneHeading.className).toContain('text-white');
            expect(sceneHeading.className).toContain('text-3xl');
            expect(sceneHeading.className).not.toContain('text-zinc-400');

            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
            fireEvent.click(screen.getByTestId('zine-heading-edit-btn-overarching'));
            expect(screen.getByTestId('zine-heading-input-overarching')).toHaveAttribute('maxLength', '120');
            fireEvent.keyDown(screen.getByTestId('zine-heading-input-overarching'), { key: 'Escape' });
            fireEvent.click(screen.getByTestId('zine-heading-edit-btn-scene-1'));
            expect(screen.getByTestId('zine-heading-input-scene-1')).toHaveAttribute('maxLength', '40');
            fireEvent.keyDown(screen.getByTestId('zine-heading-input-scene-1'), { key: 'Escape' });

            // 3. Legacy single-scene doc with NO curatedSceneName and NO customName: hides SCENE 1 pill & H2 in Reading Mode, shows + Add Scene Name in Edit Mode
            rerender(
                <DetailsPanel
                    {...baseProps({
                        projectName: 'Radiohead',
                        scenes: [{ ...mockScene, zineTitle: undefined, curatedSceneName: undefined, customName: undefined }],
                        onUpdateZineTitle,
                        onUpdateZineImages: vi.fn(),
                    })}
                />
            );
            expect(screen.queryByText('SCENE 1')).not.toBeInTheDocument();
            expect(screen.queryByTestId('zine-heading-scene-1')).not.toBeInTheDocument();
            expect(screen.getByTestId('zine-heading-add-scene-1')).toHaveTextContent('+ Add Scene Name');

            fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
            expect(screen.queryByText('SCENE 1')).not.toBeInTheDocument();
            expect(screen.queryByTestId('zine-heading-scene-1')).not.toBeInTheDocument();
            expect(screen.queryByTestId('zine-heading-add-scene-1')).not.toBeInTheDocument();
        });

        describe('Zine Editorial Image Curation Assistant (Block-Aware Search Chips & Contextual Indicator Badge)', () => {
            describe('buildGoogleImagesSearchUrl', () => {
                it('constructs modern udm=2 Google Images URL with genre disambiguation', () => {
                    const url = buildGoogleImagesSearchUrl("Harm's Way", "Hardcore Punk / Metalcore");
                    expect(url).toBe("https://www.google.com/search?udm=2&q=Harm's%20Way%20band%20Hardcore%20Punk");
                });

                it('falls back cleanly to artist + band when genre is empty or sentinel', () => {
                    const url = buildGoogleImagesSearchUrl("Nails", "unknown");
                    expect(url).toBe('https://www.google.com/search?udm=2&q=Nails%20band');
                });

                it('uses record label qualifier when entityType is label', () => {
                    const url = buildGoogleImagesSearchUrl("Revelation", "Hardcore Punk / Post-Hardcore", "label");
                    expect(url).toBe('https://www.google.com/search?udm=2&q=Revelation%20record%20label%20Hardcore%20Punk');
                });
            });

            describe('extractBlockArtistChips', () => {
                const mockArtistNodes: any[] = [
                    { id: 'harms-way-us', label: "Harm's Way", type: 'artist' },
                    { id: 'jesus-piece-us', label: 'Jesus Piece', type: 'artist' },
                    { id: 'xibalba-us', label: 'Xibalba', type: 'artist' },
                    { id: 'knocked-loose-us', label: 'Knocked Loose', type: 'artist' },
                    { id: 'powerviolence', label: 'Powerviolence', type: 'genre' },
                    { id: 'closed-casket-activities', label: 'Closed Casket Activities', type: 'label' },
                ];

                const mockCache = new Map<string, any>();
                mockCache.set('harms-way-us', {
                    id: 'harms-way-us',
                    details: { artist: "Harm's Way", genre: 'Hardcore Punk / Metalcore' },
                });
                mockCache.set('jesus-piece-us', {
                    id: 'jesus-piece-us',
                    details: { artist: 'Jesus Piece', genre: 'Metallic Hardcore / Beatdown' },
                });
                mockCache.set('xibalba-us', {
                    id: 'xibalba-us',
                    details: { artist: 'Xibalba', genre: 'Death Metal / Hardcore' },
                });
                mockCache.set('knocked-loose-us', {
                    id: 'knocked-loose-us',
                    details: { artist: 'Knocked Loose', genre: 'Metalcore' },
                });

                it('extracts bold artist and record label entities with entityType while strictly excluding genres', () => {
                    const markdown = "Chicago, where **Harm's Way** pulled apart their fast-paced **powerviolence** origins. Supported by **Closed Casket Activities**, meanwhile **Jesus Piece** weaponized low-end frequencies.";
                    const chips = extractBlockArtistChips(markdown, mockArtistNodes, mockCache);
                    expect(chips).toHaveLength(3);
                    expect(chips[0].name).toBe("Harm's Way");
                    expect(chips[0].entityType).toBe("artist");
                    expect(chips[0].genre).toBe("Hardcore Punk");
                    expect(chips[1].name).toBe("Closed Casket Activities");
                    expect(chips[1].entityType).toBe("label");
                    expect(chips[2].name).toBe("Jesus Piece");
                    expect(chips[2].entityType).toBe("artist");
                    expect(chips[2].genre).toBe("Metallic Hardcore");
                    expect(chips.every(c => c.name !== 'Powerviolence')).toBe(true);
                });

                it('anchors priority Root Artist first in Block 1 and caps total chips at 3', () => {
                    const markdown = 'As the scene expanded, **Xibalba**, **Jesus Piece**, and **Knocked Loose** dragged heavy breakdowns to global festival stages.';
                    // Pass Harm's Way as priority root artist
                    const chips = extractBlockArtistChips(markdown, mockArtistNodes, mockCache, ["Harm's Way"]);
                    expect(chips).toHaveLength(3);
                    expect(chips[0].name).toBe("Harm's Way"); // Root artist anchored first
                    expect(chips[1].name).toBe("Xibalba");
                    expect(chips[2].name).toBe("Jesus Piece");
                    // Knocked Loose omitted because capped at 3
                });

                it('deduplicates entities when priority artist is also mentioned in markdown', () => {
                    const markdown = "Chicago pioneers **Harm's Way** led the vanguard alongside **Jesus Piece**.";
                    const chips = extractBlockArtistChips(markdown, mockArtistNodes, mockCache, ["Harm's Way"]);
                    expect(chips).toHaveLength(2);
                    expect(chips[0].name).toBe("Harm's Way");
                    expect(chips[1].name).toBe("Jesus Piece");
                });
            });

            describe('Toolbar Sizing, Optical Icon Padding & 1-Click Search Chip Actions', () => {
                it('omits numeric badges on [ ✎ Edit ] / [ ✓ Done ] and applies Design System toolbar height & optical icon padding on desktop', () => {
                    const singleSceneCopy = "Chicago hardcore pioneers **Harm's Way** built mechanical juggernauts.";
                    render(
                        <DetailsPanel
                            {...baseProps({
                                scenes: [{
                                    id: 'scene-1',
                                    sceneId: 'scene-1',
                                    title: "Harm's Way",
                                    synthesisRationale: singleSceneCopy,
                                    zineImages: [],
                                }],
                                overarchingRationale: undefined,
                            })}
                        />
                    );

                    const editBtn = screen.getByTestId('zine-edit-toggle-btn');
                    expect(screen.queryByTestId('zine-edit-suggestion-badge')).not.toBeInTheDocument();
                    expect(editBtn).toHaveClass('h-9', 'pl-3', 'pr-4', 'gap-1.5', 'min-w-[88px]');
                    expect(editBtn.querySelector('.material-symbols-outlined')).toHaveClass('-ml-0.5');
                    expect(editBtn).toHaveTextContent('Edit');

                    // Close button shares h-9 toolbar parity with trailing icon optical trim
                    const closeBtn = screen.getByTitle('Close Zine View');
                    expect(closeBtn).toHaveClass('h-9', 'pl-4', 'pr-3', 'gap-1.5');

                    // Enter edit mode -> button shows 'Done' cleanly with no badge
                    fireEvent.click(editBtn);
                    expect(screen.queryByTestId('zine-edit-suggestion-badge')).not.toBeInTheDocument();
                    expect(editBtn).toHaveTextContent('Done');
                    expect(editBtn.querySelector('.material-symbols-outlined')).toHaveClass('-ml-0.5');
                });

                it('keeps Zine Edit toggle free of numeric badges across multi-scene overarching and scene sections', () => {
                    render(
                        <DetailsPanel
                            {...baseProps({
                                overarchingRationale: 'Overarching cross-scene editorial paragraph.',
                                overarchingZineImages: [],
                                scenes: [
                                    {
                                        id: 'scene-1',
                                        sceneId: 'scene-1',
                                        title: "Harm's Way",
                                        synthesisRationale: 'Scene 1 editorial paragraph.',
                                        zineImages: [],
                                    },
                                    {
                                        id: 'scene-2',
                                        sceneId: 'scene-2',
                                        title: "Jesus Piece",
                                        synthesisRationale: 'Scene 2 editorial paragraph.',
                                        zineImages: [],
                                    },
                                ],
                            })}
                        />
                    );

                    expect(screen.queryByTestId('zine-edit-suggestion-badge')).not.toBeInTheDocument();
                    expect(screen.getByTestId('zine-edit-toggle-btn')).toHaveTextContent('Edit');
                });

                it('opens inline Wikimedia picker, pre-fills editable caption upon chip click, and launches Google Images udm=2 from fallback button', async () => {
                    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
                    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
                        ok: true,
                        json: async () => ({ query: { pages: {} } }),
                    } as any);
                    const mockNodes: any[] = [
                        { id: 'harms-way-us', label: "Harm's Way", type: 'artist' },
                        { id: 'xibalba-us', label: 'Xibalba', type: 'artist' },
                    ];

                    const mockCache = new Map<string, any>();
                    mockCache.set('xibalba-us', {
                        id: 'xibalba-us',
                        details: { artist: 'Xibalba', genre: 'Death Metal / Hardcore' },
                    });

                    render(
                        <DetailsPanel
                            {...baseProps({
                                overarchingRationale: "Block 1 covers **Harm's Way**.\n\nBlock 2 covers **Xibalba**.",
                                overarchingZineImages: [],
                                graphData: { nodes: mockNodes, links: [] },
                                detailsCache: mockCache,
                            })}
                        />
                    );

                    // Enter edit mode
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));

                    // Block 1 should have Harm's Way chip
                    const harmsWayChip = screen.getByTestId('zine-chip-search-overarching-0-harms-way-us');
                    expect(harmsWayChip).toBeInTheDocument();
                    expect(harmsWayChip).toHaveTextContent("Harm's Way");

                    // Click the chip -> opens inline picker WITHOUT jumping immediately to Google Images
                    fireEvent.click(harmsWayChip);
                    expect(openSpy).not.toHaveBeenCalled();

                    // Inline Wikimedia picker & URL editor open for Block 1
                    expect(screen.getByTestId('zine-slot-form-overarching-0')).toBeInTheDocument();
                    expect(screen.getByTestId('zine-wikimedia-picker-overarching-0')).toBeInTheDocument();
                    const captionInput = screen.getByTestId('zine-slot-caption-input-overarching-0') as HTMLInputElement;

                    // Caption pre-filled with clicked artist name
                    expect(captionInput.value).toBe("Harm's Way");

                    // Caption remains 100% editable
                    fireEvent.change(captionInput, { target: { value: "Harm's Way Live at Sound and Fury" } });
                    expect(captionInput.value).toBe("Harm's Way Live at Sound and Fury");

                    // Clicking the Google Images fallback button opens udm=2 URL
                    fireEvent.click(screen.getByTestId('zine-google-images-fallback-overarching-0'));
                    expect(openSpy).toHaveBeenCalledWith(
                        expect.stringContaining('https://www.google.com/search?udm=2&q='),
                        '_blank',
                        'noopener,noreferrer'
                    );

                    fetchSpy.mockRestore();
                    openSpy.mockRestore();
                });
            });

            describe('Image-Weighted & End-Tapered 3-Column Balancing (partitionBlockIndicesIntoThreeColumns)', () => {
                it('estimates editorial block visual line height accurately for prose, bullets, and 16:10 image slots', () => {
                    const prose = "This is a single short sentence.";
                    expect(estimateEditorialBlockHeight(prose, false)).toBe(1);
                    expect(estimateEditorialBlockHeight(prose, true)).toBe(13.5);

                    const longProse = "Hardcore punk used to be measured strictly in velocity, but somewhere along the line it shifted.";
                    expect(estimateEditorialBlockHeight(longProse, false)).toBe(3);

                    const bulletList = "- First item\n- Second item\n- Third item";
                    expect(estimateEditorialBlockHeight(bulletList, false)).toBeCloseTo(5.4, 1);
                });

                it('deterministically selects [[0, 1, 2], [3, 4], [5, 6]] for Harm\'s Way (7 blocks, photos 0..5) enforcing H1 >= H2 >= H3 end-taper', () => {
                    const harmsWayBlocks = [
                        "Hardcore punk used to be measured strictly in velocity, but somewhere along the evolutionary timeline, it became an arms race of sheer, suffocating weight. Trace this mutation back to its uncompromising roots, and Chicago's Harm's Way stands as a monumental monolith of sonic brutality. Emerging from the underground with a vicious blend of powerviolence and beatdown, they systematically carved away excess speed to focus on crushing, mid-tempo hostility, laying a heavy foundation for the metallic renaissance to come.",
                        "To understand this industrialization of heavy music, you have to map the surrounding architects of sonic violence. Nails provided the modern blueprint for outright hostility by utilizing HM-2 guitar distortion and blistering speed. Full of Hell took that extreme aggression and pushed it completely off the cliff, collapsing grindcore and death metal into terrifying walls of harsh noise.",
                        "As the speed fractured, the scene began dragging itself through the mud. Xibalba and Jesus Piece weaponized low-end frequencies to pull cavernous death metal weight into mid-tempo beatdown grooves down to its rawest, most muscular essence. Meanwhile, Twitching Tongues completely disrupted the ecosystem by injecting theatrical doom metal crooning into the center of oppressive, slow-burn breakdowns.",
                        "Simultaneously, a sect of bands began rewiring the genre with digital dread. Code Orange and Vein.fm ripped up the late-90s mathcore playbook, rebuilding it with synthetic noise, drum-and-bass breaks, and industrial glitching. Sanction mirrored this claustrophobia in the underground by offering a raw, unfiltered take on early 2000s panic-chord violence.",
                        "Eventually, this subterranean pressure breached the mainstream. Knocked Loose dragged dissonant beatdowns to global festival stages without diluting a single drop of ferocity. Incendiary brought razor-sharp socio-political lyricism over classic 90s groove, while Gatecreeper supplied arena-ready death metal stomp. Preserving the foundational hardcore ethos through it all stood Terror, acting as the uncompromising heartbeat of the entire movement.",
                        `None of this cross-pollination happened in a vacuum, as visionary record labels built the scaffolding for this extreme renaissance:

- Closed Casket Activities curated the definitive aesthetic and sonic standard of the modern heavy underground.
- Southern Lord bridged the gap between sludge, crust punk, and pure amplifier worship.
- Pure Noise provided a massive launchpad for modern hardcore and alternative counterculture.
- Metal Blade, Century Media, and Roadrunner laid the historical groundwork for extreme metal's eventual collision with hardcore.`,
                        "Pull these threads together and you no longer just see a collection of bands playing heavy music. You uncover a living, breathing ecosystem where punk velocity, death metal weight, and electronic decay merge into an unstoppable, mechanized force."
                    ];

                    const harmsWayImages = [
                        { url: "https://example.com/harms-way.jpg" },
                        { url: "https://example.com/nails.jpg" },
                        { url: "https://example.com/jesus-piece.jpg" },
                        { url: "https://example.com/code-orange.jpg" },
                        { url: "https://example.com/knocked-loose.jpg" },
                        { url: "https://example.com/closed-casket.jpg" },
                        null
                    ];

                    const partition = partitionBlockIndicesIntoThreeColumns(harmsWayBlocks, harmsWayImages);
                    expect(partition).toEqual([[0, 1, 2], [3, 4], [5, 6]]);

                    // Verify H1 >= H2 >= H3
                    const heights = harmsWayBlocks.map((b, i) => estimateEditorialBlockHeight(b, Boolean(harmsWayImages[i]?.url)));
                    const h1 = partition[0].reduce((sum, idx) => sum + heights[idx], 0);
                    const h2 = partition[1].reduce((sum, idx) => sum + heights[idx], 0);
                    const h3 = partition[2].reduce((sum, idx) => sum + heights[idx], 0);
                    expect(h1).toBeGreaterThanOrEqual(h2);
                    expect(h2).toBeGreaterThanOrEqual(h3);
                });

                it('deterministically selects [[0, 1], [2, 3], [4, 5]] for To Kill (6 blocks, photos 0, 1, 4) avoiding single-closing-paragraph underflow in Column 3', () => {
                    const toKillBlocks = [
                        "To Kill emerged from Rome's blistering straight edge hardcore lineage in the early 2000s, weaponizing heavy metallic breakdowns, fast European thrash tempo, and uncompromising ethical vegan straight edge lyricism. Their relentless tour ethic placed them at the crossroads of European and American hardcore.",
                        "To map their sonic coordinates, look directly to Converge and Integrity. The chaotic dissonance of Salem, Massachusetts and the dark apocalyptic metallic terror of Cleveland provided the bedrock for modern metallic hardcore velocity and explosive live ferocity across continental Europe.",
                        "Meanwhile, melodic hardcore counterweights like Shai Hulud expanded the vocabulary of emotive, intricate guitar counterpoints that influenced Rome's songwriting dynamics.",
                        `European counterparts created a vibrant transatlantic touring network that amplified To Kill's international reach:

- Arkangel defined the Belgian H8000 edge-metal fury that swept across mainland Europe.
- Maroon brought punishing German metalcore grooves to shared festival stages.
- Purified in Blood synthesized Norwegian metal velocity with unrelenting hardcore ethics.
- Sunrise and Born From Pain solidified the Eastern European and Dutch connections.
- Gather established deep DIY solidarity across underground activist communities.`,
                        "Century Media and GSR Music recognized the explosive power of this European movement, signing flagship heavy artists and cementing the distribution pipeline between underground European venues and global festival stages.",
                        "Decades later, the legacy of Rome straight edge endures as proof that urgent hardcore conviction and metallic weight can transcend regional scenes to inspire a global movement."
                    ];

                    const toKillImages = [
                        { url: "https://example.com/to-kill.jpg" },
                        { url: "https://example.com/converge.jpg" },
                        null,
                        null,
                        { url: "https://example.com/century-media.jpg" },
                        null
                    ];

                    const partition = partitionBlockIndicesIntoThreeColumns(toKillBlocks, toKillImages);
                    expect(partition).toEqual([[0, 1], [2, 3], [4, 5]]);

                    // Verify H1 >= H2 >= H3
                    const heights = toKillBlocks.map((b, i) => estimateEditorialBlockHeight(b, Boolean(toKillImages[i]?.url)));
                    const h1 = partition[0].reduce((sum, idx) => sum + heights[idx], 0);
                    const h2 = partition[1].reduce((sum, idx) => sum + heights[idx], 0);
                    const h3 = partition[2].reduce((sum, idx) => sum + heights[idx], 0);
                    expect(h1).toBeGreaterThanOrEqual(h2);
                    expect(h2).toBeGreaterThanOrEqual(h3);
                });

                it('balances Column 1 and Column 2 without starving Column 1 for American Football (7 blocks, 1 photo on Block 0) while keeping Column 3 shortest', () => {
                    const americanFootballBlocks = [
                        "Emo was not born in a vacuum; it was a beautiful accident of hardcore kids discovering open tunings and slowing down their heart rates.",
                        "Map the early shift away from aggressive youth crew punk. Revelation Records laid the foundation for heavy music, but bands like Sunny Day Real Estate and Texas Is the Reason pulled apart that aggression to uncover soaring, vulnerable post-hardcore.",
                        "Trace this evolution to Chicago, where Cap'n Jazz created the frantic big bang of Midwest Emo. Their eventual collapse birthed a sprawling family tree of experimental indie rock. Tim Kinsella dismantled song structures entirely with the avant-garde Joan of Arc and deconstructed rhythm alongside his old bandmates in Owls.",
                        "Meanwhile, his brother Mike Kinsella pivoted toward meticulous restraint. He formed American Football, blending Math Rock time signatures with quiet, melancholic lyricism. Their defining masterpiece was perfectly preserved by Polyvinyl Record Co., establishing a new sonic blueprint for intricate guitar music.",
                        "The surrounding Midwest ecosystem was boiling over with kindred spirits challenging punk velocity. Braid engineered sharp, jagged math-rock guitar angles across Champaign, while The Promise Ring brought bright power-pop hooks and melodic heart to Milwaukee.",
                        `Regional labels acted as vital cultural anchors for this sensitive revolution:

- Jade Tree documented the emotional dissonance of Promise Ring and Cap'n Jazz.
- Polyvinyl Record Co. captured the subtle technical intimacy of American Football.
- Deep Elm Records packaged the movement for suburban youth through their seminal The Emo Diaries compilations.
- Crank! A Record Company bridged West Coast indie sensibility with Midwestern vulnerability.`,
                        "Pull the scene apart, and you realize that Midwest emo is not just a localized genre. It is a sprawling, interconnected network of punk veterans, avant-garde experimenters, and poetic kids who collectively decided that emotional vulnerability was heavier than distortion."
                    ];

                    const americanFootballImages = [
                        { url: "https://example.com/american-football.jpg" },
                        null,
                        null,
                        null,
                        null,
                        null,
                        null
                    ];

                    const partitionWithPhoto = partitionBlockIndicesIntoThreeColumns(americanFootballBlocks, americanFootballImages);
                    // Stage 2 Starved-Column-3 Rescue prevents stranding Block 6 alone while keeping Col 1 balanced
                    expect(partitionWithPhoto[0].length).toBeGreaterThanOrEqual(2);
                    expect(partitionWithPhoto).toEqual([[0, 1], [2, 3, 4], [5, 6]]);

                    const heights = americanFootballBlocks.map((b, i) => estimateEditorialBlockHeight(b, Boolean(americanFootballImages[i]?.url)));
                    const h1 = partitionWithPhoto[0].reduce((sum, idx) => sum + heights[idx], 0);
                    const h2 = partitionWithPhoto[1].reduce((sum, idx) => sum + heights[idx], 0);
                    const h3 = partitionWithPhoto[2].reduce((sum, idx) => sum + heights[idx], 0);

                    // Col 3 is no longer starved beneath the tallest column
                    expect(h3).toBeGreaterThanOrEqual(0.4 * Math.max(h1, h2, h3));

                    // Also verify when unillustrated (0 photos), Stage 2 rescues Col 3 without starving Col 1
                    const partitionNoPhoto = partitionBlockIndicesIntoThreeColumns(americanFootballBlocks, []);
                    expect(partitionNoPhoto[0].length).toBeGreaterThanOrEqual(2);
                    expect(partitionNoPhoto).toEqual([[0, 1, 2], [3, 4], [5, 6]]);
                });

                it('balances 4-block editorials dynamically (1990s Emo with curated photos and bullet crossover block)', () => {
                    const emoBlocks = [
                        "The story of modern alternative music is a tale of hardcore kids learning how to whisper. In the late 1990s, the aggressive youth crew punk of the previous decade began to splinter. In Chicago, the volatile energy of Cap'n Jazz birthed the intricate, polyrhythmic framework of Midwest Emo. Out of this midwestern big bang came American Football, a band that slowed the frantic pulse of punk into a melancholic twilight. Labels like Polyvinyl Record Co. and Doghouse captured this tectonic shift, proving that the intensity of post-hardcore could be channeled into quiet, meticulous restraint rather than pure volume.",
                        "Meanwhile, a parallel mutation was gestating in the humid basements of South Florida. Down south, bands like Rocking Horse Winner and Discount were actively rewriting the regional playbook. They traded the punishing breakdowns of their local scenes for bright, expansive indie rock hooks. This was an era defined by transitional friction, nurtured by grassroots imprints like Kat Records. Heavy music veterans realized they wanted to sing, stitching the raw energy of underground emo to a soaring, melodic accessibility.",
                        "This regional incubator ultimately produced the massive commercial explosion of the early 2000s. The dense, math-leaning dual guitars of Further Seems Forever directly birthed the stadium-sized acoustic vulnerability of Dashboard Confessional. At the exact same time, New Found Glory weaponized the local bounce into anthemic pop-punk. This was no longer a localized secret. It was a cultural takeover.",
                        "The secret architecture of this evolution relies on a few critical crossover points:\n\n* The Get Up Kids took the fragile Midwest blueprint and injected it with relentless pop-punk velocity, effectively building the bridge to the mainstream.\n\n* Rainer Maria anchored both the Midwestern and Florida-adjacent scenes by elevating dual-vocal indie rock above simple teenage angst.\n\n* Cultural epicenters like Vagrant and Drive-Thru capitalized on this exact lineage, packaging the emotional resonance of the basement for global arena consumption."
                    ];
                    const emoImages = [
                        { url: "https://example.com/american-football.jpg" },
                        { url: "https://example.com/rocking-horse-winner.jpg" },
                        { url: "https://example.com/dashboard-confessional.jpg" },
                        null
                    ];

                    const partition = partitionBlockIndicesIntoThreeColumns(emoBlocks, emoImages);
                    // Evaluates to [[0, 1], [2], [3]] so Col 3 does not tower over Col 1 and Col 2
                    expect(partition).toEqual([[0, 1], [2], [3]]);

                    const heights = emoBlocks.map((b, i) => estimateEditorialBlockHeight(b, Boolean(emoImages[i]?.url)));
                    const h1 = partition[0].reduce((sum, idx) => sum + heights[idx], 0);
                    const h2 = partition[1].reduce((sum, idx) => sum + heights[idx], 0);
                    const h3 = partition[2].reduce((sum, idx) => sum + heights[idx], 0);

                    // End-taper: Col 1 leads, Col 2 follows, Col 3 is shortest
                    expect(h1).toBeGreaterThanOrEqual(h2);
                    expect(h3).toBeLessThan(h1);
                    expect(h3).toBeLessThanOrEqual(h2);
                });

                it('naturally preserves [[0], [1], [2, 3]] on 4 blocks when blocks 2 and 3 fit within column budget', () => {
                    const taperedBlocks = [
                        "A long introductory paragraph discussing the origin of the scene and early precursors in detail.\nSecond line of historical context.",
                        "Another substantial paragraph exploring the regional expansion and second wave evolution.\nSecond line of expansion context.",
                        "A brief transition paragraph.",
                        "A short closing note."
                    ];
                    const partition = partitionBlockIndicesIntoThreeColumns(taperedBlocks);
                    expect(partition).toEqual([[0], [1], [2, 3]]);
                });

                it('balances equal un-illustrated text-only blocks cleanly across 3 columns', () => {
                    const sixBlocks = Array(6).fill('A moderately sized editorial paragraph describing the evolution of the genre.');
                    expect(partitionBlockIndicesIntoThreeColumns(sixBlocks)).toEqual([[0, 1], [2, 3], [4, 5]]);

                    const fiveBlocks = Array(5).fill('A moderately sized editorial paragraph describing the evolution of the genre.');
                    expect(partitionBlockIndicesIntoThreeColumns(fiveBlocks)).toEqual([[0, 1], [2, 3], [4]]);
                });

                it('maintains zero layout jump when toggling [ ✎ Edit ] / [ ✓ Done ] with curated images', () => {
                    const harmsWayBlocks = [
                        "Hardcore punk used to be measured strictly in velocity...",
                        "To understand this industrialization of heavy music...",
                        "As the speed fractured, the scene began dragging itself...",
                        "Simultaneously, a sect of bands began rewiring the genre...",
                        "Eventually, this subterranean pressure breached the mainstream...",
                        "None of this cross-pollination happened in a vacuum...",
                        "Pull these threads together and you uncover a living ecosystem."
                    ];

                    const curatedImages = [
                        'https://example.com/harms-way.jpg',
                        'https://example.com/nails.jpg',
                        'https://example.com/jesus-piece.jpg',
                        'https://example.com/code-orange.jpg',
                        'https://example.com/knocked-loose.jpg',
                        'https://example.com/closed-casket.jpg'
                    ];

                    render(
                        <DetailsPanel
                            {...baseProps({
                                scenes: [{
                                    id: 'scene-1',
                                    sceneId: 'scene-1',
                                    title: "Harm's Way",
                                    synthesisRationale: harmsWayBlocks.join('\n\n'),
                                    zineImages: curatedImages,
                                }],
                                overarchingRationale: undefined,
                            })}
                        />
                    );

                    // In reading mode with curated images:
                    // Block 2 (Jesus Piece) must be in Column 1 along with Blocks 0 and 1
                    const block2Reading = screen.getByTestId('zine-editorial-block-scene-1-2');
                    const col0Reading = block2Reading.parentElement;
                    expect(col0Reading).toHaveClass('flex-col');
                    expect(screen.getByTestId('zine-editorial-block-scene-1-0').parentElement).toBe(col0Reading);
                    expect(screen.getByTestId('zine-editorial-block-scene-1-1').parentElement).toBe(col0Reading);

                    // Enter edit mode
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    expect(screen.getByTestId('zine-edit-toggle-btn')).toHaveTextContent('Done');

                    // In edit mode: Block 2 remains in Column 1 (zero layout jump)
                    const block2Editing = screen.getByTestId('zine-editorial-block-scene-1-2');
                    const col0Editing = block2Editing.parentElement;
                    expect(screen.getByTestId('zine-editorial-block-scene-1-0').parentElement).toBe(col0Editing);
                    expect(screen.getByTestId('zine-editorial-block-scene-1-1').parentElement).toBe(col0Editing);
                });
            });
        });
    });

    describe('Phase B2.11 SCENE CIRCLE Defensive Member & Self-Reference Filtering', () => {
        it('filters out members and self-references from SCENE CIRCLE chips', () => {
            const mockNode = { id: 'slipknot-us', type: 'artist', label: 'Slipknot' };
            const mockDetails = {
                summary: 'Influential American nu metal band from Des Moines, Iowa.',
                members: [
                    'Corey Taylor (Lead Vocals)',
                    'Shawn Crahan (Custom Percussion, Backing Vocals)',
                    'Mick Thomson (Guitars)'
                ],
                details: {
                    artist: 'Slipknot',
                    notableArtists: ['Corey Taylor', 'Deftones', 'Korn', 'Slipknot', 'Shawn Crahan']
                },
                links: []
            };

            render(
                <NodeDetailsCard
                    node={mockNode as any}
                    details={mockDetails as any}
                    isLoading={false}
                    isGlobalLoading={false}
                    graphData={{ nodes: [], links: [] } as any}
                    libraryArtists={[]}
                    seedArtists={[]}
                    onAddArtist={() => { }}
                    isSmallScreen={false}
                    onClose={() => { }}
                    onNodeClick={() => { }}
                    onNavigate={() => { }}
                    chatHistory={[]}
                    onSendMessage={() => { }}
                    isChatLoading={false}
                    chatMode="instant"
                    onChatModeChange={() => { }}
                    liveMessageCount={0}
                    isInStack={false}
                    onToggleStack={() => { }}
                    stack={[]}
                />
            );

            // Peer bands must be present
            expect(screen.getByText('Deftones')).toBeInTheDocument();
            expect(screen.getByText('Korn')).toBeInTheDocument();

            // Band members must NOT appear in Scene Circle buttons
            const allButtons = screen.getAllByRole('button');
            const buttonTexts = allButtons.map(b => b.textContent);
            expect(buttonTexts).not.toContain('Corey Taylor');
            expect(buttonTexts).not.toContain('Shawn Crahan');

            // Artist self-reference must NOT appear in Scene Circle buttons
            expect(buttonTexts).not.toContain('Slipknot');
        });

        it('completely hides SCENE CIRCLE header when all notableArtists are members (System of a Down scenario)', () => {
            const mockNode = { id: 'system-of-a-down-us', type: 'artist', label: 'System of a Down' };
            const mockDetails = {
                summary: 'Armenian-American heavy metal band from Glendale, California.',
                members: [
                    'Serj Tankian (Lead Vocals, Keyboards)',
                    'Daron Malakian (Guitar, Vocals)',
                    'Shavo Odadjian (Bass)',
                    'John Dolmayan (Drums)'
                ],
                details: {
                    artist: 'System of a Down',
                    notableArtists: ['Serj Tankian', 'Daron Malakian', 'Shavo Odadjian', 'John Dolmayan']
                },
                links: []
            };

            render(
                <NodeDetailsCard
                    node={mockNode as any}
                    details={mockDetails as any}
                    isLoading={false}
                    isGlobalLoading={false}
                    graphData={{ nodes: [], links: [] } as any}
                    libraryArtists={[]}
                    seedArtists={[]}
                    onAddArtist={() => { }}
                    isSmallScreen={false}
                    onClose={() => { }}
                    onNodeClick={() => { }}
                    onNavigate={() => { }}
                    chatHistory={[]}
                    onSendMessage={() => { }}
                    isChatLoading={false}
                    chatMode="instant"
                    onChatModeChange={() => { }}
                    liveMessageCount={0}
                    isInStack={false}
                    onToggleStack={() => { }}
                    stack={[]}
                />
            );

            // Members section renders correctly
            expect(screen.getByText('Members')).toBeInTheDocument();

            // Scene Circle header must be completely hidden because all entries were members
            expect(screen.queryByText('Scene Circle')).not.toBeInTheDocument();
        });
    });

    describe('V45.10 Discography Empty State', () => {
        it('renders Discography heading, intentional empty message, and Artist Catalog links when an Artist card has discography: []', async () => {
            const mockNode = { id: 'lung-leg-gb', type: 'artist', label: 'Lung Leg' };
            const mockDetails = {
                summary: 'Glasgow 1990s DIY indie rock band.',
                details: { artist: 'Lung Leg', genre: 'Indie Rock', origin: 'Glasgow, United Kingdom', founded: '1994' },
                discography: [],
                links: [],
            };

            render(
                <NodeDetailsCard
                    node={mockNode as any}
                    details={mockDetails as any}
                    isLoading={false}
                    isGlobalLoading={false}
                    graphData={{ nodes: [], links: [] } as any}
                    libraryArtists={[]}
                    seedArtists={[]}
                    onAddArtist={() => { }}
                    isSmallScreen={false}
                    onClose={() => { }}
                    onNodeClick={() => { }}
                    onNavigate={() => { }}
                    chatHistory={[]}
                    onSendMessage={() => { }}
                    isChatLoading={false}
                    chatMode="instant"
                    onChatModeChange={() => { }}
                    liveMessageCount={0}
                    isInStack={false}
                    onToggleStack={() => { }}
                    stack={[]}
                />
            );

            expect(screen.getByText('Selected Works')).toBeInTheDocument();
            const emptyState = screen.getByTestId('essential-listening-empty');
            expect(emptyState).toHaveTextContent(
                'No verified releases found in the digital catalog. Explore via YouTube or Bandcamp below.'
            );
            expect(emptyState.textContent).not.toContain('—');
            expect(await screen.findByText('YouTube')).toBeInTheDocument();
            expect(await screen.findByText('Bandcamp')).toBeInTheDocument();

            // Artist Catalog and Deep Connections share calm neutral rounded-xl containers (no sharp corners or resting Brand Yellow outline)
            const catalogBox = screen.getByTestId('deep-cuts-catalog-container');
            expect(catalogBox.className).toContain('rounded-xl');
            expect(catalogBox.className).toContain('border-zinc-800');
            expect(catalogBox.className).not.toContain('border-primary');
            expect(catalogBox.className).not.toContain('bg-primary/5');

            const connectionsBox = screen.getByTestId('deep-cuts-connections-container');
            expect(connectionsBox.className).toContain('rounded-xl');
            expect(connectionsBox.className).toContain('border-zinc-800');
            expect(connectionsBox.className).not.toContain('border-primary');
        });

        it('omits Key Catalog Releases when a Label card has discography: []', () => {
            const mockNode = { id: 'vesuvius', type: 'label', label: 'Vesuvius' };
            const mockDetails = {
                summary: 'Independent Glasgow record label.',
                details: { artist: 'Vesuvius', genre: 'Indie Rock', origin: 'Glasgow, United Kingdom', founded: '1995' },
                discography: [],
                links: [],
            };

            render(
                <NodeDetailsCard
                    node={mockNode as any}
                    details={mockDetails as any}
                    isLoading={false}
                    isGlobalLoading={false}
                    graphData={{ nodes: [], links: [] } as any}
                    libraryArtists={[]}
                    seedArtists={[]}
                    onAddArtist={() => { }}
                    isSmallScreen={false}
                    onClose={() => { }}
                    onNodeClick={() => { }}
                    onNavigate={() => { }}
                    chatHistory={[]}
                    onSendMessage={() => { }}
                    isChatLoading={false}
                    chatMode="instant"
                    onChatModeChange={() => { }}
                    liveMessageCount={0}
                    isInStack={false}
                    onToggleStack={() => { }}
                    stack={[]}
                />
            );

            expect(screen.queryByText('Key Catalog Releases')).not.toBeInTheDocument();
            expect(screen.queryByTestId('essential-listening-empty')).not.toBeInTheDocument();
        });
    });

    describe('V45.12 UI Polish & One-Tap Copy Interaction Suite', () => {
        beforeEach(() => {
            vi.clearAllMocks();
            if (!navigator.clipboard) {
                Object.assign(navigator, {
                    clipboard: {
                        writeText: vi.fn().mockResolvedValue(undefined),
                    },
                });
            } else {
                vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
            }
        });

        describe('Zine Edit Mode Inline Clear Buttons', () => {
            const threeParagraphMarkdown = "Paragraph 1\n\nParagraph 2\n\nParagraph 3";
            const baseZineScenes = [
                {
                    sceneId: 'scene-1',
                    id: 'scene-1',
                    name: 'Scene 1',
                    title: 'Scene 1',
                    seedArtists: 'Dashboard Confessional',
                    rationale: threeParagraphMarkdown,
                    graphData: {
                        nodes: [{ id: 'scene-1::dc', label: 'Dashboard Confessional', type: 'artist' }],
                        links: [],
                    },
                },
            ];
            const baseZineGraph = {
                nodes: [{ id: 'scene-1::dc', label: 'Dashboard Confessional', type: 'artist' }],
                links: [],
                synthesisRationale: threeParagraphMarkdown,
            } as any;

            const baseProps = (overrides: Record<string, any> = {}) => ({
                selectedNode: baseZineGraph.nodes[0],
                activeNodes: baseZineGraph.nodes,
                detailsCache: new Map(),
                loadingNodeIds: new Set<string>(),
                onTogglePinNode: () => { },
                pinnedNodes: new Set<string>(),
                onRefreshNode: () => { },
                error: null,
                systemError: null,
                graphData: baseZineGraph,
                libraryArtists: [],
                seedArtists: ['Dashboard Confessional'],
                onAddArtist: () => { },
                isCollapsed: false,
                onToggleCollapse: () => { },
                isSmallScreen: false,
                onNodeClick: () => { },
                onNavigate: () => { },
                isGlobalLoading: false,
                onCancelGlobalLoading: () => { },
                unreadCount: 0,
                isActive: true,
                isMagazineViewOpen: true,
                onMagazineViewToggle: () => { },
                chatHistories: new Map(),
                onUpdateChatHistories: () => { },
                onAddToStack: () => { },
                scenes: baseZineScenes,
                overarchingRationale: threeParagraphMarkdown,
                user: { uid: 'owner-1' },
                isGuest: false,
                onUpdateZineImages: vi.fn(),
                onUpdateZineTitle: vi.fn(),
                onUpdateZineIntro: vi.fn(),
                ...overrides,
            });

            it('renders clear (×) button on Photo Slot URL and Caption inputs when non-empty and clears values on tap', () => {
                render(<DetailsPanel {...baseProps()} />);

                // Enter edit mode
                const editToggle = screen.getByTestId('zine-edit-toggle-btn');
                fireEvent.click(editToggle);

                // Open photo slot 0 editor
                const addPhotoBtn = screen.getByTestId('zine-slot-add-scene-1-0');
                fireEvent.click(addPhotoBtn);

                const urlInput = screen.getByTestId('zine-slot-input-scene-1-0') as HTMLInputElement;
                const captionInput = screen.getByTestId('zine-slot-caption-input-scene-1-0') as HTMLInputElement;

                // Initially empty - clear buttons not present
                expect(screen.queryByLabelText('Clear image URL')).not.toBeInTheDocument();
                expect(screen.queryByLabelText('Clear caption')).not.toBeInTheDocument();

                // Type URL
                fireEvent.change(urlInput, { target: { value: 'https://images.unsplash.com/photo.jpg' } });
                const clearUrlBtn = screen.getByLabelText('Clear image URL');
                expect(clearUrlBtn).toBeInTheDocument();

                // Clear URL
                fireEvent.click(clearUrlBtn);
                expect(urlInput.value).toBe('');
                expect(screen.queryByLabelText('Clear image URL')).not.toBeInTheDocument();

                // Type Caption
                fireEvent.change(captionInput, { target: { value: 'Press Photo' } });
                const clearCaptionBtn = screen.getByLabelText('Clear caption');
                expect(clearCaptionBtn).toBeInTheDocument();

                // Clear Caption
                fireEvent.click(clearCaptionBtn);
                expect(captionInput.value).toBe('');
                expect(screen.queryByLabelText('Clear caption')).not.toBeInTheDocument();
            });

            it('keeps true-inline Headline free of cramped Clear (×) button and reverts on Escape', () => {
                render(<DetailsPanel {...baseProps()} />);

                // Enter edit mode
                fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));

                // Open headline editor
                const editTitleBtn = screen.getByTestId('zine-heading-edit-btn-overarching');
                fireEvent.click(editTitleBtn);

                const headlineInput = screen.getByTestId('zine-heading-input-overarching') as HTMLTextAreaElement;
                const initialTitle = headlineInput.value;
                expect(initialTitle).not.toBe('');
                expect(screen.queryByLabelText('Clear headline')).not.toBeInTheDocument();

                fireEvent.change(headlineInput, { target: { value: 'Temporary Draft' } });
                fireEvent.keyDown(headlineInput, { key: 'Escape' });
                expect(screen.getByTestId('zine-heading-overarching')).toHaveTextContent(initialTitle);
            });

            it('provides one-tap Paste on empty Photo Slot URL input, swaps cleanly with Clear (×), and handles empty or blocked clipboard', async () => {
                const origClipboard = navigator.clipboard;
                const readTextMock = vi.fn().mockResolvedValue('  https://images.unsplash.com/pasted.jpg  ');
                Object.defineProperty(navigator, 'clipboard', {
                    configurable: true,
                    value: { readText: readTextMock, writeText: vi.fn() },
                });

                try {
                    render(<DetailsPanel {...baseProps()} />);

                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    fireEvent.click(screen.getByTestId('zine-slot-add-scene-1-0'));

                    const urlInput = screen.getByTestId('zine-slot-input-scene-1-0') as HTMLInputElement;
                    expect(urlInput).toHaveAttribute('inputMode', 'url');
                    expect(urlInput.className).toContain('select-text');
                    expect(urlInput.className).toContain('touch-auto');

                    // Empty input shows Paste button and hides Clear button
                    const pasteBtn = screen.getByTestId('zine-slot-paste-scene-1-0');
                    expect(pasteBtn).toHaveAttribute('aria-label', 'Paste image URL');
                    expect(screen.queryByLabelText('Clear image URL')).not.toBeInTheDocument();

                    // One-tap Paste fills trimmed URL and swaps to Clear (×)
                    await act(async () => {
                        fireEvent.click(pasteBtn);
                    });
                    expect(readTextMock).toHaveBeenCalledTimes(1);
                    expect(urlInput.value).toBe('https://images.unsplash.com/pasted.jpg');
                    expect(screen.queryByTestId('zine-slot-paste-scene-1-0')).not.toBeInTheDocument();
                    expect(screen.getByLabelText('Clear image URL')).toBeInTheDocument();

                    // Clear returns to Paste button
                    fireEvent.click(screen.getByLabelText('Clear image URL'));
                    expect(urlInput.value).toBe('');
                    expect(screen.getByTestId('zine-slot-paste-scene-1-0')).toBeInTheDocument();

                    // Empty clipboard shows non-blocking hint
                    readTextMock.mockResolvedValueOnce('   ');
                    await act(async () => {
                        fireEvent.click(screen.getByTestId('zine-slot-paste-scene-1-0'));
                    });
                    expect(screen.getByTestId('zine-slot-error-scene-1-0')).toHaveTextContent(
                        'Clipboard is empty. Copy an image URL first.'
                    );

                    // Permission denied shows em-dash-free fallback and focuses URL input
                    readTextMock.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
                    await act(async () => {
                        fireEvent.click(screen.getByTestId('zine-slot-paste-scene-1-0'));
                    });
                    const errEl = screen.getByTestId('zine-slot-error-scene-1-0');
                    expect(errEl).toHaveTextContent('Clipboard access blocked. Long-press the field to paste.');
                    expect(errEl.textContent).not.toContain('—');
                    expect(document.activeElement).toBe(urlInput);
                } finally {
                    Object.defineProperty(navigator, 'clipboard', {
                        configurable: true,
                        value: origClipboard,
                    });
                }
            });

            it('disables Zine scroll container touch-action pan-y interference on mobile and uses single overflow-hidden overlay in GraphPage', () => {
                render(<DetailsPanel {...baseProps({ isSmallScreen: true })} />);

                const scrollContainer = document.getElementById('magazine-scroll-container')!;
                expect(scrollContainer.style.touchAction).toBe('');
                expect(scrollContainer.style.overflowAnchor).toBe('');
                expect(scrollContainer.style.overscrollBehaviorY).toBe('contain');

                fireEvent.click(screen.getByTestId('zine-edit-toggle-btn-mobile'));
                fireEvent.click(screen.getByTestId('zine-slot-add-scene-1-0'));
                const form = screen.getByTestId('zine-slot-form-scene-1-0');
                expect(form.className).toContain('select-text');
                expect(form.className).toContain('touch-auto');
                const captionInput = screen.getByTestId('zine-slot-caption-input-scene-1-0');
                expect(captionInput.className).toContain('select-text');
                expect(captionInput.className).toContain('touch-auto');

                const graphPageSrc = fs.readFileSync(path.resolve(__dirname, './GraphPage.tsx'), 'utf-8');
                expect(graphPageSrc).toContain(
                    'className="fixed inset-0 z-[1000] bg-zinc-900 overflow-hidden overscroll-contain zine-print-unlock"'
                );
            });

            it('preserves visual reading position across Edit ↔ Done toggles (top-of-page, mid-article photo/heading, image-free heading, and Deep Cuts cards)', () => {
                const origGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
                let currentTestPhase: 'top' | 'mid' | 'imageFree' | 'bottom' = 'top';

                try {
                    HTMLElement.prototype.getBoundingClientRect = function () {
                        const id = this.id;
                        const anchor = this.getAttribute('data-zine-anchor');
                        const inEditMode = Boolean(
                            document.querySelector('[data-testid="zine-edit-toggle-btn"]')?.textContent?.includes('Done')
                        );
                        if (id === 'magazine-scroll-container') {
                            return { top: 64, bottom: 731, left: 0, right: 375, width: 375, height: 667, x: 0, y: 64, toJSON: () => ({}) } as DOMRect;
                        }
                        if (currentTestPhase === 'mid') {
                            if (anchor === 'heading:overarching') {
                                return { top: -1500, bottom: -1440, left: 0, right: 375, width: 375, height: 60, x: 0, y: -1500, toJSON: () => ({}) } as DOMRect;
                            }
                            if (anchor === 'figure:scene-1:0') {
                                // In Edit mode figure sits at viewport y = 144 (80px below containerTop 64).
                                // After Done collapses ~950px of above-fold slots, its raw rect before scrollTop adjustment jumps up to -806.
                                const top = inEditMode ? 144 : -806;
                                return { top, bottom: top + 200, left: 0, right: 375, width: 375, height: 200, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
                            }
                        }
                        if (currentTestPhase === 'imageFree') {
                            if (anchor === 'heading:scene-1') {
                                // Reading mode -> Edit mode expands ~600px above Scene 1 heading
                                const top = inEditMode ? 720 : 120;
                                return { top, bottom: top + 40, left: 0, right: 375, width: 375, height: 40, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
                            }
                        }
                        if (currentTestPhase === 'bottom') {
                            if (anchor?.startsWith('card:')) {
                                const top = inEditMode ? 180 : -720;
                                return { top, bottom: top + 300, left: 0, right: 375, width: 375, height: 300, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
                            }
                        }
                        return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
                    };

                    // 1. Top-of-page stays at 0 (starts in Reading mode -> clicks Edit)
                    const sceneWithPhoto: any = {
                        ...baseZineScenes[0],
                        curatedSceneName: 'First Scene',
                        synthesisRationale: 'Scene 1 paragraph one.\n\nScene 1 paragraph two.',
                        zineImages: [{ url: 'https://example.com/scene1.jpg', caption: 'Scene 1' }],
                    };
                    const sceneTwo: any = {
                        sceneId: 'scene-2',
                        id: 'scene-2',
                        name: 'Scene 2',
                        title: 'Scene 2',
                        seedArtists: 'American Football',
                        synthesisRationale: 'Scene 2 paragraph one.\n\nScene 2 paragraph two.',
                        graphData: {
                            nodes: [{ id: 'scene-2::af', label: 'American Football', type: 'artist' }],
                            links: [],
                        },
                    };
                    const { unmount } = render(
                        <DetailsPanel
                            {...baseProps({
                                scenes: [sceneWithPhoto, sceneTwo],
                                overarchingZineImages: [],
                            })}
                        />
                    );
                    const scrollEl = document.getElementById('magazine-scroll-container')!;
                    scrollEl.scrollTop = 0;
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    expect(scrollEl.scrollTop).toBe(0);

                    // 2. Mid-article photo stays pinned on Done when 950px collapses above it (currently in Edit mode)
                    currentTestPhase = 'mid';
                    scrollEl.scrollTop = 1400;
                    Object.defineProperty(scrollEl, 'scrollHeight', { configurable: true, value: 4000 });
                    Object.defineProperty(scrollEl, 'clientHeight', { configurable: true, value: 667 });
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    expect(scrollEl.scrollTop).toBe(450);

                    unmount();

                    // 3. Image-free section: Reading -> Edit keeps Scene 1 heading pinned across columns-3 <-> flex-block swap
                    currentTestPhase = 'imageFree';
                    render(
                        <DetailsPanel
                            {...baseProps({
                                scenes: [
                                    {
                                        ...baseZineScenes[0],
                                        curatedSceneName: 'First Scene',
                                        synthesisRationale: 'Paragraph one.\n\nParagraph two explores the underground sound.\n\nParagraph three.',
                                        zineImages: [],
                                    },
                                ],
                                overarchingRationale: undefined,
                                overarchingZineImages: [],
                            })}
                        />
                    );
                    const imgFreeScroll = document.getElementById('magazine-scroll-container')!;
                    imgFreeScroll.scrollTop = 300;
                    Object.defineProperty(imgFreeScroll, 'scrollHeight', { configurable: true, value: 3000 });
                    Object.defineProperty(imgFreeScroll, 'clientHeight', { configurable: true, value: 667 });
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    expect(imgFreeScroll.scrollTop).toBe(900);

                    // 4. Bottom Deep Cuts card anchor shifts scrollTop cleanly on Done (currently in Edit mode)
                    currentTestPhase = 'bottom';
                    imgFreeScroll.scrollTop = 2100;
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn'));
                    expect(imgFreeScroll.scrollTop).toBe(1200);
                } finally {
                    HTMLElement.prototype.getBoundingClientRect = origGetBoundingClientRect;
                }
            });
        });

        describe('Curator Note Dual Access Dictation & Teardown Lifecycle', () => {
            it('cleanly hides mic button when SpeechRecognition is not supported in window', () => {
                const originalSpeech = (window as any).SpeechRecognition;
                const originalWebkit = (window as any).webkitSpeechRecognition;
                delete (window as any).SpeechRecognition;
                delete (window as any).webkitSpeechRecognition;

                render(<ZineIntroNote sectionKey="scene-1" isEditingZine={true} onSaveIntro={vi.fn()} />);
                fireEvent.click(screen.getByTestId('zine-intro-add-scene-1'));

                expect(screen.queryByLabelText(/dictation/i)).not.toBeInTheDocument();

                (window as any).SpeechRecognition = originalSpeech;
                (window as any).webkitSpeechRecognition = originalWebkit;
            });

            it('supports dictation, appends transcripts, clamps to 600 chars, and tears down on Cancel', () => {
                const stopSpy = vi.fn();
                const startSpy = vi.fn();
                let resultCallback: any = null;

                class MockSpeechRecognition {
                    start = startSpy;
                    stop = stopSpy;
                    lang = '';
                    set onresult(cb: any) { resultCallback = cb; }
                    set onerror(cb: any) { }
                    set onend(cb: any) { }
                }
                (window as any).SpeechRecognition = MockSpeechRecognition;

                render(<ZineIntroNote sectionKey="scene-1" isEditingZine={true} onSaveIntro={vi.fn()} />);
                fireEvent.click(screen.getByTestId('zine-intro-add-scene-1'));

                const dictationBtn = screen.getByLabelText('Start dictation');
                expect(dictationBtn).toBeInTheDocument();

                // Start dictation
                fireEvent.click(dictationBtn);
                expect(startSpy).toHaveBeenCalledTimes(1);

                // Simulate speech result 1
                act(() => {
                    resultCallback?.({ results: [[{ transcript: 'This is the first sentence.' }]] });
                });
                const textarea = screen.getByTestId('zine-intro-input-scene-1') as HTMLTextAreaElement;
                expect(textarea.value).toBe('This is the first sentence.');

                // Simulate speech result 2 (appending)
                act(() => {
                    resultCallback?.({ results: [[{ transcript: 'And the second.' }]] });
                });
                expect(textarea.value).toBe('This is the first sentence. And the second.');

                // Clear note via × (clears draft & stops dictation cleanly)
                const clearBtn = screen.getByLabelText('Clear note');
                fireEvent.click(clearBtn);
                expect(textarea.value).toBe('');

                // Restart dictation for overflow clamping test (>600 chars)
                fireEvent.click(screen.getByLabelText('Start dictation'));
                act(() => {
                    resultCallback?.({ results: [[{ transcript: 'A'.repeat(700) }]] });
                });
                expect(textarea.value.length).toBe(600);

                // Cancel stops recognition
                const cancelBtn = screen.getByTestId('zine-intro-cancel-scene-1');
                fireEvent.click(cancelBtn);
                expect(stopSpy).toHaveBeenCalled();

                delete (window as any).SpeechRecognition;
            });

            it('auto-restarts continuously across silence (no-speech / onend) without duplicating finalized text and flushes live interim words on Stop & Save (V47.20)', () => {
                vi.useFakeTimers();
                try {
                    const instances: any[] = [];
                    class ContinuousMockSpeechRecognition {
                        continuous = false;
                        interimResults = false;
                        lang = '';
                        onresult: any = null;
                        onerror: any = null;
                        onend: any = null;
                        start = vi.fn();
                        stop = vi.fn();
                        constructor() {
                            instances.push(this);
                        }
                    }
                    (window as any).SpeechRecognition = ContinuousMockSpeechRecognition;

                    const onSaveIntro = vi.fn();
                    render(<ZineIntroNote sectionKey="scene-1" isEditingZine={true} onSaveIntro={onSaveIntro} />);
                    fireEvent.click(screen.getByTestId('zine-intro-add-scene-1'));

                    fireEvent.click(screen.getByLabelText('Start dictation'));
                    expect(instances).toHaveLength(1);
                    expect(instances[0].continuous).toBe(true);
                    expect(instances[0].interimResults).toBe(true);
                    expect(screen.getByLabelText('Stop dictation')).toBeInTheDocument();

                    // Lowercase start on empty input auto-capitalizes; textarea keeps neutral border (no red border)
                    const textarea = screen.getByTestId('zine-intro-input-scene-1') as HTMLTextAreaElement;
                    expect(textarea.className).not.toContain('border-red-500');
                    act(() => {
                        instances[0].onresult?.({
                            resultIndex: 0,
                            results: [Object.assign([{ transcript: 'when I was growing up' }], { isFinal: true })],
                        });
                    });
                    expect(textarea.value).toBe('When I was growing up');

                    // Browser emits no-speech + onend during a thinking pause -> auto-restarts a fresh instance
                    act(() => {
                        instances[0].onerror?.({ error: 'no-speech' });
                        instances[0].onend?.();
                        vi.advanceTimersByTime(200);
                    });
                    expect(instances).toHaveLength(2);
                    expect(instances[1].start).toHaveBeenCalledTimes(1);
                    expect(screen.getByLabelText('Stop dictation')).toBeInTheDocument();

                    // Mid-sentence continuation stays lowercase, normalizes "zcene" -> "Zcene" (leaves "scene" untouched),
                    // renders inline, and reflects live length in N/600 counter
                    act(() => {
                        instances[1].onresult?.({
                            resultIndex: 0,
                            results: [Object.assign([{ transcript: 'my two favourite artists in this zcene and scene.' }], { isFinal: false })],
                        });
                    });
                    const expectedCombined = 'When I was growing up my two favourite artists in this Zcene and scene.';
                    expect(textarea.value).toBe(expectedCombined);
                    expect(screen.getByText(`${expectedCombined.length}/600`)).toBeInTheDocument();

                    // Clicking Stop flushes trailing interim words into committed text without duplication
                    fireEvent.click(screen.getByLabelText('Stop dictation'));
                    expect(screen.getByLabelText('Start dictation')).toBeInTheDocument();
                    expect(textarea.value).toBe(expectedCombined);

                    // Restart after terminal punctuation -> auto-capitalizes next sentence, and Save Note flushes live interim
                    fireEvent.click(screen.getByLabelText('Start dictation'));
                    expect(instances).toHaveLength(3);
                    act(() => {
                        instances[2].onresult?.({
                            resultIndex: 0,
                            results: [Object.assign([{ transcript: 'saved live' }], { isFinal: false })],
                        });
                    });
                    fireEvent.click(screen.getByTestId('zine-intro-save-scene-1'));
                    expect(onSaveIntro).toHaveBeenCalledWith(`${expectedCombined} Saved live`);
                } finally {
                    delete (window as any).SpeechRecognition;
                    vi.useRealTimers();
                }
            });

            it('hard-stops immediately on fatal permission/hardware errors (not-allowed / audio-capture) with zero restart loop (V47.20)', () => {
                vi.useFakeTimers();
                try {
                    const instances: any[] = [];
                    class FatalMockSpeechRecognition {
                        continuous = false;
                        interimResults = false;
                        lang = '';
                        onresult: any = null;
                        onerror: any = null;
                        onend: any = null;
                        start = vi.fn();
                        stop = vi.fn();
                        constructor() {
                            instances.push(this);
                        }
                    }
                    (window as any).SpeechRecognition = FatalMockSpeechRecognition;

                    render(<ZineIntroNote sectionKey="scene-1" isEditingZine={true} onSaveIntro={vi.fn()} />);
                    fireEvent.click(screen.getByTestId('zine-intro-add-scene-1'));

                    // Fatal permission error -> stops immediately, no restart timer scheduled
                    fireEvent.click(screen.getByLabelText('Start dictation'));
                    expect(instances).toHaveLength(1);
                    act(() => {
                        instances[0].onerror?.({ error: 'not-allowed' });
                        instances[0].onend?.();
                        vi.advanceTimersByTime(1000);
                    });
                    expect(instances).toHaveLength(1);
                    expect(screen.getByLabelText('Start dictation')).toBeInTheDocument();

                    // Fatal hardware error -> stops immediately, no restart loop
                    fireEvent.click(screen.getByLabelText('Start dictation'));
                    expect(instances).toHaveLength(2);
                    act(() => {
                        instances[1].onerror?.({ error: 'audio-capture' });
                        instances[1].onend?.();
                        vi.advanceTimersByTime(1000);
                    });
                    expect(instances).toHaveLength(2);
                    expect(screen.getByLabelText('Start dictation')).toBeInTheDocument();
                } finally {
                    delete (window as any).SpeechRecognition;
                    vi.useRealTimers();
                }
            });

            it('Deep Connections Consult Zcene AI keeps Mic -> Stop accessible alongside Clear (×) and Send (↑), appends transcripts, and flushes/stops cleanly on Send (V47.20)', () => {
                const instances: any[] = [];
                class ChatMockSpeechRecognition {
                    continuous = false;
                    interimResults = false;
                    lang = '';
                    onresult: any = null;
                    onerror: any = null;
                    onend: any = null;
                    start = vi.fn();
                    stop = vi.fn();
                    constructor() {
                        instances.push(this);
                    }
                }
                (window as any).SpeechRecognition = ChatMockSpeechRecognition;

                try {
                    const onSendMessage = vi.fn();
                    render(
                        <NodeDetailsCard
                            node={{ id: 'madball-us', type: 'artist', label: 'Madball' } as any}
                            details={{
                                summary: 'NYHC pioneers.',
                                details: { artist: 'Madball', genre: 'Hardcore', origin: 'New York, USA', founded: '1988' },
                                members: [],
                                discography: [],
                                links: [],
                            } as any}
                            isLoading={false}
                            isGlobalLoading={false}
                            graphData={{ nodes: [], links: [] } as any}
                            libraryArtists={[]}
                            seedArtists={['Madball']}
                            onAddArtist={() => { }}
                            isSmallScreen={false}
                            onClose={() => { }}
                            onNodeClick={() => { }}
                            onNavigate={() => { }}
                            chatHistory={[]}
                            onSendMessage={onSendMessage}
                            isChatLoading={false}
                            chatMode="live"
                            onChatModeChange={() => { }}
                            liveMessageCount={1}
                            hasActiveDeepWebSession={true}
                            isInStack={false}
                            onToggleStack={() => { }}
                            stack={[]}
                        />
                    );

                    const chatBox = screen.getByPlaceholderText('Ask Deep Web about Madball...') as HTMLTextAreaElement;
                    fireEvent.click(screen.getByLabelText('Start dictation'));
                    expect(instances).toHaveLength(1);
                    expect(screen.getByLabelText('Stop dictation')).toBeInTheDocument();
                    expect(chatBox.className).not.toContain('border-red-500');

                    // Finalized phrase 1 -> Stop dictation MUST stay visible alongside Clear (×) and Send (↑)
                    act(() => {
                        instances[0].onresult?.({
                            resultIndex: 0,
                            results: [Object.assign([{ transcript: 'what is the name of' }], { isFinal: true })],
                        });
                    });
                    expect(chatBox.value).toBe('What is the name of');
                    expect(screen.getByLabelText('Stop dictation')).toBeInTheDocument();
                    expect(screen.getByLabelText('Clear message')).toBeInTheDocument();
                    const sendBtn = screen.getByTitle('Send');
                    expect(sendBtn).not.toBeDisabled();
                    expect(sendBtn.className).toContain('bg-white');
                    expect(sendBtn.className).toContain('text-brand-black');
                    expect(sendBtn.className).not.toContain('bg-primary');

                    // Live interim phrase 2 renders inline -> clicking Send flushes & stops cleanly
                    act(() => {
                        instances[0].onresult?.({
                            resultIndex: 1,
                            results: [
                                Object.assign([{ transcript: 'What is the name of' }], { isFinal: true }),
                                Object.assign([{ transcript: 'their debut album?' }], { isFinal: false }),
                            ],
                        });
                    });
                    expect(chatBox.value).toBe('What is the name of their debut album?');

                    fireEvent.click(screen.getByTitle('Send'));
                    expect(instances[0].stop).toHaveBeenCalled();
                    expect(onSendMessage).toHaveBeenCalledWith('What is the name of their debut album?');
                    expect(chatBox.value).toBe('');
                    expect(screen.getByLabelText('Start dictation')).toBeInTheDocument();
                } finally {
                    delete (window as any).SpeechRecognition;
                }
            });

            it('ZineIntroNote renders clean Personal Note / Plus Add Note copy, 4-row expanded textarea, and clears both committed and interim text on Clear (×) (V47.20 / V49.10 / V50.3)', () => {
                const instances: any[] = [];
                class CopyMockSpeechRecognition {
                    continuous = false;
                    interimResults = false;
                    lang = '';
                    onresult: any = null;
                    onerror: any = null;
                    onend: any = null;
                    start = vi.fn();
                    stop = vi.fn();
                    constructor() {
                        instances.push(this);
                    }
                }
                (window as any).SpeechRecognition = CopyMockSpeechRecognition;

                try {
                    render(<ZineIntroNote sectionKey="scene-1" isEditingZine={true} onSaveIntro={vi.fn()} />);

                    const addBtn = screen.getByTestId('zine-intro-add-scene-1');
                    expect(addBtn).toHaveTextContent('Add Note');
                    expect(addBtn.textContent).not.toContain('+ Add Note');
                    expect(addBtn.textContent).not.toContain('edit_note');
                    expect(addBtn.querySelector('svg')).not.toBeNull();
                    expect(addBtn.textContent).not.toMatch(/Dedication|Intro/i);

                    fireEvent.click(addBtn);

                    const form = screen.getByTestId('zine-intro-form-scene-1');
                    expect(form.textContent).toContain('Personal Note');
                    expect(form.textContent).not.toMatch(/Dedication/i);

                    const textarea = screen.getByTestId('zine-intro-input-scene-1') as HTMLTextAreaElement;
                    expect(textarea.rows).toBe(1);
                    expect(textarea.className).toContain('border-b-[3px]');
                    expect(textarea.className).toContain('border-primary');
                    expect(textarea.placeholder).toBe('A memory, a gig, or a quick intro for your Zine...');

                    // Start dictation, produce both final and interim text, then click Clear (×)
                    fireEvent.click(screen.getByLabelText('Start dictation'));
                    act(() => {
                        instances[0].onresult?.({
                            resultIndex: 0,
                            results: [
                                Object.assign([{ transcript: 'Committed line.' }], { isFinal: true }),
                                Object.assign([{ transcript: 'live interim' }], { isFinal: false }),
                            ],
                        });
                    });
                    expect(textarea.value).toBe('Committed line. Live interim');

                    fireEvent.click(screen.getByLabelText('Clear note'));
                    expect(textarea.value).toBe('');
                    expect(instances[0].stop).toHaveBeenCalled();
                    expect(screen.getByLabelText('Start dictation')).toBeInTheDocument();
                } finally {
                    delete (window as any).SpeechRecognition;
                }
            });
        });

        describe('Deep Cuts One-Tap Copy-to-Clipboard', () => {
            const baseCardProps = (detailsOverride: any = {}) => ({
                node: { id: 'korn-us', type: 'artist', label: 'Korn' } as any,
                details: {
                    summary: 'Pioneers of nu metal from Bakersfield, CA.',
                    details: { artist: 'Korn', genre: 'Nu Metal', origin: 'Bakersfield, CA', founded: '1993' },
                    members: [
                        'Jonathan Davis (Lead Vocals, Bagpipes)',
                        'James "Munky" Shaffer (Guitars, Backing Vocals)',
                    ],
                    discography: [
                        { albumName: 'Life Is Peachy', releaseYear: '1996' },
                        { albumName: 'Follow The Leader', releaseYear: '1998' },
                    ],
                    links: [],
                    ...detailsOverride,
                } as any,
                isLoading: false,
                isGlobalLoading: false,
                graphData: { nodes: [], links: [] } as any,
                libraryArtists: [],
                seedArtists: ['Korn'],
                onAddArtist: () => { },
                isSmallScreen: false,
                onClose: () => { },
                onNodeClick: () => { },
                onNavigate: () => { },
                chatHistory: [],
                onSendMessage: () => { },
                isChatLoading: false,
                chatMode: 'instant' as const,
                onChatModeChange: () => { },
                liveMessageCount: 0,
                isInStack: false,
                onToggleStack: () => { },
                stack: [],
            });

            it('copies clean member name stripping (...) annotations on tap and flashes yellow checkmark', async () => {
                render(<NodeDetailsCard {...baseCardProps()} />);

                const memberBtn = screen.getByLabelText('Copy member name Jonathan Davis');
                expect(memberBtn).toBeInTheDocument();
                expect(memberBtn).toHaveTextContent('Jonathan Davis (Lead Vocals, Bagpipes)');

                // Click member 0
                await act(async () => {
                    fireEvent.click(memberBtn);
                });

                expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Jonathan Davis');
                // Yellow checkmark icon should appear
                expect(memberBtn.querySelector('.material-symbols-outlined')?.textContent).toBe('check');
                expect(memberBtn.querySelector('.material-symbols-outlined')?.className).toContain('text-primary');

                // Member 1 sits tight with zero resting copy icon element
                const member1Btn = screen.getByLabelText('Copy member name James "Munky" Shaffer');
                expect(member1Btn.querySelector('.material-symbols-outlined')).toBeNull();
            });

            it('copies "<Artist Name> <Album Name>" when an Essential Listening album is tapped', async () => {
                render(<NodeDetailsCard {...baseCardProps()} />);

                const albumBtn = screen.getByLabelText('Copy album Life Is Peachy');
                expect(albumBtn).toBeInTheDocument();

                await act(async () => {
                    fireEvent.click(albumBtn);
                });

                expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Korn Life Is Peachy');
                expect(albumBtn.querySelector('.material-symbols-outlined')?.textContent).toBe('check');
                expect(albumBtn.querySelector('.material-symbols-outlined')?.className).toContain('text-primary');
            });

            it('resets timeout when switching between copied items rapidly without memory leaks', async () => {
                vi.useFakeTimers();
                render(<NodeDetailsCard {...baseCardProps()} />);

                const memberBtn = screen.getByLabelText('Copy member name Jonathan Davis');
                const albumBtn = screen.getByLabelText('Copy album Life Is Peachy');

                // Click member
                await act(async () => {
                    fireEvent.click(memberBtn);
                });
                expect(memberBtn.querySelector('.material-symbols-outlined')?.textContent).toBe('check');

                // Fast forward 1s, then click album
                act(() => {
                    vi.advanceTimersByTime(1000);
                });

                await act(async () => {
                    fireEvent.click(albumBtn);
                });
                // Member checkmark should have reset, album checkmark active
                expect(memberBtn.querySelector('.material-symbols-outlined')).toBeNull();
                expect(albumBtn.querySelector('.material-symbols-outlined')?.textContent).toBe('check');

                // Advance by full 2s
                act(() => {
                    vi.advanceTimersByTime(2000);
                });
                expect(albumBtn.querySelector('.material-symbols-outlined')?.textContent).toBe('content_copy');

                vi.useRealTimers();
            });

            it('applies inset focus-visible styling on member and album copy buttons with no raw focus:ring', () => {
                render(<NodeDetailsCard {...baseCardProps()} />);
                const memberBtn = screen.getByLabelText('Copy member name Jonathan Davis');
                const albumBtn = screen.getByLabelText('Copy album Life Is Peachy');

                expect(memberBtn.className).toContain('focus-visible:ring-inset');
                expect(memberBtn.className).toContain('focus-visible:ring-primary/50');
                expect(memberBtn.className).not.toMatch(/(^|\s)focus:ring-1(\s|$)/);

                expect(albumBtn.className).toContain('focus-visible:ring-inset');
                expect(albumBtn.className).toContain('focus-visible:ring-primary/50');
                expect(albumBtn.className).not.toMatch(/(^|\s)focus:ring-1(\s|$)/);
            });

            it('renders sibling Play/Pause button on Artist Essential Listening rows with zero conflict against one-tap copy, and omits it on Labels', async () => {
                clearPreviewMemoryCacheForTests();
                stopGlobalAudio();
                const writeTextMock = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
                writeTextMock.mockClear();

                const fetchMock = vi.fn().mockResolvedValue({
                    ok: true,
                    status: 200,
                    json: async () => ({
                        results: [{
                            wrapperType: 'track',
                            kind: 'song',
                            artistId: 12345,
                            collectionId: 55501,
                            trackName: 'Chi',
                            collectionName: 'Life Is Peachy',
                            previewUrl: 'https://audio-ssl.itunes.apple.com/chi.m4a',
                        }],
                    }),
                });
                const originalFetch = global.fetch;
                global.fetch = fetchMock as any;

                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });

                try {
                    const { rerender } = render(
                        <NodeDetailsCard
                            {...baseCardProps({
                                itunesArtistId: 12345,
                                discography: [
                                    { albumName: 'Life Is Peachy', releaseYear: '1996', itunesCollectionId: 55501 },
                                ],
                            })}
                        />
                    );

                    const playBtn = screen.getByRole('button', { name: /Play 30s preview for Life Is Peachy/i });
                    const copyBtn = screen.getByLabelText('Copy album Life Is Peachy');
                    // Sibling buttons — never nested
                    expect(copyBtn.contains(playBtn)).toBe(false);
                    expect(playBtn.contains(copyBtn)).toBe(false);

                    // Clicking Play must NOT copy to clipboard, and renders circular countdown ring
                    await act(async () => {
                        fireEvent.click(playBtn);
                        await new Promise((r) => setTimeout(r, 20));
                    });
                    expect(writeTextMock).not.toHaveBeenCalled();
                    expect(audioController.getCurrentTrackId()).toBe('korn-us::album::0');
                    expect(screen.getByTestId('album-preview-ring-0')).toBeInTheDocument();
                    expect(screen.getByTestId('album-preview-countdown-0')).toHaveTextContent('30');

                    // Clicking Copy while actively playing copies "<Artist> <Album>" without disturbing playback or countdown
                    await act(async () => {
                        fireEvent.click(copyBtn);
                    });
                    expect(writeTextMock).toHaveBeenCalledWith('Korn Life Is Peachy');
                    expect(copyBtn.querySelector('.material-symbols-outlined')?.textContent).toBe('check');
                    expect(audioController.getCurrentTrackId()).toBe('korn-us::album::0');
                    expect(screen.getByTestId('album-preview-countdown-0')).toHaveTextContent('30');

                    // Label cards must omit AlbumAudioPreviewButton on Key Catalog Releases
                    rerender(
                        <NodeDetailsCard
                            {...baseCardProps({
                                discography: [{ albumName: 'Step 2 Rhythm', releaseYear: '2013' }],
                            })}
                            node={{ id: 'triple-b-records', type: 'label', label: 'Triple B Records' } as any}
                        />
                    );
                    expect(screen.queryByTestId('album-preview-btn-0')).toBeNull();
                } finally {
                    stopGlobalAudio();
                    clearPreviewMemoryCacheForTests();
                    playSpy.mockRestore();
                    global.fetch = originalFetch;
                }
            });

            it('omits Essential Listening play button on Tier 4 text-only artists (imageUrl not-found, no itunes IDs) while keeping one-tap copy functional', async () => {
                const writeTextMock = navigator.clipboard.writeText as ReturnType<typeof vi.fn>;
                writeTextMock.mockClear();

                render(
                    <NodeDetailsCard
                        {...baseCardProps({
                            imageUrl: 'not-found',
                            itunesArtistId: null,
                            discography: [
                                { albumName: 'Six Days / Take Me Away', releaseYear: '1994' },
                            ],
                        })}
                        node={{
                            id: 'billy-bunter-gb',
                            type: 'artist',
                            label: 'Billy Bunter',
                        } as any}
                    />
                );

                expect(screen.queryByTestId('album-preview-btn-0')).toBeNull();
                const copyBtn = screen.getByLabelText('Copy album Six Days / Take Me Away');
                await act(async () => {
                    fireEvent.click(copyBtn);
                });
                expect(writeTextMock).toHaveBeenCalledWith('Korn Six Days / Take Me Away');
            });

            it('aligns artwork-overlaid hero AudioPreviewPlayer with Priority 1 isEssential album over unflagged debut (V45.19)', async () => {
                clearPreviewMemoryCacheForTests();
                stopGlobalAudio();

                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function(this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });
                const pauseSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(function(this: any) {
                    Object.defineProperty(this, 'paused', { value: true, configurable: true });
                    this.dispatchEvent(new Event('pause'));
                });
                const fetchMock = vi.fn().mockResolvedValue({
                    ok: true,
                    status: 200,
                    json: async () => ({
                        results: [{
                            wrapperType: 'track',
                            kind: 'song',
                            artistId: 150160,
                            collectionId: 1485311309,
                            trackName: "We're Only Gonna Die",
                            collectionName: 'How Could Hell Be Any Worse?',
                            previewUrl: 'https://audio-ssl.itunes.apple.com/were-only-gonna-die.m4a',
                        }],
                    }),
                });
                const originalFetch = global.fetch;
                global.fetch = fetchMock as any;

                try {
                    render(
                        <NodeDetailsCard
                            {...baseCardProps({
                                imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/e6/ab/77/e6ab7777-b0bb-de27-c389-7d38a914743d/0045778670062.png/600x600bb.jpg',
                                itunesArtistId: 150160,
                                details: { artist: 'Bad Religion', genre: 'Punk Rock', style: 'Melodic', origin: 'Los Angeles, USA', founded: '1980' },
                                discography: [
                                    { albumName: 'How Could Hell Be Any Worse?', releaseYear: '1982', itunesCollectionId: 1485311309, isEssential: true },
                                    { albumName: 'Stranger Than Fiction', releaseYear: '1994', itunesCollectionId: 1485011728 },
                                ],
                            })}
                            node={{ id: 'bad-religion-us', type: 'artist', label: 'Bad Religion' } as any}
                        />
                    );

                    expect(fetchMock).not.toHaveBeenCalled();

                    await act(async () => {
                        fireEvent.click(screen.getByTestId('audio-preview-button'));
                    });

                    await waitFor(() => {
                        expect(fetchMock).toHaveBeenCalledTimes(1);
                    });
                    await waitFor(() => {
                        expect(screen.getByTestId('audio-preview-button')).toHaveAttribute('aria-label', 'Pause Preview');
                    });
                    act(() => {
                        audioController.pause();
                    });

                    expect(fetchMock.mock.calls[0][0]).toBe('https://itunes.apple.com/lookup?id=1485311309&entity=song&limit=5');
                    expect(await screen.findByRole('button', { name: /Play 30s Audio Preview: We're Only Gonna Die/i })).toBeInTheDocument();
                } finally {
                    stopGlobalAudio();
                    clearPreviewMemoryCacheForTests();
                    global.fetch = originalFetch;
                    playSpy.mockRestore();
                    pauseSpy.mockRestore();
                }
            });

            it('prioritizes explicit heroItunesCollectionId over discography[0] for non-classical hero audio preview', async () => {
                clearPreviewMemoryCacheForTests();
                stopGlobalAudio();

                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function(this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });
                const pauseSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(function(this: any) {
                    Object.defineProperty(this, 'paused', { value: true, configurable: true });
                    this.dispatchEvent(new Event('pause'));
                });
                const fetchMock = vi.fn().mockResolvedValue({
                    ok: true,
                    status: 200,
                    json: async () => ({
                        results: [{
                            wrapperType: 'track',
                            kind: 'song',
                            artistId: 28881,
                            collectionId: 1440812345,
                            trackName: 'Ocean Avenue',
                            collectionName: 'Ocean Avenue',
                            previewUrl: 'https://audio-ssl.itunes.apple.com/ocean-avenue.m4a',
                        }],
                    }),
                });
                const originalFetch = global.fetch;
                global.fetch = fetchMock as any;

                try {
                    render(
                        <NodeDetailsCard
                            {...baseCardProps({
                                imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/ocean-avenue/600x600bb.jpg',
                                itunesArtistId: 28881,
                                heroItunesCollectionId: 1440812345,
                                details: { artist: 'Yellowcard', genre: 'Pop Punk', style: 'Melodic', origin: 'Jacksonville, USA', founded: '1997' },
                                discography: [
                                    { albumName: 'Where We Stand', releaseYear: '1999', itunesCollectionId: 1440899999 },
                                    { albumName: 'Ocean Avenue', releaseYear: '2003', itunesCollectionId: 1440812345 },
                                ],
                            })}
                            node={{ id: 'yellowcard-us', type: 'artist', label: 'Yellowcard' } as any}
                        />
                    );

                    expect(fetchMock).not.toHaveBeenCalled();

                    await act(async () => {
                        fireEvent.click(screen.getByTestId('audio-preview-button'));
                    });

                    await waitFor(() => {
                        expect(fetchMock).toHaveBeenCalledTimes(1);
                    });
                    await waitFor(() => {
                        expect(screen.getByTestId('audio-preview-button')).toHaveAttribute('aria-label', 'Pause Preview');
                    });
                    act(() => {
                        audioController.pause();
                    });

                    expect(fetchMock.mock.calls[0][0]).toBe('https://itunes.apple.com/lookup?id=1440812345&entity=song&limit=5');
                    expect(await screen.findByRole('button', { name: /Play 30s Audio Preview: Ocean Avenue/i })).toBeInTheDocument();
                } finally {
                    stopGlobalAudio();
                    clearPreviewMemoryCacheForTests();
                    global.fetch = originalFetch;
                    playSpy.mockRestore();
                    pauseSpy.mockRestore();
                }
            });

            it('selects isEssential album (Ocean Avenue) over earlier debut (Where We Stand) when heroItunesCollectionId is absent', async () => {
                clearPreviewMemoryCacheForTests();
                stopGlobalAudio();

                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function(this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });
                const pauseSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(function(this: any) {
                    Object.defineProperty(this, 'paused', { value: true, configurable: true });
                    this.dispatchEvent(new Event('pause'));
                });
                const fetchMock = vi.fn().mockResolvedValue({
                    ok: true,
                    status: 200,
                    json: async () => ({
                        results: [{
                            wrapperType: 'track',
                            kind: 'song',
                            artistId: 28881,
                            collectionId: 1440812345,
                            trackName: 'Way Away',
                            collectionName: 'Ocean Avenue',
                            previewUrl: 'https://audio-ssl.itunes.apple.com/way-away.m4a',
                        }],
                    }),
                });
                const originalFetch = global.fetch;
                global.fetch = fetchMock as any;

                try {
                    render(
                        <NodeDetailsCard
                            {...baseCardProps({
                                imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/ocean-avenue/600x600bb.jpg',
                                itunesArtistId: 28881,
                                details: { artist: 'Yellowcard', genre: 'Pop Punk', style: 'Melodic', origin: 'Jacksonville, USA', founded: '1997' },
                                discography: [
                                    { albumName: 'Where We Stand', releaseYear: '1999', itunesCollectionId: 1440899999 },
                                    { albumName: 'One for the Kids', releaseYear: '2001', itunesCollectionId: 1440811111 },
                                    { albumName: 'Ocean Avenue', releaseYear: '2003', itunesCollectionId: 1440812345, isEssential: true },
                                    { albumName: 'Lights and Sounds', releaseYear: '2006', itunesCollectionId: 1440822222 },
                                ],
                            })}
                            node={{ id: 'yellowcard-us', type: 'artist', label: 'Yellowcard' } as any}
                        />
                    );

                    expect(fetchMock).not.toHaveBeenCalled();

                    await act(async () => {
                        fireEvent.click(screen.getByTestId('audio-preview-button'));
                    });

                    await waitFor(() => {
                        expect(fetchMock).toHaveBeenCalledTimes(1);
                    });
                    await waitFor(() => {
                        expect(screen.getByTestId('audio-preview-button')).toHaveAttribute('aria-label', 'Pause Preview');
                    });
                    act(() => {
                        audioController.pause();
                    });

                    expect(fetchMock.mock.calls[0][0]).toBe('https://itunes.apple.com/lookup?id=1440812345&entity=song&limit=5');
                    expect(await screen.findByRole('button', { name: /Play 30s Audio Preview: Way Away/i })).toBeInTheDocument();
                } finally {
                    stopGlobalAudio();
                    clearPreviewMemoryCacheForTests();
                    global.fetch = originalFetch;
                    playSpy.mockRestore();
                    pauseSpy.mockRestore();
                }
            });

            it('resolveHeroPreviewTarget picks latest verified studio album when unflagged and deprioritizes secondary releases', () => {
                const unflaggedTarget = resolveHeroPreviewTarget({
                    summary: 'Melodic pop punk band.',
                    imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/studio-2016/600x600bb.jpg',
                    details: { artist: 'Yellowcard', genre: 'Pop Punk' },
                    links: [],
                    discography: [
                        { albumName: 'Where We Stand', releaseYear: '1999', itunesCollectionId: 1001 },
                        { albumName: 'Yellowcard', releaseYear: '2016', itunesCollectionId: 1002 },
                        { albumName: 'Greatest Hits (Live)', releaseYear: '2022', itunesCollectionId: 1003 },
                        { albumName: 'Yellowcard Christmas', releaseYear: '2023', itunesCollectionId: 1004 },
                    ],
                });

                expect(unflaggedTarget).toEqual({
                    collectionId: 1002,
                    albumName: 'Yellowcard',
                });
            });

            it('ignores stale unpinned previewUrl on cached projects and self-heals to displayed hero album while stamping previewCollectionId', async () => {
                clearPreviewMemoryCacheForTests();
                stopGlobalAudio();

                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function(this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });
                const pauseSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(function(this: any) {
                    Object.defineProperty(this, 'paused', { value: true, configurable: true });
                    this.dispatchEvent(new Event('pause'));
                });
                const fetchMock = vi.fn().mockResolvedValue({
                    ok: true,
                    status: 200,
                    json: async () => ({
                        results: [{
                            wrapperType: 'track',
                            kind: 'song',
                            artistId: 28881,
                            collectionId: 1440812345,
                            trackName: 'Ocean Avenue',
                            collectionName: 'Ocean Avenue',
                            previewUrl: 'https://audio-ssl.itunes.apple.com/ocean-avenue.m4a',
                        }],
                    }),
                });
                const originalFetch = global.fetch;
                global.fetch = fetchMock as any;

                const yellowcardDetails = baseCardProps({
                    imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/ocean-avenue/600x600bb.jpg',
                    itunesArtistId: 28881,
                    previewUrl: 'https://audio-ssl.itunes.apple.com/lesson-learned.m4a',
                    previewTrackName: 'Lesson Learned',
                    details: { artist: 'Yellowcard', genre: 'Pop Punk', style: 'Melodic', origin: 'Jacksonville, USA', founded: '1997' },
                    discography: [
                        { albumName: 'Where We Stand', releaseYear: '1999', itunesCollectionId: 1440899999 },
                        { albumName: 'Ocean Avenue', releaseYear: '2003', itunesCollectionId: 1440812345, isEssential: true },
                    ],
                });

                try {
                    render(
                        <NodeDetailsCard
                            {...yellowcardDetails}
                            node={{ id: 'yellowcard-us', type: 'artist', label: 'Yellowcard' } as any}
                        />
                    );

                    expect(fetchMock).not.toHaveBeenCalled();

                    await act(async () => {
                        fireEvent.click(screen.getByTestId('audio-preview-button'));
                    });

                    await waitFor(() => {
                        expect(fetchMock).toHaveBeenCalledTimes(1);
                    });
                    await waitFor(() => {
                        expect(screen.getByTestId('audio-preview-button')).toHaveAttribute('aria-label', 'Pause Preview');
                    });
                    act(() => {
                        audioController.pause();
                    });

                    expect(fetchMock.mock.calls[0][0]).toBe('https://itunes.apple.com/lookup?id=1440812345&entity=song&limit=5');
                    expect(await screen.findByRole('button', { name: /Play 30s Audio Preview: Ocean Avenue/i })).toBeInTheDocument();
                    expect(yellowcardDetails.details.previewUrl).toBe('https://audio-ssl.itunes.apple.com/ocean-avenue.m4a');
                    expect(yellowcardDetails.details.previewTrackName).toBe('Ocean Avenue');
                    expect(yellowcardDetails.details.previewCollectionId).toBe(1440812345);
                } finally {
                    stopGlobalAudio();
                    clearPreviewMemoryCacheForTests();
                    global.fetch = originalFetch;
                    playSpy.mockRestore();
                    pauseSpy.mockRestore();
                }
            });
        });

        describe('V45.20 Continuous Audio Playback Across Deep Cuts Flips & Lifecycle Stops', () => {
            const nodeA = { id: 'bad-religion-us', type: 'artist', label: 'Bad Religion' } as any;
            const nodeB = { id: 'nofx-us', type: 'artist', label: 'NOFX' } as any;
            const labelNode = { id: 'epitaph-records', type: 'label', label: 'Epitaph Records' } as any;
            const detailsCache = new Map<string, any>([
                ['bad-religion-us', {
                    summary: 'Melodic hardcore punk pioneers from Los Angeles.',
                    details: { artist: 'Bad Religion', genre: 'Punk Rock', style: 'Melodic', origin: 'Los Angeles, USA', founded: '1980' },
                    discography: [{ albumName: 'No Control', releaseYear: '1989', itunesCollectionId: 1485042718 }],
                    links: [],
                }],
                ['nofx-us', {
                    summary: 'Skate punk veterans from Los Angeles.',
                    details: { artist: 'NOFX', genre: 'Punk Rock', style: 'Melodic', origin: 'Los Angeles, USA', founded: '1983' },
                    discography: [{ albumName: 'Punk in Drublic', releaseYear: '1994', itunesCollectionId: 1485049999 }],
                    links: [],
                }],
                ['epitaph-records', {
                    summary: 'Independent punk rock record label founded by Brett Gurewitz.',
                    details: { artist: 'Epitaph Records', genre: 'Punk Rock', origin: 'Los Angeles, USA', founded: '1980' },
                    discography: [],
                    links: [],
                }],
            ]);

            const panelProps = (overrides: Record<string, any> = {}) => ({
                activeNodes: [nodeA, nodeB, labelNode],
                selectedNode: nodeA,
                detailsCache,
                loadingNodeIds: new Set<string>(),
                isGlobalLoading: false,
                graphData: { nodes: [nodeA, nodeB, labelNode], links: [] } as any,
                libraryArtists: [],
                seedArtists: ['Bad Religion'],
                onAddArtist: () => { },
                isSmallScreen: false,
                onClose: () => { },
                onNodeClick: () => { },
                onNavigate: () => { },
                chatHistories: new Map(),
                onUpdateChatHistories: () => { },
                pinnedNodes: new Set<string>(),
                onTogglePinNode: () => { },
                isCollapsed: false,
                onToggleCollapse: () => { },
                isMagazineViewOpen: false,
                onMagazineViewToggle: () => { },
                onAddToStack: () => { },
                stack: [],
                ...overrides,
            });

            it('keeps active Hero and Essential Listening previews playing across Deep Cuts card flips and replaces cleanly on new selection', () => {
                stopGlobalAudio();
                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });

                try {
                    const { rerender } = render(<DetailsPanel {...panelProps({ selectedNode: nodeA, isMagazineViewOpen: false })} />);

                    // 1. Hero preview on nodeA stays playing when flipping to nodeB and to a Label card
                    act(() => {
                        audioController.play('bad-religion-us', 'https://audio-ssl.itunes.apple.com/were-only-gonna-die.m4a');
                    });
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us');

                    rerender(<DetailsPanel {...panelProps({ selectedNode: nodeB, isMagazineViewOpen: false })} />);
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us');
                    expect(audioController.isTrackPlaying('bad-religion-us')).toBe(true);

                    rerender(<DetailsPanel {...panelProps({ selectedNode: labelNode, isMagazineViewOpen: false })} />);
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us');
                    expect(audioController.isTrackPlaying('bad-religion-us')).toBe(true);

                    // 2. Essential Listening album preview on nodeA stays playing when flipping to nodeB
                    rerender(<DetailsPanel {...panelProps({ selectedNode: nodeA, isMagazineViewOpen: false })} />);
                    act(() => {
                        audioController.play('bad-religion-us::album::0', 'https://audio-ssl.itunes.apple.com/no-control.m4a');
                    });
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us::album::0');

                    rerender(<DetailsPanel {...panelProps({ selectedNode: nodeB, isMagazineViewOpen: false })} />);
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us::album::0');
                    expect(audioController.isTrackPlaying('bad-religion-us::album::0')).toBe(true);

                    // 3. Starting another track on nodeB replaces nodeA's track (single active audio)
                    act(() => {
                        audioController.play('nofx-us::album::0', 'https://audio-ssl.itunes.apple.com/punk-in-drublic.m4a');
                    });
                    expect(audioController.getCurrentTrackId()).toBe('nofx-us::album::0');
                    expect(audioController.isTrackPlaying('bad-religion-us::album::0')).toBe(false);
                    expect(audioController.isTrackPlaying('nofx-us::album::0')).toBe(true);
                } finally {
                    stopGlobalAudio();
                    playSpy.mockRestore();
                }
            });

            it('persists active audio across Deep Cuts collapse, Zine View close, ModalBackdrop open, and DetailsPanel unmount, and stops cleanly on Save as PDF / beforeprint', () => {
                stopGlobalAudio();
                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });

                try {
                    const { rerender, unmount } = render(<DetailsPanel {...panelProps({ selectedNode: nodeA, isMagazineViewOpen: false })} />);

                    // 1. Collapsing Deep Cuts keeps active audio playing
                    act(() => {
                        audioController.play('bad-religion-us::album::0', 'https://audio-ssl.itunes.apple.com/no-control.m4a');
                    });
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us::album::0');
                    rerender(<DetailsPanel {...panelProps({ selectedNode: nodeA, isCollapsed: true, isMagazineViewOpen: false })} />);
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us::album::0');
                    expect(audioController.isTrackPlaying('bad-religion-us::album::0')).toBe(true);

                    // 2. Opening a modal (ModalBackdrop) keeps active audio playing
                    const modalRender = render(<ModalBackdrop onClick={() => {}}><div>Modal Body</div></ModalBackdrop>);
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us::album::0');
                    expect(audioController.isTrackPlaying('bad-religion-us::album::0')).toBe(true);
                    modalRender.unmount();

                    // 3. Closing Zine View keeps active audio playing
                    rerender(<DetailsPanel {...panelProps({ selectedNode: nodeB, isCollapsed: false, isMagazineViewOpen: true })} />);
                    act(() => {
                        audioController.play('nofx-us::album::0', 'https://audio-ssl.itunes.apple.com/punk-in-drublic.m4a');
                    });
                    expect(audioController.getCurrentTrackId()).toBe('nofx-us::album::0');
                    rerender(<DetailsPanel {...panelProps({ selectedNode: nodeB, isCollapsed: false, isMagazineViewOpen: false })} />);
                    expect(audioController.getCurrentTrackId()).toBe('nofx-us::album::0');
                    expect(audioController.isTrackPlaying('nofx-us::album::0')).toBe(true);

                    // 4. Unmounting DetailsPanel (e.g. navigating away) keeps active audio playing
                    act(() => {
                        audioController.play('bad-religion-us', 'https://audio-ssl.itunes.apple.com/were-only-gonna-die.m4a');
                    });
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us');
                    unmount();
                    expect(audioController.getCurrentTrackId()).toBe('bad-religion-us');
                    expect(audioController.isTrackPlaying('bad-religion-us')).toBe(true);

                    // 5. Save as PDF / native beforeprint stops active audio cleanly
                    act(() => {
                        window.dispatchEvent(new Event('beforeprint'));
                    });
                    expect(audioController.getCurrentTrackId()).toBeNull();
                } finally {
                    stopGlobalAudio();
                    playSpy.mockRestore();
                }
            });

            it('pauses active 30s preview on outbound YouTube and Bandcamp clicks while keeping Official Website playing and stopping on beforeprint', async () => {
                stopGlobalAudio();
                const origAudio = global.Audio;
                (global as any).Audio = function MockTrackedAudio(src?: string) {
                    const el = new origAudio(src);
                    Object.defineProperty(el, 'duration', { value: 30, configurable: true, writable: true });
                    return el;
                };
                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });
                const pauseMediaSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: any) {
                    Object.defineProperty(this, 'paused', { value: true, configurable: true });
                    this.dispatchEvent(new Event('pause'));
                });
                const controllerPauseSpy = vi.spyOn(audioController, 'pause');
                const controllerStopSpy = vi.spyOn(audioController, 'stop');

                try {
                    const mockNode = { id: 'static-dress-gb', type: 'artist', label: 'Static Dress' };
                    const mockDetails = {
                        summary: 'A cool band.',
                        details: { artist: 'Static Dress' },
                        links: [],
                    };

                    render(
                        <NodeDetailsCard
                            node={mockNode as any}
                            details={mockDetails as any}
                            isLoading={false}
                            isGlobalLoading={false}
                            graphData={{ nodes: [], links: [] } as any}
                            libraryArtists={[]}
                            seedArtists={[]}
                            onAddArtist={() => { }}
                            isSmallScreen={false}
                            onClose={() => { }}
                            onNodeClick={() => { }}
                            onNavigate={() => { }}
                            chatHistory={[]}
                            onSendMessage={() => { }}
                            isChatLoading={false}
                            chatMode="instant"
                            onChatModeChange={() => { }}
                            liveMessageCount={0}
                            isInStack={false}
                            onToggleStack={() => { }}
                            stack={[]}
                        />
                    );

                    const youtubeLink = (await screen.findByText('YouTube')).closest('a')!;
                    const bandcampLink = (await screen.findByText('Bandcamp')).closest('a')!;
                    const officialLink = (await screen.findByText('Official Website')).closest('a')!;

                    act(() => {
                        audioController.play(
                            'static-dress-gb',
                            'https://audio-ssl.itunes.apple.com/preview.m4a',
                            undefined,
                            'Clean'
                        );
                        audioController.seek(12);
                    });

                    expect(audioController.getUnifiedState().mode).toBe('preview');
                    expect(audioController.getUnifiedState().isVisible).toBe(true);
                    expect(audioController.getUnifiedState().isPlaying).toBe(true);
                    expect(audioController.getUnifiedState().currentTime).toBe(12);

                    // YouTube pauses playback and keeps pill visible at timestamp
                    controllerPauseSpy.mockClear();
                    controllerStopSpy.mockClear();
                    act(() => {
                        fireEvent.click(youtubeLink);
                    });
                    expect(controllerPauseSpy).toHaveBeenCalledTimes(1);
                    expect(controllerStopSpy).not.toHaveBeenCalled();
                    expect(audioController.getUnifiedState().mode).toBe('preview');
                    expect(audioController.getUnifiedState().isVisible).toBe(true);
                    expect(audioController.getUnifiedState().isPlaying).toBe(false);
                    expect(audioController.getUnifiedState().currentTime).toBe(12);

                    await act(async () => {
                        audioController.togglePlayPause();
                        await Promise.resolve();
                    });
                    expect(audioController.getUnifiedState().isPlaying).toBe(true);
                    expect(audioController.getUnifiedState().currentTime).toBe(12);

                    // Bandcamp pauses playback and keeps pill visible at timestamp
                    controllerPauseSpy.mockClear();
                    controllerStopSpy.mockClear();
                    act(() => {
                        fireEvent.click(bandcampLink);
                    });
                    expect(controllerPauseSpy).toHaveBeenCalledTimes(1);
                    expect(controllerStopSpy).not.toHaveBeenCalled();
                    expect(audioController.getUnifiedState().mode).toBe('preview');
                    expect(audioController.getUnifiedState().isVisible).toBe(true);
                    expect(audioController.getUnifiedState().isPlaying).toBe(false);
                    expect(audioController.getUnifiedState().currentTime).toBe(12);

                    await act(async () => {
                        audioController.togglePlayPause();
                        await Promise.resolve();
                    });
                    expect(audioController.getUnifiedState().isPlaying).toBe(true);
                    expect(audioController.getUnifiedState().currentTime).toBe(12);

                    // Official Website leaves playback untouched
                    controllerPauseSpy.mockClear();
                    controllerStopSpy.mockClear();
                    act(() => {
                        fireEvent.click(officialLink);
                    });
                    expect(controllerPauseSpy).not.toHaveBeenCalled();
                    expect(controllerStopSpy).not.toHaveBeenCalled();
                    expect(audioController.getUnifiedState().isPlaying).toBe(true);
                    expect(audioController.getUnifiedState().isVisible).toBe(true);
                    expect(audioController.getUnifiedState().currentTime).toBe(12);

                    // Native beforeprint still stops and dismisses playback
                    act(() => {
                        window.dispatchEvent(new Event('beforeprint'));
                    });
                    expect(audioController.getUnifiedState().mode).toBe('idle');
                    expect(audioController.getUnifiedState().isVisible).toBe(false);
                    expect(audioController.getCurrentTrackId()).toBeNull();
                } finally {
                    stopGlobalAudio();
                    (global as any).Audio = origAudio;
                    controllerPauseSpy.mockRestore();
                    controllerStopSpy.mockRestore();
                    playSpy.mockRestore();
                    pauseMediaSpy.mockRestore();
                }
            });
        });

        describe('Mobile Zine Top Toolbar Geometry & Stability', () => {
            const threeParagraphMarkdown = "Paragraph 1\n\nParagraph 2\n\nParagraph 3";
            const baseZineScenes = [
                {
                    sceneId: 'scene-1',
                    id: 'scene-1',
                    name: 'Scene 1',
                    title: 'Scene 1',
                    seedArtists: 'Dashboard Confessional',
                    rationale: threeParagraphMarkdown,
                    graphData: {
                        nodes: [{ id: 'scene-1::dc', label: 'Dashboard Confessional', type: 'artist' }],
                        links: [],
                    },
                },
            ];
            const baseZineGraph = {
                nodes: [{ id: 'scene-1::dc', label: 'Dashboard Confessional', type: 'artist' }],
                links: [],
                synthesisRationale: threeParagraphMarkdown,
            } as any;

            const baseProps = (overrides: Record<string, any> = {}) => ({
                selectedNode: baseZineGraph.nodes[0],
                activeNodes: baseZineGraph.nodes,
                detailsCache: new Map(),
                loadingNodeIds: new Set<string>(),
                onTogglePinNode: () => { },
                pinnedNodes: new Set<string>(),
                onRefreshNode: () => { },
                error: null,
                systemError: null,
                graphData: baseZineGraph,
                libraryArtists: [],
                seedArtists: ['Dashboard Confessional'],
                onAddArtist: () => { },
                isCollapsed: false,
                onToggleCollapse: () => { },
                isSmallScreen: true,
                onNodeClick: () => { },
                onNavigate: () => { },
                isGlobalLoading: false,
                onCancelGlobalLoading: () => { },
                unreadCount: 0,
                isActive: true,
                isMagazineViewOpen: true,
                onMagazineViewToggle: () => { },
                chatHistories: new Map(),
                onUpdateChatHistories: () => { },
                onAddToStack: () => { },
                scenes: baseZineScenes,
                overarchingRationale: threeParagraphMarkdown,
                user: { uid: 'owner-1' },
                isGuest: false,
                onUpdateZineImages: vi.fn(),
                onUpdateZineTitle: vi.fn(),
                onUpdateZineIntro: vi.fn(),
                ...overrides,
            });

            it('maintains a stable w-[88px] width, h-9 toolbar parity, optical icon padding, and zero badge on mobile Edit/Done toggle', () => {
                render(<DetailsPanel {...baseProps()} />);

                const mobileEditBtn = screen.getByTestId('zine-edit-toggle-btn-mobile');
                expect(mobileEditBtn).toBeInTheDocument();
                expect(mobileEditBtn).toHaveClass('w-[88px]', 'h-9', 'pl-3', 'pr-4', 'gap-1.5');
                expect(mobileEditBtn.querySelector('.material-symbols-outlined')).toHaveClass('-ml-0.5');
                expect(screen.queryByTestId('zine-edit-suggestion-badge')).not.toBeInTheDocument();
                expect(mobileEditBtn).toHaveTextContent('Edit');

                // Toggle to Done state
                fireEvent.click(mobileEditBtn);
                expect(mobileEditBtn).toHaveClass('w-[88px]', 'h-9', 'pl-3', 'pr-4', 'gap-1.5');
                expect(mobileEditBtn.querySelector('.material-symbols-outlined')).toHaveClass('-ml-0.5');
                expect(screen.queryByTestId('zine-edit-suggestion-badge')).not.toBeInTheDocument();
                expect(mobileEditBtn).toHaveTextContent('Done');
            });

            describe('v45.15 — Zine View Scene Circle Scroll & Sticky Header Integrity', () => {
                it('renders heading as relative and NOT sticky top-0 when isHeaderStuck is false in full-screen mode', () => {
                    const node = { id: 'lung-leg-gb', label: 'Lung Leg', type: 'artist' as const };
                    render(
                        <NodeDetailsCard
                            node={node}
                            details={{ summary: 'Summary', details: { artist: 'Lung Leg' } } as any}
                            isLoading={false}
                            isGlobalLoading={false}
                            graphData={{ nodes: [node], links: [] } as any}
                            libraryArtists={[]}
                            seedArtists={['Lung Leg']}
                            onAddArtist={() => { }}
                            isSmallScreen={false}
                            onClose={() => { }}
                            onNodeClick={() => { }}
                            onNavigate={() => { }}
                            chatHistory={[]}
                            onSendMessage={() => { }}
                            isChatLoading={false}
                            chatMode="instant"
                            onChatModeChange={() => { }}
                            liveMessageCount={0}
                            isInStack={false}
                            onToggleStack={() => { }}
                            stack={[]}
                            isFullScreenMode={true}
                        />
                    );

                    const cardHeading = screen.getByRole('heading', { level: 3 });
                    const expandedHeader = cardHeading.closest('[data-testid="zine-expanded-header"]');
                    expect(expandedHeader).not.toBeNull();
                    const headerTokens = expandedHeader?.className.split(/\s+/) || [];
                    expect(headerTokens).toContain('relative');
                    expect(headerTokens).not.toContain('sticky');
                    const stickyPill = screen.getByTestId('zine-sticky-pill');
                    expect(stickyPill.className).toContain('opacity-0');
                });

                it('smoothly scrolls #magazine-scroll-container when selectedNode has a multi-scene namespaced ID matching a bare card', async () => {
                    vi.useFakeTimers();
                    const originalScrollTo = Element.prototype.scrollTo;
                    const scrollToSpy = vi.fn();
                    Element.prototype.scrollTo = scrollToSpy;

                    try {
                        const bareNode1 = { id: 'bis-gb', label: 'Bis', type: 'artist' as const };
                        const bareNode2 = { id: 'lung-leg-gb', label: 'Lung Leg', type: 'artist' as const };
                        const namespacedNode1 = { id: 'scene-1::bis-gb', canonicalId: 'bis-gb', label: 'Bis', type: 'artist' as const };
                        const namespacedNode2 = { id: 'scene-1::lung-leg-gb', canonicalId: 'lung-leg-gb', label: 'Lung Leg', type: 'artist' as const };

                        const { rerender } = render(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: false,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: namespacedNode1,
                                })}
                            />
                        );

                        // Card DOM element must have rendered with data-canonical-id
                        const targetCard = document.getElementById('magazine-card-lung-leg-gb');
                        expect(targetCard).toBeInTheDocument();
                        expect(targetCard?.getAttribute('data-canonical-id')).toBe('lung-leg-gb');

                        // Now select namespacedNode2 (as happens when clicking Scene Circle chip)
                        rerender(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: false,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: namespacedNode2,
                                })}
                            />
                        );

                        // Advance beyond SCROLL_DELAY (50ms on desktop)
                        act(() => {
                            vi.advanceTimersByTime(100);
                        });

                        expect(scrollToSpy).toHaveBeenCalledWith(
                            expect.objectContaining({
                                behavior: 'smooth',
                            })
                        );
                    } finally {
                        Element.prototype.scrollTo = originalScrollTo;
                        vi.useRealTimers();
                    }
                });

                it('smoothly scrolls magazine container when re-clicking an already-visited or same-row artist after scrolling', async () => {
                    vi.useFakeTimers();
                    const originalScrollTo = Element.prototype.scrollTo;
                    const scrollToSpy = vi.fn();
                    Element.prototype.scrollTo = scrollToSpy;

                    try {
                        const bareNode1 = { id: 'korn-us', label: 'Korn', type: 'artist' as const };
                        const bareNode2 = { id: 'deftones-us', label: 'Deftones', type: 'artist' as const };
                        const namespacedNode1 = { id: 'scene-1::korn-us', canonicalId: 'korn-us', label: 'Korn', type: 'artist' as const };
                        const namespacedNode2 = { id: 'scene-1::deftones-us', canonicalId: 'deftones-us', label: 'Deftones', type: 'artist' as const };

                        const { rerender, unmount } = render(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: false,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: namespacedNode1,
                                })}
                            />
                        );

                        // First navigation to Deftones
                        rerender(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: false,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: namespacedNode2,
                                })}
                            />
                        );

                        act(() => {
                            vi.advanceTimersByTime(100);
                        });

                        expect(scrollToSpy).toHaveBeenCalledTimes(1);

                        // User navigates away to Korn
                        rerender(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: false,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: namespacedNode1,
                                })}
                            />
                        );

                        act(() => {
                            vi.advanceTimersByTime(100);
                        });

                        expect(scrollToSpy).toHaveBeenCalledTimes(2);

                        // User re-clicks Deftones in Scene Circle (repeating same node without closing Zine)
                        rerender(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: false,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: namespacedNode2,
                                })}
                            />
                        );

                        act(() => {
                            vi.advanceTimersByTime(100);
                        });

                        // Must invoke scrollTo again and NOT be blocked by any lingering latch
                        expect(scrollToSpy).toHaveBeenCalledTimes(3);
                        expect(scrollToSpy).toHaveBeenLastCalledWith(
                            expect.objectContaining({
                                behavior: 'smooth',
                            })
                        );

                        // Flush programmatic-scroll reset timer before simulating deep user scroll
                        act(() => {
                            vi.advanceTimersByTime(650);
                        });

                        // Desktop: cloned selectedNode object (same id/canonicalId, new reference — e.g. MyStackDialog close / Firestore snapshot) must NOT reset scroll
                        const desktopScrollEl = document.getElementById('magazine-scroll-container') as HTMLElement;
                        expect(desktopScrollEl).not.toBeNull();
                        desktopScrollEl.scrollTop = 1800;
                        act(() => {
                            fireEvent.scroll(desktopScrollEl);
                        });

                        rerender(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: false,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: { ...namespacedNode2 },
                                })}
                            />
                        );

                        act(() => {
                            vi.advanceTimersByTime(400);
                        });

                        expect(scrollToSpy).toHaveBeenCalledTimes(3);
                        expect(desktopScrollEl.scrollTop).toBe(1800);

                        // Mobile: cloned selectedNode reference must NOT reset scroll, while genuine node switches still scroll smoothly
                        unmount();
                        const mobileRender = render(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: true,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: namespacedNode1,
                                })}
                            />
                        );

                        act(() => {
                            vi.advanceTimersByTime(100);
                        });

                        const mobileScrollEl = document.getElementById('magazine-scroll-container') as HTMLElement;
                        expect(mobileScrollEl).not.toBeNull();
                        mobileScrollEl.scrollTop = 1400;
                        act(() => {
                            fireEvent.scroll(mobileScrollEl);
                        });

                        mobileRender.rerender(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: true,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: { ...namespacedNode1 },
                                })}
                            />
                        );

                        act(() => {
                            vi.advanceTimersByTime(450);
                        });

                        expect(scrollToSpy).toHaveBeenCalledTimes(3);
                        expect(mobileScrollEl.scrollTop).toBe(1400);

                        // Genuine mobile switch A -> B still smoothly scrolls after mobile SCROLL_DELAY (350ms)
                        mobileRender.rerender(
                            <DetailsPanel
                                {...baseProps({
                                    isMagazineViewOpen: true,
                                    isSmallScreen: true,
                                    activeNodes: [bareNode1, bareNode2],
                                    selectedNode: namespacedNode2,
                                })}
                            />
                        );

                        act(() => {
                            vi.advanceTimersByTime(450);
                        });

                        expect(scrollToSpy).toHaveBeenCalledTimes(4);
                        expect(scrollToSpy).toHaveBeenLastCalledWith(
                            expect.objectContaining({
                                behavior: 'smooth',
                            })
                        );

                        act(() => {
                            vi.advanceTimersByTime(650);
                        });
                        mobileRender.unmount();
                    } finally {
                        Element.prototype.scrollTo = originalScrollTo;
                        vi.useRealTimers();
                    }
                });
            });

            describe('Unified ToolbarSearch — Zine Desktop Inline & Mobile In-Place Takeover', () => {
                const artistA = { id: 'fugazi-us', label: 'Fugazi', type: 'artist' as const };
                const artistB = { id: 'jawbox-us', label: 'Jawbox', type: 'artist' as const };

                it('renders always-open inline "Find in zine..." input (h-9, bg-zinc-950) on desktop and filters Zine cards live', () => {
                    render(
                        <DetailsPanel
                            {...baseProps({
                                isMagazineViewOpen: true,
                                isSmallScreen: false,
                                activeNodes: [artistA, artistB],
                                selectedNode: artistA,
                            })}
                        />
                    );

                    expect(screen.queryByTestId('zine-search-trigger-mobile')).not.toBeInTheDocument();
                    const searchInput = screen.getByPlaceholderText('Find in zine...');
                    expect(searchInput).toBeInTheDocument();
                    expect(searchInput.className).toContain('h-9');
                    expect(searchInput.className).toContain('bg-zinc-950');
                    expect(searchInput.parentElement?.className).toContain('max-w-64');
                    expect(searchInput.parentElement?.className).toContain('flex-1');
                    expect(searchInput.parentElement?.className).toContain('min-w-0');
                    expect(searchInput.parentElement?.className).not.toContain('max-w-lg');
                    expect(searchInput.parentElement?.className).not.toContain('max-w-md');

                    expect(document.getElementById('magazine-card-fugazi-us')).toBeInTheDocument();
                    expect(document.getElementById('magazine-card-jawbox-us')).toBeInTheDocument();

                    fireEvent.change(searchInput, { target: { value: 'jawbox' } });
                    expect(document.getElementById('magazine-card-jawbox-us')).toBeInTheDocument();
                    expect(document.getElementById('magazine-card-fugazi-us')).not.toBeInTheDocument();
                });

                it('renders mobile Zine toolbar with relative justify-between layout, collapses search to 36x36 icon trigger, masks siblings inert, auto-closes ZineViewMenu sheet, and synchronously focuses absolute inset-0 takeover on tap', () => {
                    render(
                        <DetailsPanel
                            {...baseProps({
                                isMagazineViewOpen: true,
                                isSmallScreen: true,
                                activeNodes: [artistA, artistB],
                                selectedNode: artistA,
                            })}
                        />
                    );

                    const mobileToolbar = screen.getByTestId('zine-toolbar-mobile');
                    expect(mobileToolbar.className).toContain('relative');
                    expect(mobileToolbar.firstElementChild?.className).toContain('justify-between');

                    const trigger = screen.getByTestId('zine-search-trigger-mobile');
                    expect(trigger).toBeInTheDocument();
                    expect(trigger.className).toContain('w-9');
                    expect(trigger.className).toContain('h-9');
                    expect(screen.queryByPlaceholderText('Find in zine...')).not.toBeInTheDocument();

                    // Open mobile ZineViewMenu sheet first to verify opening Search auto-closes it
                    fireEvent.click(screen.getByTestId('zine-view-menu-trigger-mobile'));
                    expect(screen.getByTestId('zine-view-menu-sheet')).toBeInTheDocument();

                    // Tap opens full-width takeover synchronously with focus, closes sheet, and marks siblings inert
                    fireEvent.click(trigger);
                    expect(screen.queryByTestId('zine-view-menu-sheet')).not.toBeInTheDocument();
                    const overlay = screen.getByTestId('zine-search-overlay-mobile');
                    expect(overlay.className).toContain('absolute');
                    expect(overlay.className).toContain('inset-0');
                    const input = screen.getByPlaceholderText('Find in zine...');
                    expect(document.activeElement).toBe(input);

                    expect(screen.getByTestId('zine-view-menu-trigger-mobile').closest('[inert]')).not.toBeNull();
                    expect(screen.getByTestId('zine-save-pdf-btn-mobile').closest('[inert]')).not.toBeNull();
                    expect(screen.getByTestId('zine-edit-toggle-btn-mobile').closest('[inert]')).not.toBeNull();

                    fireEvent.change(input, { target: { value: 'fugazi' } });
                    expect(document.getElementById('magazine-card-fugazi-us')).toBeInTheDocument();
                    expect(document.getElementById('magazine-card-jawbox-us')).not.toBeInTheDocument();
                });

                it('handles mobile Zine blur, Escape, clear-vs-close X, and empty-state Clear Search cleanly', () => {
                    render(
                        <DetailsPanel
                            {...baseProps({
                                isMagazineViewOpen: true,
                                isSmallScreen: true,
                                activeNodes: [artistA, artistB],
                                selectedNode: artistA,
                            })}
                        />
                    );

                    // Open -> blur while empty -> auto-collapses
                    fireEvent.click(screen.getByTestId('zine-search-trigger-mobile'));
                    const input1 = screen.getByPlaceholderText('Find in zine...');
                    fireEvent.blur(input1);
                    expect(screen.queryByTestId('zine-search-overlay-mobile')).not.toBeInTheDocument();

                    // Open -> type non-matching query -> blur stays open -> empty-state Clear Search resets query & closes takeover
                    fireEvent.click(screen.getByTestId('zine-search-trigger-mobile'));
                    const input2 = screen.getByPlaceholderText('Find in zine...');
                    fireEvent.change(input2, { target: { value: 'nonexistent-band-xyz' } });
                    fireEvent.blur(input2);
                    expect(screen.getByTestId('zine-search-overlay-mobile')).toBeInTheDocument();

                    fireEvent.click(screen.getByTestId('zine-empty-clear-search-btn'));
                    expect(screen.queryByTestId('zine-search-overlay-mobile')).not.toBeInTheDocument();
                    expect(document.getElementById('magazine-card-fugazi-us')).toBeInTheDocument();
                    expect(document.getElementById('magazine-card-jawbox-us')).toBeInTheDocument();

                    // Open -> type query -> Escape clears and closes takeover
                    fireEvent.click(screen.getByTestId('zine-search-trigger-mobile'));
                    const input3 = screen.getByPlaceholderText('Find in zine...');
                    fireEvent.change(input3, { target: { value: 'jawbox' } });
                    fireEvent.keyDown(input3, { key: 'Escape' });
                    expect(screen.queryByTestId('zine-search-overlay-mobile')).not.toBeInTheDocument();
                    expect(document.getElementById('magazine-card-fugazi-us')).toBeInTheDocument();
                });
            });

            describe('Input Limits & Zine/Chat Overflow Guardrails', () => {
                it('enforces shared INPUT_LIMITS on Zine editors (title/intro/url/caption) and truncates/wraps Zine scene & ROOTS pills safely', () => {
                    const longSceneName = 'A'.repeat(40);
                    const longRootName = 'King Gizzard & The Lizard Wizard';
                    const scenesWithLongLabels: ProjectScene[] = [
                        {
                            id: 'scene-1',
                            sceneId: 'scene-1',
                            sceneIndex: 0,
                            customName: longSceneName,
                            title: longSceneName,
                            seedArtists: longRootName,
                            curatedSeedArtists: longRootName,
                            synthesisRationale: 'Scene one rationale text.',
                            graphData: {
                                nodes: [{ id: 'scene-1::kg', canonicalId: 'kg', label: longRootName, type: 'artist' }],
                                links: [],
                            },
                            status: 'completed',
                        } as any,
                        {
                            id: 'scene-2',
                            sceneId: 'scene-2',
                            sceneIndex: 1,
                            title: 'Scene 2',
                            seedArtists: 'Turnstile',
                            curatedSeedArtists: 'Turnstile',
                            synthesisRationale: 'Scene two rationale text.',
                            graphData: {
                                nodes: [{ id: 'scene-2::ts', canonicalId: 'ts', label: 'Turnstile', type: 'artist' }],
                                links: [],
                            },
                            status: 'completed',
                        } as any,
                    ];

                    render(
                        <DetailsPanel
                            {...baseProps({
                                isMagazineViewOpen: true,
                                isSmallScreen: true,
                                scenes: scenesWithLongLabels,
                                activeNodes: [
                                    { id: 'scene-1::kg', canonicalId: 'kg', label: longRootName, type: 'artist' },
                                    { id: 'scene-2::ts', canonicalId: 'ts', label: 'Turnstile', type: 'artist' },
                                ],
                                selectedNode: { id: 'scene-1::kg', canonicalId: 'kg', label: longRootName, type: 'artist' },
                                onUpdateZineTitle: vi.fn(),
                                onUpdateZineIntro: vi.fn(),
                                onUpdateZineImages: vi.fn(),
                            })}
                        />
                    );

                    const rootsValueEl = screen.getByText(longRootName, { selector: 'p span.text-zinc-300' });
                    expect(rootsValueEl.closest('p')?.textContent).toBe(`ROOTS${longRootName}`);
                    expect(rootsValueEl.closest('p')?.className).toContain('leading-relaxed');
                    expect(rootsValueEl.closest('p')?.className).not.toContain('truncate');

                    // Enter Edit Mode to verify title (120), intro (600), URL (1000), caption (140) limits
                    fireEvent.click(screen.getByTestId('zine-edit-toggle-btn-mobile'));
                    fireEvent.click(screen.getByTestId('zine-heading-edit-btn-overarching'));
                    expect(screen.getByTestId('zine-heading-input-overarching')).toHaveAttribute('maxLength', '120');

                    fireEvent.click(screen.getByTestId('zine-intro-add-overarching'));
                    expect(screen.getByTestId('zine-intro-input-overarching')).toHaveAttribute('maxLength', '600');

                    fireEvent.click(screen.getByTestId('zine-slot-add-overarching-0'));
                    expect(screen.getByTestId('zine-slot-input-overarching-0')).toHaveAttribute('maxLength', '1000');
                    expect(screen.getByTestId('zine-slot-caption-input-overarching-0')).toHaveAttribute('maxLength', '140');

                    // Keep shared/multiSceneUtils.ts (functions-mirrored) caps in parity with INPUT_LIMITS
                    expect(normalizeZineTitle('x'.repeat(200))?.length).toBe(INPUT_LIMITS.ZINE_TITLE);
                    expect(normalizeZineIntro('y'.repeat(800))?.length).toBe(INPUT_LIMITS.ZINE_INTRO);
                    expect(resolveZineImageSlot({ url: 'https://example.com/a.jpg', caption: 'z'.repeat(200) })?.caption?.length).toBe(INPUT_LIMITS.ZINE_CAPTION);
                });

                it('enforces maxLength=500, soft counter at 400+, and dictation clamp on Deep Web chat textarea', () => {
                    const mockNode = { id: 'fiddlehead-us', type: 'artist' as const, label: 'Fiddlehead' };
                    const mockDetails = { summary: 'Post-hardcore band', details: { artist: 'Fiddlehead' }, links: [] };

                    render(
                        <NodeDetailsCard
                            node={mockNode}
                            details={mockDetails as any}
                            isLoading={false}
                            isGlobalLoading={false}
                            graphData={{ nodes: [mockNode], links: [] }}
                            libraryArtists={[]}
                            seedArtists={[]}
                            onAddArtist={vi.fn()}
                            isSmallScreen={false}
                            onTogglePin={vi.fn()}
                            isPinned={false}
                            onNodeClick={vi.fn()}
                            onNavigate={vi.fn()}
                            chatHistory={[]}
                            onSendMessage={vi.fn()}
                            isChatLoading={false}
                            chatMode="live"
                            onChatModeChange={vi.fn()}
                        />
                    );

                    const textarea = screen.getByPlaceholderText('Ask Deep Web about Fiddlehead...') as HTMLTextAreaElement;
                    expect(textarea).toHaveAttribute('maxLength', '500');
                    expect(screen.queryByTestId('deep-web-chat-counter')).not.toBeInTheDocument();

                    fireEvent.change(textarea, { target: { value: 'a'.repeat(420) } });
                    expect(screen.getByTestId('deep-web-chat-counter')).toHaveTextContent('420/500');

                    fireEvent.change(textarea, { target: { value: 'b'.repeat(600) } });
                    expect(textarea.value.length).toBe(500);
                    expect(screen.getByTestId('deep-web-chat-counter')).toHaveTextContent('500/500');
                });
            });

            describe('Bridge Scene Zine Chapter Headlines', () => {
                it('defaults Bridge Scene chapter H2 to Bridge Scene display name (never duplicating ROOTS) while preserving custom overrides and standalone defaults', () => {
                    const bridgeScenes: ProjectScene[] = [
                        {
                            sceneId: 'scene-1',
                            sceneIndex: 0,
                            title: 'Scene 1',
                            seedArtists: 'Miles Davis',
                            seedIds: ['miles-davis'],
                            discoveryFilters: {},
                            graphData: {
                                nodes: [{ id: 'scene-1::miles-davis', canonicalId: 'miles-davis', label: 'Miles Davis', type: 'artist', isSeed: true, group: 1 }],
                                links: [],
                            },
                            synthesisRationale: 'Miles Davis jazz chapter.',
                            centerOffset: { x: 1000, y: 1000 },
                            status: 'completed',
                            updatedAt: Date.now(),
                        },
                        {
                            sceneId: 'scene-2',
                            sceneIndex: 1,
                            title: 'Bridge Scene',
                            name: 'Bridge Scene',
                            customName: 'Bridge Scene',
                            seedArtists: 'Miles Davis::Willie Nelson',
                            seedIds: ['miles-davis', 'willie-nelson'],
                            discoveryFilters: {},
                            graphData: {
                                nodes: [
                                    { id: 'scene-2::miles-davis', canonicalId: 'miles-davis', label: 'Miles Davis', type: 'artist', isSeed: true, group: 1 },
                                    { id: 'scene-2::willie-nelson', canonicalId: 'willie-nelson', label: 'Willie Nelson', type: 'artist', isSeed: true, group: 1 },
                                ],
                                links: [],
                            },
                            synthesisRationale: 'Bridge chapter linking Miles Davis and Willie Nelson.',
                            centerOffset: { x: 2050, y: 1000 },
                            status: 'completed',
                            updatedAt: Date.now(),
                        },
                        {
                            sceneId: 'scene-3',
                            sceneIndex: 2,
                            title: 'Scene 3',
                            seedArtists: 'Willie Nelson',
                            seedIds: ['willie-nelson'],
                            discoveryFilters: {},
                            graphData: {
                                nodes: [{ id: 'scene-3::willie-nelson', canonicalId: 'willie-nelson', label: 'Willie Nelson', type: 'artist', isSeed: true, group: 1 }],
                                links: [],
                            },
                            synthesisRationale: 'Willie Nelson outlaw country chapter.',
                            centerOffset: { x: 3100, y: 1000 },
                            status: 'completed',
                            updatedAt: Date.now(),
                        },
                    ];

                    render(
                        <DetailsPanel
                            {...baseProps({
                                scenes: bridgeScenes,
                                overarchingRationale: 'Overarching Jazz & Outlaw Country essay.',
                            })}
                        />
                    );

                    expect(screen.getByTestId('zine-heading-scene-1')).toHaveTextContent('Miles Davis');
                    expect(screen.getByTestId('zine-heading-scene-2')).toHaveTextContent('Bridge Scene');
                    expect(screen.getByTestId('zine-heading-scene-3')).toHaveTextContent('Willie Nelson');

                    // Unit checks: baseline defaults vs active custom overrides (ROOTS <-> Zine synergy)
                    expect(
                        resolveZineChapterDefaultTitle(
                            { ...bridgeScenes[1], customName: 'Bridge Scene 1' },
                            1,
                            bridgeScenes,
                            ['Miles Davis', 'Willie Nelson']
                        )
                    ).toBe('Bridge Scene 1');
                    expect(
                        resolveZineChapterDefaultTitle(
                            { ...bridgeScenes[1], customName: 'Jazz & Country' },
                            1,
                            bridgeScenes,
                            ['Miles Davis', 'Willie Nelson']
                        )
                    ).toBe('Bridge Scene');
                    expect(resolveZineChapterCustomTitle({ ...bridgeScenes[1], customName: 'Jazz & Country' })).toBe('Jazz & Country');
                    expect(resolveZineChapterCustomTitle(bridgeScenes[1])).toBeUndefined();
                    expect(
                        resolveZineChapterDefaultTitle(
                            { ...bridgeScenes[1], customName: 'Crossover' },
                            1,
                            bridgeScenes,
                            ['Miles Davis', 'Willie Nelson']
                        )
                    ).toBe('Crossover');
                    expect(
                        resolveZineChapterDefaultTitle(
                            { ...bridgeScenes[0], customName: 'Trumpet Pioneers' },
                            0,
                            bridgeScenes,
                            ['Miles Davis']
                        )
                    ).toBe('Miles Davis');
                    expect(resolveZineChapterCustomTitle({ ...bridgeScenes[0], customName: 'Trumpet Pioneers' })).toBe('Trumpet Pioneers');
                    expect(
                        resolveZineChapterDefaultTitle(
                            { ...bridgeScenes[0], curatedSceneName: 'Modal Jazz' },
                            0,
                            bridgeScenes,
                            ['Miles Davis']
                        )
                    ).toBe('Modal Jazz');
                    // Baseline default stays Modal Jazz while active custom override returns Trumpet Pioneers
                    expect(
                        resolveZineChapterDefaultTitle(
                            { ...bridgeScenes[0], customName: 'Trumpet Pioneers', curatedSceneName: 'Modal Jazz' },
                            0,
                            bridgeScenes,
                            ['Miles Davis']
                        )
                    ).toBe('Modal Jazz');
                    expect(
                        resolveZineChapterCustomTitle({ ...bridgeScenes[0], customName: 'Trumpet Pioneers', curatedSceneName: 'Modal Jazz' })
                    ).toBe('Trumpet Pioneers');

                    // Live Pass 3B check: ROOTS rename reflects immediately in H2, pills stay SCENE N, and Zine editor enforces maxLength=40 without jargon chrome
                    const renamedStandaloneScenes: ProjectScene[] = [
                        { ...bridgeScenes[0], curatedSceneName: 'Trip-Hop Noir' },
                        { ...bridgeScenes[2], sceneId: 'scene-2', sceneIndex: 1, curatedSceneName: 'Dub Architecture', customName: 'Dub Architecture test' },
                    ];
                    const view = render(
                        <DetailsPanel
                            {...baseProps({
                                isSmallScreen: false,
                                scenes: renamedStandaloneScenes,
                                overarchingRationale: 'Overarching essay.',
                                onUpdateZineTitle: vi.fn(),
                                onUpdateZineImages: vi.fn(),
                            })}
                        />
                    );
                    const scene2Section = view.container.querySelector('[data-testid="zine-scene-section-scene-2"]') as HTMLElement;
                    expect(scene2Section).toHaveTextContent('SCENE 2');
                    expect(scene2Section).not.toHaveTextContent('SCENE: DUB ARCHITECTURE');
                    expect(scene2Section.querySelector('[data-testid="zine-heading-scene-2"]')).toHaveTextContent('Dub Architecture test');

                    const editToggleBtn = view.container.querySelector('[data-testid="zine-edit-toggle-btn"]') as HTMLButtonElement;
                    fireEvent.click(editToggleBtn);
                    const editScene2Btn = scene2Section.querySelector('[data-testid="zine-heading-edit-btn-scene-2"]') as HTMLButtonElement;
                    fireEvent.click(editScene2Btn);
                    const sceneInput = scene2Section.querySelector('[data-testid="zine-heading-input-scene-2"]') as HTMLInputElement;
                    expect(sceneInput).toHaveAttribute('maxLength', '40');
                    const sceneForm = scene2Section.querySelector('[data-testid="zine-heading-form-scene-2"]') as HTMLElement;
                    expect(sceneForm.textContent).not.toContain('Scene Chapter Title (H2)');
                    expect(sceneForm.textContent).not.toContain('Default:');
                });

                it('Pass 5: renders deduplicated ARTISTS and LABELS pills on multi-scene chapters (omitting zero counts) without duplicating them on single-scene subheaders', () => {
                    const multiScenes: ProjectScene[] = [
                        {
                            id: 'scene-1',
                            sceneId: 'scene-1',
                            sceneIndex: 0,
                            title: 'Radiohead',
                            name: 'Radiohead',
                            seedArtists: 'Radiohead',
                            curatedSeedArtists: 'Radiohead',
                            seedIds: ['radiohead-gb'],
                            discoveryFilters: {},
                            centerOffset: { x: 1000, y: 1000 },
                            status: 'completed',
                            updatedAt: Date.now(),
                            synthesisRationale: 'Scene 1 Oxford electronics essay.',
                            graphData: {
                                nodes: [
                                    { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', label: 'Radiohead', type: 'artist', isSeed: true, group: 1 },
                                    { id: 'scene-1::portishead-gb', canonicalId: 'portishead-gb', label: 'Portishead', type: 'artist', group: 2 },
                                    { id: 'scene-1::muse-gb', canonicalId: 'muse-gb', label: 'Muse', type: 'artist', group: 2 },
                                    { id: 'scene-1::parlophone', canonicalId: 'parlophone', label: 'Parlophone', type: 'label', group: 3 },
                                ],
                                links: [],
                            },
                        },
                        {
                            id: 'scene-2',
                            sceneId: 'scene-2',
                            sceneIndex: 1,
                            title: 'Radiohead + Madball',
                            name: 'Radiohead + Madball',
                            seedArtists: 'Radiohead::Madball',
                            curatedSeedArtists: 'Radiohead::Madball',
                            seedIds: ['radiohead-gb', 'madball-us'],
                            discoveryFilters: {},
                            centerOffset: { x: 2050, y: 1000 },
                            status: 'completed',
                            updatedAt: Date.now(),
                            synthesisRationale: 'Scene 2 Bridge essay.',
                            graphData: {
                                nodes: [
                                    { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', label: 'Radiohead', type: 'artist', isSeed: true, group: 1 },
                                    { id: 'scene-2::madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', isSeed: true, group: 1 },
                                    { id: 'scene-2::quicksand-us', canonicalId: 'quicksand-us', label: 'Quicksand', type: 'artist', group: 2 },
                                    { id: 'scene-2::quicksand-dup', canonicalId: 'quicksand-us', label: 'Quicksand', type: 'artist', group: 2 },
                                ],
                                links: [],
                            },
                        },
                    ];

                    const multiView = render(
                        <DetailsPanel
                            {...baseProps({
                                isSmallScreen: false,
                                scenes: multiScenes,
                                overarchingRationale: 'Overarching essay.',
                            })}
                        />
                    );

                    const scene1Section = multiView.container.querySelector('[data-testid="zine-scene-section-scene-1"]') as HTMLElement;
                    expect(scene1Section.querySelector('[data-testid="zine-scene-artists-pill-scene-1"]')).toHaveTextContent('2 ARTISTS');
                    expect(scene1Section.querySelector('[data-testid="zine-scene-labels-pill-scene-1"]')).toHaveTextContent('1 LABEL');

                    const scene2Section = multiView.container.querySelector('[data-testid="zine-scene-section-scene-2"]') as HTMLElement;
                    expect(scene2Section.querySelector('[data-testid="zine-scene-artists-pill-scene-2"]')).toHaveTextContent('1 ARTIST');
                    expect(scene2Section.querySelector('[data-testid="zine-scene-labels-pill-scene-2"]')).toBeNull();

                    multiView.unmount();

                    // Single-scene Zines keep counts above H1 and do not repeat chapter pills on the SCENE 1 subheader
                    const singleView = render(
                        <DetailsPanel
                            {...baseProps({
                                isSmallScreen: false,
                                scenes: [{ ...multiScenes[0], curatedSceneName: 'Oxford Art Rock' }],
                                graphData: {
                                    nodes: multiScenes[0].graphData!.nodes,
                                    links: [],
                                    synthesisRationale: 'Scene 1 Oxford electronics essay.',
                                },
                            })}
                        />
                    );
                    expect(singleView.container.querySelector('[data-testid="zine-scene-artists-pill-scene-1"]')).toBeNull();
                    expect(singleView.container.querySelector('[data-testid="zine-scene-labels-pill-scene-1"]')).toBeNull();
                });

                it('Pass 5.2: renders UNIQUE ARTISTS pill between ARTISTS and LABELS on structural Bridge Scene chapters with overlap while omitting it on standalone scenes, zero-overlap bridges, and single-scene Zines', () => {
                    const makeThreeSceneBoard = (bridgeHasOverlap: boolean): ProjectScene[] => [
                        {
                            id: 'scene-1',
                            sceneId: 'scene-1',
                            sceneIndex: 0,
                            title: 'Radiohead',
                            name: 'Radiohead',
                            seedArtists: 'Radiohead',
                            curatedSeedArtists: 'Radiohead',
                            seedIds: ['radiohead-gb'],
                            discoveryFilters: {},
                            centerOffset: { x: 1000, y: 1000 },
                            status: 'completed',
                            updatedAt: Date.now(),
                            synthesisRationale: 'Scene 1 Oxford electronics essay.',
                            graphData: {
                                nodes: [
                                    { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', label: 'Radiohead', type: 'artist', isSeed: true, group: 1 },
                                    { id: 'scene-1::portishead-gb', canonicalId: 'portishead-gb', label: 'Portishead', type: 'artist', group: 2 },
                                    { id: 'scene-1::parlophone', canonicalId: 'parlophone', label: 'Parlophone', type: 'label', group: 3 },
                                ],
                                links: [],
                            },
                        },
                        {
                            id: 'scene-2',
                            sceneId: 'scene-2',
                            sceneIndex: 1,
                            title: 'Radiohead + Madball',
                            name: 'Radiohead + Madball',
                            customName: 'Bridge Scene',
                            seedArtists: 'Radiohead::Madball',
                            curatedSeedArtists: 'Radiohead::Madball',
                            seedIds: ['radiohead-gb', 'madball-us'],
                            discoveryFilters: {},
                            centerOffset: { x: 2050, y: 1000 },
                            status: 'completed',
                            updatedAt: Date.now(),
                            synthesisRationale: 'Scene 2 Bridge essay.',
                            graphData: {
                                nodes: [
                                    { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', label: 'Radiohead', type: 'artist', isSeed: true, group: 1 },
                                    { id: 'scene-2::madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', isSeed: true, group: 1 },
                                    ...(bridgeHasOverlap
                                        ? [{ id: 'scene-2::portishead-gb', canonicalId: 'portishead-gb', label: 'Portishead', type: 'artist' as const, group: 2 }]
                                        : []),
                                    { id: 'scene-2::quicksand-us', canonicalId: 'quicksand-us', label: 'Quicksand', type: 'artist', group: 2 },
                                    { id: 'scene-2::deftones-us', canonicalId: 'deftones-us', label: 'Deftones', type: 'artist', group: 2 },
                                    { id: 'scene-2::maverick', canonicalId: 'maverick', label: 'Maverick', type: 'label', group: 3 },
                                ],
                                links: [],
                            },
                        },
                        {
                            id: 'scene-3',
                            sceneId: 'scene-3',
                            sceneIndex: 2,
                            title: 'Madball',
                            name: 'Madball',
                            seedArtists: 'Madball',
                            curatedSeedArtists: 'Madball',
                            seedIds: ['madball-us'],
                            discoveryFilters: {},
                            centerOffset: { x: 3100, y: 1000 },
                            status: 'completed',
                            updatedAt: Date.now(),
                            synthesisRationale: 'Scene 3 NYHC essay.',
                            graphData: {
                                nodes: [
                                    { id: 'scene-3::madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', isSeed: true, group: 1 },
                                    { id: 'scene-3::agnostic-front-us', canonicalId: 'agnostic-front-us', label: 'Agnostic Front', type: 'artist', group: 2 },
                                    ...(bridgeHasOverlap
                                        ? [{ id: 'scene-3::quicksand-dup-none', canonicalId: 'sick-of-it-all-us', label: 'Sick Of It All', type: 'artist' as const, group: 2 }]
                                        : []),
                                    { id: 'scene-3::revelation', canonicalId: 'revelation', label: 'Revelation', type: 'label', group: 3 },
                                ],
                                links: [],
                            },
                        },
                    ];

                    // 1. Bridge Scene with overlapping non-root artist (Portishead) renders UNIQUE ARTISTS: 2 between ARTISTS: 3 and LABELS: 1
                    const overlapView = render(
                        <DetailsPanel
                            {...baseProps({
                                isSmallScreen: false,
                                scenes: makeThreeSceneBoard(true),
                                overarchingRationale: 'Overarching essay.',
                            })}
                        />
                    );

                    const scene1Section = overlapView.container.querySelector('[data-testid="zine-scene-section-scene-1"]') as HTMLElement;
                    expect(scene1Section.querySelector('[data-testid="zine-scene-unique-artists-pill-scene-1"]')).toBeNull();

                    const scene2Section = overlapView.container.querySelector('[data-testid="zine-scene-section-scene-2"]') as HTMLElement;
                    const scene2Dateline = scene2Section.querySelector('.zine-print-masthead-dateline') as HTMLElement;
                    expect(scene2Dateline.textContent).toContain('SCENE 2');
                    expect(scene2Section.querySelector('[data-testid="zine-scene-artists-pill-scene-2"]')).toHaveTextContent('3 ARTISTS');
                    expect(scene2Section.querySelector('[data-testid="zine-scene-unique-artists-pill-scene-2"]')).toHaveTextContent('2 UNIQUE');
                    expect(scene2Section.querySelector('[data-testid="zine-scene-labels-pill-scene-2"]')).toHaveTextContent('1 LABEL');
                    expect(scene2Section.querySelector('p')?.textContent).toBe('ROOTSRadiohead, Madball');

                    const scene3Section = overlapView.container.querySelector('[data-testid="zine-scene-section-scene-3"]') as HTMLElement;
                    expect(scene3Section.querySelector('[data-testid="zine-scene-unique-artists-pill-scene-3"]')).toBeNull();

                    overlapView.unmount();

                    // 2. Zero non-root overlap (unique === total = 2) omits UNIQUE on the Bridge Scene
                    const zeroOverlapView = render(
                        <DetailsPanel
                            {...baseProps({
                                isSmallScreen: false,
                                scenes: makeThreeSceneBoard(false),
                                overarchingRationale: 'Overarching essay.',
                            })}
                        />
                    );
                    const zeroBridgeSection = zeroOverlapView.container.querySelector('[data-testid="zine-scene-section-scene-2"]') as HTMLElement;
                    expect(zeroBridgeSection.querySelector('[data-testid="zine-scene-artists-pill-scene-2"]')).toHaveTextContent('2 ARTISTS');
                    expect(zeroBridgeSection.querySelector('[data-testid="zine-scene-unique-artists-pill-scene-2"]')).toBeNull();
                    zeroOverlapView.unmount();

                    // 3. Single-scene Zine remains untouched
                    const singleScenes = makeThreeSceneBoard(true).slice(0, 1);
                    const singleView = render(
                        <DetailsPanel
                            {...baseProps({
                                isSmallScreen: false,
                                scenes: singleScenes,
                                graphData: {
                                    nodes: singleScenes[0].graphData!.nodes,
                                    links: [],
                                    synthesisRationale: 'Scene 1 Oxford electronics essay.',
                                },
                            })}
                        />
                    );
                    expect(singleView.container.querySelector('[data-testid="zine-scene-unique-artists-pill-scene-1"]')).toBeNull();
                });
            });
        });

        describe('Pass 7: Essential Listening 5-Item Cap & Inline Show More', () => {
            const makeAlbums = (count: number) =>
                Array.from({ length: count }, (_, idx) => ({
                    albumName: `Album ${idx + 1}`,
                    releaseYear: String(1995 + idx),
                }));

            const makeCardProps = (overrides: Record<string, any> = {}) => {
                const node = (overrides.node || { id: 'tricky-gb', type: 'artist', label: 'Tricky' }) as Node;
                const discography = overrides.discography ?? makeAlbums(8);
                return {
                    node,
                    details: {
                        summary: 'Bristol trip-hop pioneer.',
                        details: {
                            artist: node.label,
                            genre: 'Trip-Hop',
                            style: 'Atmospheric',
                            origin: 'Bristol, UK',
                            founded: '1994',
                        },
                        members: [],
                        discography,
                        links: [],
                        ...(overrides.details || {}),
                    } as any,
                    isLoading: false,
                    isGlobalLoading: false,
                    graphData: { nodes: [node], links: [] } as any,
                    libraryArtists: [],
                    seedArtists: ['Massive Attack'],
                    onAddArtist: () => {},
                    isSmallScreen: false,
                    onClose: () => {},
                    onNodeClick: () => {},
                    onNavigate: () => {},
                    chatHistory: [],
                    onSendMessage: () => {},
                    isChatLoading: false,
                    chatMode: 'instant' as const,
                    onChatModeChange: () => {},
                    liveMessageCount: 0,
                    isInStack: false,
                    onToggleStack: () => {},
                    stack: [],
                    ...overrides,
                };
            };

            it('omits toggle for <= 5 releases, caps > 5 releases chronologically at 5 with hidden print:flex on overflow rows, toggles Show N more / Show less, and keeps toggle print:hidden', () => {
                const { rerender } = render(<NodeDetailsCard {...makeCardProps({ discography: makeAlbums(5) })} />);
                expect(screen.queryByTestId('essential-listening-toggle')).not.toBeInTheDocument();
                for (let i = 0; i < 5; i++) {
                    const row = screen.getByTestId(`essential-listening-row-${i}`);
                    expect(row.className).toContain('flex');
                    expect(row.className).not.toContain('hidden');
                }

                // Artist with 8 chronological releases
                rerender(<NodeDetailsCard {...makeCardProps({ discography: makeAlbums(8) })} />);
                for (let i = 0; i < 5; i++) {
                    const row = screen.getByTestId(`essential-listening-row-${i}`);
                    expect(row.className).toContain('flex');
                    expect(row.className).not.toContain('hidden');
                }
                for (let i = 5; i < 8; i++) {
                    const row = screen.getByTestId(`essential-listening-row-${i}`);
                    expect(row.className).toContain('hidden');
                    expect(row.className).toContain('print:flex');
                }

                const toggleBtn = screen.getByTestId('essential-listening-toggle');
                expect(toggleBtn).toHaveTextContent('Show 3 more');
                expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
                expect(toggleBtn.parentElement?.className).toContain('print:hidden');

                fireEvent.click(toggleBtn);
                expect(toggleBtn).toHaveTextContent('Show less');
                expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
                for (let i = 0; i < 8; i++) {
                    const row = screen.getByTestId(`essential-listening-row-${i}`);
                    expect(row.className).toContain('flex');
                    expect(row.className).not.toMatch(/(^|\s)hidden(\s|$)/);
                }

                fireEvent.click(toggleBtn);
                expect(toggleBtn).toHaveTextContent('Show 3 more');
                expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
                expect(screen.getByTestId('essential-listening-row-5').className).toContain('hidden');

                // Label Key Catalog Releases with 7 releases also caps at 5 with matching toggle
                rerender(
                    <NodeDetailsCard
                        {...makeCardProps({
                            node: { id: 'mo-wax', type: 'label', label: 'Mo Wax' },
                            discography: makeAlbums(7),
                        })}
                    />
                );
                expect(screen.getByText('Key Catalog Releases')).toBeInTheDocument();
                expect(screen.getByTestId('essential-listening-toggle')).toHaveTextContent('Show 2 more');
                expect(screen.getByTestId('essential-listening-row-4').className).not.toMatch(/(^|\s)hidden(\s|$)/);
                expect(screen.getByTestId('essential-listening-row-5').className).toContain('hidden');
                expect(screen.getByTestId('essential-listening-row-5').className).toContain('print:flex');
            });

            it('resets expanded Essential Listening state on Deep Cuts card switch (isActive flip and node.id change) while keeping independent per-card state in Zine View', () => {
                // 1. Deep Cuts carousel switch via isActive=false -> isActive=true resets expanded state
                const { rerender, unmount } = render(
                    <NodeDetailsCard {...makeCardProps({ isFullScreenMode: false, isActive: true, discography: makeAlbums(7) })} />
                );
                fireEvent.click(screen.getByTestId('essential-listening-toggle'));
                expect(screen.getByTestId('essential-listening-toggle')).toHaveTextContent('Show less');

                rerender(<NodeDetailsCard {...makeCardProps({ isFullScreenMode: false, isActive: false, discography: makeAlbums(7) })} />);
                rerender(<NodeDetailsCard {...makeCardProps({ isFullScreenMode: false, isActive: true, discography: makeAlbums(7) })} />);
                expect(screen.getByTestId('essential-listening-toggle')).toHaveTextContent('Show 2 more');

                // 2. Direct node.id change also resets expanded state
                fireEvent.click(screen.getByTestId('essential-listening-toggle'));
                expect(screen.getByTestId('essential-listening-toggle')).toHaveTextContent('Show less');
                rerender(
                    <NodeDetailsCard
                        {...makeCardProps({
                            node: { id: 'thievery-corporation-us', type: 'artist', label: 'Thievery Corporation' },
                            isFullScreenMode: false,
                            isActive: true,
                            discography: makeAlbums(9),
                        })}
                    />
                );
                expect(screen.getByTestId('essential-listening-toggle')).toHaveTextContent('Show 4 more');
                unmount();

                // 3. Zine View cards keep independent expand/collapse state
                const nodeA = { id: 'tricky-gb', type: 'artist', label: 'Tricky' } as Node;
                const nodeB = { id: 'thievery-us', type: 'artist', label: 'Thievery Corporation' } as Node;
                const cache = new Map<string, NodeDetails>([
                    [
                        'tricky-gb',
                        {
                            summary: 'Bristol pioneer.',
                            details: { artist: 'Tricky', genre: 'Trip-Hop', origin: 'Bristol, UK', founded: '1994' },
                            discography: makeAlbums(8),
                            links: [],
                        } as any,
                    ],
                    [
                        'thievery-us',
                        {
                            summary: 'DC downtempo duo.',
                            details: { artist: 'Thievery Corporation', genre: 'Downtempo', origin: 'Washington, DC', founded: '1995' },
                            discography: makeAlbums(7),
                            links: [],
                        } as any,
                    ],
                ]);
                render(
                    <DetailsPanel
                        selectedNode={nodeA}
                        activeNodes={[nodeA, nodeB]}
                        detailsCache={cache}
                        loadingNodeIds={new Set()}
                        onTogglePinNode={vi.fn()}
                        pinnedNodes={new Set()}
                        onRefreshNode={vi.fn()}
                        error={null}
                        systemError={null}
                        graphData={{ nodes: [nodeA, nodeB], links: [], synthesisRationale: 'Bristol and DC essay.' } as any}
                        libraryArtists={[]}
                        seedArtists={['Tricky']}
                        onAddArtist={vi.fn()}
                        isCollapsed={false}
                        onToggleCollapse={vi.fn()}
                        isSmallScreen={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        isGlobalLoading={false}
                        isActive={true}
                        isMagazineViewOpen={true}
                        onMagazineViewToggle={vi.fn()}
                        chatHistories={new Map()}
                        onUpdateChatHistories={vi.fn()}
                        onAddToStack={vi.fn()}
                    />
                );

                const cardA = document.getElementById('magazine-card-tricky-gb') as HTMLElement;
                const cardB = document.getElementById('magazine-card-thievery-us') as HTMLElement;
                const toggleA = cardA.querySelector('[data-testid="essential-listening-toggle"]') as HTMLButtonElement;
                const toggleB = cardB.querySelector('[data-testid="essential-listening-toggle"]') as HTMLButtonElement;

                expect(toggleA).toHaveTextContent('Show 3 more');
                expect(toggleB).toHaveTextContent('Show 2 more');

                fireEvent.click(toggleA);
                expect(toggleA).toHaveTextContent('Show less');
                expect(toggleB).toHaveTextContent('Show 2 more');
                expect(cardA.querySelector('[data-testid="essential-listening-row-6"]')?.className).not.toMatch(/(^|\s)hidden(\s|$)/);
                expect(cardB.querySelector('[data-testid="essential-listening-row-6"]')?.className).toContain('hidden');
            });

            it('bypasses the 5-item cap when isStaticMockup is true', () => {
                render(<NodeDetailsCard {...makeCardProps({ discography: makeAlbums(6), isStaticMockup: true })} />);
                expect(screen.queryByTestId('essential-listening-toggle')).not.toBeInTheDocument();
                for (let i = 0; i < 6; i++) {
                    const row = screen.getByTestId(`essential-listening-row-${i}`);
                    expect(row.className).toContain('flex');
                    expect(row.className).not.toMatch(/(^|\s)hidden(\s|$)/);
                }
            });
        });

        describe('Pass 8.1: Responsive Button Primitive & Guest CTA Consolidation', () => {
            it('locks <Button size="md"> to h-9 rounded-xl with before:-inset-y-1 mobile touch halo, supports variant="destructive", keeps RADIUS_TOKENS.button as rounded-xl, and uses white primary CTAs for guest Deep Connections', () => {
                expect(RADIUS_TOKENS.button).toBe('rounded-xl');

                const { unmount } = render(<Button variant="primary" size="md">Action</Button>);
                const btn = screen.getByRole('button', { name: 'Action' });
                expect(btn.className).toContain('h-9');
                expect(btn.className).toContain('before:-inset-y-1');
                expect(btn.className).toContain('rounded-xl');
                expect(btn.className).not.toContain('py-2');
                unmount();

                const { unmount: unmountDestructive } = render(
                    <Button variant="destructive" size="md">Delete Forever</Button>
                );
                const destructiveBtn = screen.getByRole('button', { name: 'Delete Forever' });
                expect(destructiveBtn.className).toContain('bg-red-500');
                expect(destructiveBtn.className).toContain('h-9');
                expect(destructiveBtn.className).toContain('before:-inset-y-1');
                expect(destructiveBtn.className).toContain('rounded-xl');
                unmountDestructive();

                const node = { id: 'fugazi-us', type: 'artist', label: 'Fugazi' } as Node;
                const baseGuestProps = {
                    node,
                    details: {
                        summary: 'DC post-hardcore pioneers.',
                        details: { artist: 'Fugazi', genre: 'Post-Hardcore', origin: 'Washington, DC', founded: '1987' },
                        members: [],
                        discography: [],
                        links: [],
                    } as any,
                    isLoading: false,
                    isGlobalLoading: false,
                    graphData: { nodes: [node], links: [] } as any,
                    libraryArtists: [],
                    seedArtists: ['Fugazi'],
                    onAddArtist: () => {},
                    onClose: () => {},
                    onNodeClick: () => {},
                    onNavigate: () => {},
                    chatHistory: [],
                    onSendMessage: () => {},
                    isChatLoading: false,
                    chatMode: 'instant' as const,
                    onChatModeChange: () => {},
                    liveMessageCount: 0,
                    isInStack: false,
                    onToggleStack: () => {},
                    stack: [],
                    isGuest: true,
                    isFullScreenMode: false,
                };

                // Default Instant Q&A is unlocked for guests (no padlock wall, no Deep Web gate)
                const { rerender } = render(
                    <NodeDetailsCard {...baseGuestProps} user={{ uid: 'u1' }} isSmallScreen={false} />
                );
                expect(screen.getByTestId('deep-cuts-connections-container')).toBeInTheDocument();
                expect(screen.queryByTestId('guest-deep-web-gate')).not.toBeInTheDocument();
                expect(screen.queryByTestId('guest-deep-connections-cta')).not.toBeInTheDocument();

                // Logged-in guest on desktop switching to Deep Web sees calm inline gate
                rerender(
                    <NodeDetailsCard {...baseGuestProps} user={{ uid: 'u1' }} isSmallScreen={false} chatMode="live" />
                );
                const desktopGate = screen.getByTestId('guest-deep-web-gate');
                expect(desktopGate).toHaveTextContent(
                    'Ask open-ended questions grounded in live web sources. Save this Zcene to unlock Deep Web answers and keep your chat history.'
                );
                expect(within(desktopGate).queryByText(/Deep Web Q&A/i)).not.toBeInTheDocument();
                expect(desktopGate.textContent).not.toContain('3T for 3 messages');
                const desktopCta = screen.getByTestId('guest-deep-connections-cta');
                expect(desktopCta).toHaveTextContent('Save to my Zcenes');
                expect(desktopCta.className).toContain('bg-white');
                expect(desktopCta.className).toContain('text-brand-black');
                expect(desktopCta.className).toContain('rounded-xl');
                expect(desktopCta.className).toContain('h-9');
                expect(desktopCta.className).toContain('before:-inset-y-1');
                expect(desktopCta.className).not.toContain('!h-11');
                expect(desktopCta.className).not.toContain('bg-primary');
                expect(desktopCta.className).not.toContain('rounded-2xl');

                // Logged-out guest on mobile inherits unified h-9 + before:-inset-y-1 halo from size="md" natively
                rerender(
                    <NodeDetailsCard {...baseGuestProps} user={null} isSmallScreen={true} chatMode="live" />
                );
                const mobileGate = screen.getByTestId('guest-deep-web-gate');
                expect(mobileGate).toHaveTextContent(
                    'Ask open-ended questions grounded in live web sources. Save this Zcene to unlock Deep Web answers and keep your chat history.'
                );
                expect(within(mobileGate).queryByText(/Deep Web Q&A/i)).not.toBeInTheDocument();
                expect(mobileGate.textContent).not.toContain('3T for 3 messages');
                const mobileCta = screen.getByTestId('guest-deep-connections-cta');
                expect(mobileCta).toHaveTextContent('Sign in to save');
                expect(mobileCta.querySelector('svg')).toBeNull();
                expect(mobileCta.className).toContain('bg-white');
                expect(mobileCta.className).toContain('rounded-xl');
                expect(mobileCta.className).toContain('h-9');
                expect(mobileCta.className).toContain('before:-inset-y-1');
                expect(mobileCta.className).not.toContain('!h-11');
                expect(mobileCta.className).not.toContain('bg-primary');
                expect(mobileCta.className).not.toContain('rounded-2xl');
            });
        });

        describe('Pass 9: Q&A (Instant + Deep Web) Intelligence & Rename', () => {
            it('renders Q&A heading, Instant / Deep Web toggle, proportional SegmentedTextToggle, and zero preset chips inside Deep Web', () => {
                const node = { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', label: 'Radiohead', isSeed: true } as Node;
                const details: NodeDetails = {
                    summary: 'British art rock pioneers formed in Abingdon.',
                    details: { artist: 'Radiohead', genre: 'Art Rock', style: 'Experimental', origin: 'United Kingdom', founded: '1985' },
                    members: ['Thom Yorke (Vocals)'],
                    discography: [{ albumName: 'OK Computer', releaseYear: '1997' }],
                    links: [],
                };

                const { rerender } = render(
                    <NodeDetailsCard
                        node={node}
                        details={details}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{ nodes: [node], links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        onAddArtist={vi.fn()}
                        isSmallScreen={false}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={[{ role: 'model', text: 'They span Scene 1.', mode: 'instant' } as QaChatMessage]}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                    />
                );

                expect(screen.getByText('Q&A')).toBeInTheDocument();
                expect(screen.queryByText('Deep Connections')).not.toBeInTheDocument();
                expect(screen.getByText('Instant')).toBeInTheDocument();
                expect(screen.queryByText('Instant AI')).not.toBeInTheDocument();
                expect(screen.getByText('Deep Web')).toBeInTheDocument();
                expect(screen.queryByText(/Ask Deep Web/i)).not.toBeInTheDocument();
                expect(screen.getByText('Their role here?')).toBeInTheDocument();
                expect(screen.queryByText('Where should I start?')).not.toBeInTheDocument();
                expect(screen.queryByText('Who is in the band?')).not.toBeInTheDocument();

                // Verify SegmentedTextToggle proportional default width guard
                const { container } = render(
                    <SegmentedTextToggle
                        value="instant"
                        onChange={vi.fn()}
                        options={[
                            { id: 'instant', label: 'Instant' },
                            { id: 'live', label: 'Deep Web' },
                        ]}
                    />
                );
                const toggleRoot = container.firstElementChild as HTMLElement;
                expect(toggleRoot.className).toContain('w-[198px]');
                expect(toggleRoot.querySelectorAll('button')[0].className).toContain('w-1/2');

                // Deep Web mode has zero preset chips
                rerender(
                    <NodeDetailsCard
                        node={node}
                        details={details}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{ nodes: [node], links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        onAddArtist={vi.fn()}
                        isSmallScreen={true}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={[]}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="live"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                    />
                );
                expect(screen.queryByText('What sound do they have?')).not.toBeInTheDocument();
                expect(screen.queryByText('Their role here?')).not.toBeInTheDocument();
            });

            it('resolves scene-k:: namespaced predicates, Gravity, and sonicDNA on Radiohead -> Bjork without generic boilerplate', async () => {
                const actualGemini = await vi.importActual<typeof import('../services/geminiService')>('../services/geminiService');

                const s1Radiohead = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', type: 'artist', label: 'Radiohead', isSeed: true, isSceneSeed: true } as Node;
                const s1Bjork = { id: 'scene-1::bjork-is', canonicalId: 'bjork-is', sceneId: 'scene-1', type: 'artist', label: 'Björk' } as Node;
                const s1Label = { id: 'scene-1::one-little-independent', canonicalId: 'one-little-independent', sceneId: 'scene-1', type: 'label', label: 'One Little Independent' } as Node;
                const s1Genre = { id: 'scene-1::art-pop', canonicalId: 'art-pop', sceneId: 'scene-1', type: 'genre', label: 'Art Pop', narrativeSnippet: 'Orchestral and electronic boundary-pushing pop.' } as Node;

                const graphData = {
                    nodes: [s1Radiohead, s1Bjork, s1Label, s1Genre],
                    links: [
                        {
                            source: 'scene-1::radiohead-gb',
                            target: 'scene-1::bjork-is',
                            value: 1,
                            weight: 0.78,
                            forwardContext: 'shared avant pop aesthetics with',
                            inverseContext: 'pushed sonic boundaries in pop alongside',
                        },
                        {
                            source: 'scene-1::bjork-is',
                            target: 'scene-1::one-little-independent',
                            value: 1,
                            weight: 0.7,
                            forwardContext: 'released seminal solo albums on',
                            inverseContext: 'championed the iconoclastic vision of',
                        },
                        {
                            source: 'scene-1::bjork-is',
                            target: 'scene-1::art-pop',
                            value: 1,
                            weight: 0.8,
                        },
                    ],
                };

                const detailsCache = new Map<string, NodeDetails>([
                    ['radiohead-gb', {
                        summary: 'British experimental rock band.',
                        details: { artist: 'Radiohead', genre: 'Art Rock', style: 'Experimental', origin: 'United Kingdom', founded: '1985' },
                        links: [],
                        sonicDna: { aggression: 3, atmosphere: 9, melody: 8, experimentation: 9, electronic: 7, drive: 6 },
                    }],
                    ['bjork-is', {
                        summary: 'Icelandic avant-pop innovator.',
                        details: { artist: 'Björk', genre: 'Art Pop', style: 'Avant-Garde', origin: 'Iceland', founded: '1992' },
                        links: [],
                        recommendationReason: 'Björk fused avant-garde electronic beats with lush chamber pop.',
                        sonicDna: { aggression: 2, atmosphere: 9, melody: 8, experimentation: 9, electronic: 8, drive: 6 },
                    }],
                ]);

                const scenes: ProjectScene[] = [
                    {
                        sceneId: 'scene-1',
                        sceneIndex: 0,
                        title: 'Radiohead',
                        seedArtists: 'Radiohead',
                        seedIds: ['radiohead-gb'],
                        discoveryFilters: {},
                        graphData,
                        synthesisRationale: 'Scene 1 explores British art rock and avant-pop peers.',
                        artistSnippets: {
                            'radiohead-gb': 'Anchored art-rock experimentation across the 90s.',
                            'bjork-is': 'Bent electronics and strings into fearless art pop.',
                            'one-little-independent': 'Home for fiercely independent UK and Icelandic visionaries.',
                        },
                        centerOffset: { x: 1000, y: 1000 },
                        status: 'completed',
                        updatedAt: 1,
                    },
                ];

                // Card uses un-namespaced canonical ID (matching buildCanonicalDeduplicatedNodesFromScenes)
                const cardRadiohead = { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', label: 'Radiohead', isSeed: true } as Node;
                const answer = await actualGemini.streamLocalHeuristicChat(
                    cardRadiohead,
                    'What is the connection to Björk?',
                    detailsCache,
                    graphData,
                    vi.fn(),
                    { scenes, seedArtists: ['Radiohead'], projectName: 'Radiohead + Madball' }
                );

                expect(answer).toContain('shared avant pop aesthetics with Björk');
                expect(answer).toContain('pushed sonic boundaries in pop alongside Radiohead');
                expect(answer).toContain('close scene peers');
                expect(answer).toContain('near sonic twins');
                expect(answer).not.toContain('Lineage:');
                expect(answer).not.toContain('(1 hop)');
                expect(answer).not.toContain('/5');
                expect(answer).not.toContain('Within our data graph');
                expect(answer).not.toContain('\u2014');

                const cardBjork = { id: 'bjork-is', canonicalId: 'bjork-is', type: 'artist', group: 1, label: 'Björk' } as Node;
                const bjorkCircleFallback = await actualGemini.streamLocalHeuristicChat(
                    cardBjork,
                    "Who's in their Scene Circle?",
                    detailsCache,
                    graphData,
                    vi.fn(),
                    { scenes, seedArtists: ['Radiohead'] }
                );
                expect(bjorkCircleFallback).toContain('Scene Circle');
                expect(bjorkCircleFallback).not.toContain('\u2014');

                // Label Q&A: contextual label hook, Tier-1 genre definition, on-map vs catalog roster (legacy fallback), zero "Key catalog releases?"
                const labelDetailsMap = new Map<string, NodeDetails>([
                    ['one-little-independent', {
                        summary: 'London-based independent label founded by Derek Birkett.',
                        details: { notableArtists: ['Björk', 'The Sugarcubes', 'Crass'], genre: 'Art Pop', origin: 'United Kingdom', founded: '1986' },
                        links: [],
                        recommendationReason: 'Championed boundary-pushing UK and Icelandic experimental pop.',
                    }],
                ]);
                const cardLabel = { id: 'one-little-independent', canonicalId: 'one-little-independent', type: 'label', group: 2, label: 'One Little Independent' } as Node;
                const labelChips = buildQaChipPlan(cardLabel, labelDetailsMap.get('one-little-independent')!, graphData, labelDetailsMap, { scenes });
                expect(labelChips.eligibleChips).toEqual([
                    'What is their legacy in the scene?',
                    'Who are their most notable artists?',
                    'What genres do they specialize in?',
                ]);
                expect(labelChips.overflowChips).toEqual([]);
                const labelRosterAns = await actualGemini.streamLocalHeuristicChat(
                    cardLabel,
                    'Who are their most notable artists?',
                    labelDetailsMap,
                    graphData,
                    vi.fn(),
                    { scenes }
                );
                expect(labelRosterAns).toContain('In this Zcene, One Little Independent is tied to Björk');
                expect(labelRosterAns).toContain('Beyond this collection, their broader catalog includes The Sugarcubes and Crass.');

                // Label Q&A with stored notableArtistNotes jumps straight to Artist: description. rows (no duplicate preamble)
                const enrichedLabelMap = new Map<string, NodeDetails>([
                    ['one-little-independent', {
                        summary: 'London-based independent label founded by Derek Birkett.',
                        details: {
                            notableArtists: ['Björk', 'The Sugarcubes', 'Crass'],
                            notableArtistNotes: {
                                bjork: 'Breakout avant-pop flagship who anchored the imprint globally.',
                                'the-sugarcubes': 'Early Icelandic signing that introduced the label to international alt-rock.',
                            },
                            genre: 'Art Pop',
                            origin: 'United Kingdom',
                            founded: '1986',
                        },
                        links: [],
                        recommendationReason: 'Championed boundary-pushing UK and Icelandic experimental pop.',
                    }],
                ]);
                const enrichedLabelRosterAns = await actualGemini.streamLocalHeuristicChat(
                    cardLabel,
                    'Who are their most notable artists?',
                    enrichedLabelMap,
                    graphData,
                    vi.fn(),
                    { scenes }
                );
                expect(enrichedLabelRosterAns.startsWith('Björk: Breakout avant-pop flagship who anchored the imprint globally.')).toBe(true);
                expect(enrichedLabelRosterAns).not.toContain('In this Zcene, One Little Independent is tied to');
                expect(enrichedLabelRosterAns).toContain('The Sugarcubes: Early Icelandic signing that introduced the label to international alt-rock.');
                expect(enrichedLabelRosterAns).toContain('Also on their broader roster: Crass.');
                expect(enrichedLabelRosterAns).not.toContain('\u2014');

                // Auto-linking highlights Björk directly on the Björk: row (not stolen by a preamble)
                const labelLinkIndex = buildQaArtistLinkIndex({
                    artistGraphNodes: graphData.nodes,
                    currentNode: cardLabel,
                });
                const labelTokens = tokenizeQaMessageWithArtistLinks(enrichedLabelRosterAns, labelLinkIndex);
                expect(labelTokens[0]).toMatchObject({ type: 'artist', text: 'Björk' });
                expect(labelTokens[0].type === 'artist' ? labelTokens[0].node.id : '').toContain('bjork-is');
                expect(labelTokens[1]).toMatchObject({ type: 'text' });
                expect(labelTokens[1].text.startsWith(': Breakout avant-pop flagship')).toBe(true);

                // Extra on-map artists connected to the label outside notableArtists appear after notes under "Also in this Zcene:"
                const graphWithExtraArtist = {
                    nodes: [
                        ...graphData.nodes,
                        { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', type: 'artist' as const, group: 1, label: 'Radiohead' },
                    ],
                    links: [
                        ...graphData.links,
                        { source: 'scene-1::radiohead-gb', target: 'scene-1::one-little-independent', value: 1, weight: 0.7 },
                    ],
                };
                const enrichedWithExtraOnMap = await actualGemini.streamLocalHeuristicChat(
                    cardLabel,
                    'Who are their most notable artists?',
                    enrichedLabelMap,
                    graphWithExtraArtist,
                    vi.fn(),
                    { scenes }
                );
                expect(enrichedWithExtraOnMap.startsWith('Björk: Breakout avant-pop flagship')).toBe(true);
                expect(enrichedWithExtraOnMap).toContain('Also in this Zcene: Radiohead.');
                expect(enrichedWithExtraOnMap).toContain('Also on their broader roster: Crass.');
                expect(enrichedWithExtraOnMap.indexOf('Björk:')).toBeLessThan(enrichedWithExtraOnMap.indexOf('Also in this Zcene: Radiohead.'));
            }, 15000);

            it('traces 1-bridge (3-scene) and 2-bridge (5-scene) stepping-stone paths cleanly', () => {
                const makeArtist = (sceneId: string, canon: string, label: string, isSeed = false): Node => ({
                    id: `${sceneId}::${canon}`,
                    canonicalId: canon,
                    sceneId,
                    type: 'artist',
                    group: 1,
                    label,
                    isSeed,
                    isSceneSeed: isSeed,
                });

                const s1Nodes = [makeArtist('scene-1', 'radiohead-gb', 'Radiohead', true), makeArtist('scene-1', 'bjork-is', 'Björk')];
                const s2Nodes = [makeArtist('scene-2', 'radiohead-gb', 'Radiohead', true), makeArtist('scene-2', 'fugazi-us', 'Fugazi'), makeArtist('scene-2', 'madball-us', 'Madball', true)];
                const s3Nodes = [makeArtist('scene-3', 'madball-us', 'Madball', true), makeArtist('scene-3', 'agnostic-front-us', 'Agnostic Front')];
                const s4Nodes = [makeArtist('scene-4', 'madball-us', 'Madball', true), makeArtist('scene-4', 'bad-brains-us', 'Bad Brains'), makeArtist('scene-4', 'miles-davis-us', 'Miles Davis', true)];
                const s5Nodes = [makeArtist('scene-5', 'miles-davis-us', 'Miles Davis', true)];

                const fiveScenes: ProjectScene[] = [
                    { sceneId: 'scene-1', sceneIndex: 0, title: 'Radiohead', seedArtists: 'Radiohead', seedIds: ['radiohead-gb'], discoveryFilters: {}, graphData: { nodes: s1Nodes, links: [] }, synthesisRationale: 'S1', artistSnippets: {}, centerOffset: { x: 1000, y: 1000 }, status: 'completed', updatedAt: 1 },
                    { sceneId: 'scene-2', sceneIndex: 1, title: 'Radiohead + Madball', curatedSceneName: 'Bridge One', seedArtists: 'Radiohead::Madball', seedIds: ['radiohead-gb', 'madball-us'], discoveryFilters: {}, graphData: { nodes: s2Nodes, links: [] }, synthesisRationale: 'S2', artistSnippets: {}, centerOffset: { x: 2050, y: 1000 }, status: 'completed', updatedAt: 1 },
                    { sceneId: 'scene-3', sceneIndex: 2, title: 'Madball', seedArtists: 'Madball', seedIds: ['madball-us'], discoveryFilters: {}, graphData: { nodes: s3Nodes, links: [] }, synthesisRationale: 'S3', artistSnippets: {}, centerOffset: { x: 3100, y: 1000 }, status: 'completed', updatedAt: 1 },
                    { sceneId: 'scene-4', sceneIndex: 3, title: 'Madball + Miles Davis', curatedSceneName: 'Bridge Two', seedArtists: 'Madball::Miles Davis', seedIds: ['madball-us', 'miles-davis-us'], discoveryFilters: {}, graphData: { nodes: s4Nodes, links: [] }, synthesisRationale: 'S4', artistSnippets: {}, centerOffset: { x: 4150, y: 1000 }, status: 'completed', updatedAt: 1 },
                    { sceneId: 'scene-5', sceneIndex: 4, title: 'Miles Davis', seedArtists: 'Miles Davis', seedIds: ['miles-davis-us'], discoveryFilters: {}, graphData: { nodes: s5Nodes, links: [] }, synthesisRationale: 'S5', artistSnippets: {}, centerOffset: { x: 5200, y: 1000 }, status: 'completed', updatedAt: 1 },
                ];

                const compositeGraph = {
                    nodes: [...s1Nodes, ...s2Nodes, ...s3Nodes, ...s4Nodes, ...s5Nodes],
                    links: [
                        { source: 'scene-1::bjork-is', target: 'scene-1::radiohead-gb', value: 1, weight: 0.8, forwardContext: 'shared art-pop vision with' },
                        { source: 'scene-2::radiohead-gb', target: 'scene-2::fugazi-us', value: 1, weight: 0.7, forwardContext: 'drew DIY ethics from' },
                        { source: 'scene-2::fugazi-us', target: 'scene-2::madball-us', value: 1, weight: 0.75, forwardContext: 'shared East Coast hardcore roots with' },
                        { source: 'scene-4::madball-us', target: 'scene-4::bad-brains-us', value: 1, weight: 0.85, forwardContext: 'inherited speed and crossover drive from' },
                        { source: 'scene-4::bad-brains-us', target: 'scene-4::miles-davis-us', value: 1, weight: 0.65, forwardContext: 'channeled electric jazz fusion spirit alongside' },
                    ],
                };
                const crossSceneLinks = [
                    { id: 'id-rh', sourceSceneId: 'scene-1', targetSceneId: 'scene-2', sourceNodeId: 'scene-1::radiohead-gb', targetNodeId: 'scene-2::radiohead-gb', sourceCanonicalId: 'radiohead-gb', targetCanonicalId: 'radiohead-gb', bridgeType: 'identity' as const, forwardContext: 'anchors', inverseContext: 'anchors', weight: 1 },
                    { id: 'id-mb', sourceSceneId: 'scene-2', targetSceneId: 'scene-4', sourceNodeId: 'scene-2::madball-us', targetNodeId: 'scene-4::madball-us', sourceCanonicalId: 'madball-us', targetCanonicalId: 'madball-us', bridgeType: 'identity' as const, forwardContext: 'anchors', inverseContext: 'anchors', weight: 1 },
                    { id: 'id-md', sourceSceneId: 'scene-4', targetSceneId: 'scene-5', sourceNodeId: 'scene-4::miles-davis-us', targetNodeId: 'scene-5::miles-davis-us', sourceCanonicalId: 'miles-davis-us', targetCanonicalId: 'miles-davis-us', bridgeType: 'identity' as const, forwardContext: 'anchors', inverseContext: 'anchors', weight: 1 },
                ];

                // 1-Bridge path: Bjork -> Radiohead -> Fugazi (Bridge One) -> Madball
                const oneBridgePath = computeSteppingStonePath('bjork-is', 'madball-us', compositeGraph, crossSceneLinks, fiveScenes.slice(0, 3));
                expect(oneBridgePath.hops).toBe(3);
                expect(oneBridgePath.steps.map((s) => s.toName)).toEqual(['Radiohead', 'Fugazi', 'Madball']);
                expect(oneBridgePath.bridgeSceneNames).toContain('Bridge One');

                // 2-Bridge path across all 5 scenes: Bjork -> ... -> Miles Davis
                const twoBridgePath = computeSteppingStonePath('bjork-is', 'miles-davis-us', compositeGraph, crossSceneLinks, fiveScenes);
                expect(twoBridgePath.hops).toBe(5);
                expect(twoBridgePath.steps.map((s) => s.toName)).toEqual(['Radiohead', 'Fugazi', 'Madball', 'Bad Brains', 'Miles Davis']);
                expect(twoBridgePath.bridgeSceneNames).toEqual(['Bridge One', 'Bridge Two']);
            });

            it('balances 1-scene sole-root chips, promotes Bridge chip on multi-scene cards, resets state on card switch, and groups Artist-only dropdown', () => {
                const s1Root = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', type: 'artist', label: 'Radiohead', isSeed: true, isSceneSeed: true } as Node;
                const s1Peer = { id: 'scene-1::bjork-is', canonicalId: 'bjork-is', sceneId: 'scene-1', type: 'artist', label: 'Björk' } as Node;
                const soleDetails: NodeDetails = {
                    summary: 'British art rock.',
                    details: { artist: 'Radiohead', genre: 'Art Rock', origin: 'UK', founded: '1985' },
                    links: [],
                };

                // 1-scene sole root (no notableArtists): 2 pills, 0 overflow, no fold
                const solePlan = buildQaChipPlan(
                    { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead', isSeed: true },
                    soleDetails,
                    { nodes: [s1Root, s1Peer], links: [] },
                    new Map(),
                    {
                        scenes: [{ sceneId: 'scene-1', sceneIndex: 0, title: 'Radiohead', seedArtists: 'Radiohead', seedIds: ['radiohead-gb'], discoveryFilters: {}, graphData: { nodes: [s1Root, s1Peer], links: [] }, synthesisRationale: 'S1', artistSnippets: {}, centerOffset: { x: 1000, y: 1000 }, status: 'completed', updatedAt: 1 }],
                        seedArtists: ['Radiohead'],
                    }
                );
                expect(solePlan.visibleChips).toEqual([
                    'What sound do they have?',
                    'Their role here?',
                ]);
                expect(solePlan.overflowChips).toEqual([]);

                // 1-scene sole root WITH notableArtists shows "Who's in their Scene Circle?" directly (no fold)
                const soleWithCirclePlan = buildQaChipPlan(
                    { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead', isSeed: true },
                    { ...soleDetails, details: { ...soleDetails.details, notableArtists: ['Björk', 'Radiohead'] } },
                    { nodes: [s1Root, s1Peer], links: [] },
                    new Map(),
                    {
                        scenes: [{ sceneId: 'scene-1', sceneIndex: 0, title: 'Radiohead', seedArtists: 'Radiohead', seedIds: ['radiohead-gb'], discoveryFilters: {}, graphData: { nodes: [s1Root, s1Peer], links: [] }, synthesisRationale: 'S1', artistSnippets: {}, centerOffset: { x: 1000, y: 1000 }, status: 'completed', updatedAt: 1 }],
                        seedArtists: ['Radiohead'],
                    }
                );
                expect(soleWithCirclePlan.eligibleChips).toEqual([
                    'What sound do they have?',
                    'Their role here?',
                    "Who's in their Scene Circle?",
                ]);
                expect(soleWithCirclePlan.overflowChips).toEqual([]);

                // Multi-scene Bridge artist with Scene Circle shows all 5 pills directly (0 overflow, no fold)
                const s2Fugazi = { id: 'scene-2::fugazi-us', canonicalId: 'fugazi-us', sceneId: 'scene-2', type: 'artist', label: 'Fugazi' } as Node;
                const s2Madball = { id: 'scene-2::madball-us', canonicalId: 'madball-us', sceneId: 'scene-2', type: 'artist', label: 'Madball', isSeed: true, isSceneSeed: true } as Node;
                const s3Madball = { id: 'scene-3::madball-us', canonicalId: 'madball-us', sceneId: 'scene-3', type: 'artist', label: 'Madball', isSeed: true, isSceneSeed: true } as Node;
                const multiScenes: ProjectScene[] = [
                    { sceneId: 'scene-1', sceneIndex: 0, title: 'Radiohead', seedArtists: 'Radiohead', seedIds: ['radiohead-gb'], discoveryFilters: {}, graphData: { nodes: [s1Root, s1Peer], links: [] }, synthesisRationale: 'S1', artistSnippets: {}, centerOffset: { x: 1000, y: 1000 }, status: 'completed', updatedAt: 1 },
                    { sceneId: 'scene-2', sceneIndex: 1, title: 'Bridge', seedArtists: 'Radiohead::Madball', seedIds: ['radiohead-gb', 'madball-us'], discoveryFilters: {}, graphData: { nodes: [s1Root, s2Fugazi, s2Madball], links: [] }, synthesisRationale: 'S2', artistSnippets: {}, centerOffset: { x: 2050, y: 1000 }, status: 'completed', updatedAt: 1 },
                    { sceneId: 'scene-3', sceneIndex: 2, title: 'Madball', seedArtists: 'Madball', seedIds: ['madball-us'], discoveryFilters: {}, graphData: { nodes: [s3Madball], links: [] }, synthesisRationale: 'S3', artistSnippets: {}, centerOffset: { x: 3100, y: 1000 }, status: 'completed', updatedAt: 1 },
                ];
                const multiGraph = {
                    nodes: [s1Root, s1Peer, s2Fugazi, s2Madball, s3Madball],
                    links: [
                        { source: 'scene-1::radiohead-gb', target: 'scene-1::bjork-is', value: 1, weight: 0.8 },
                        { source: 'scene-2::fugazi-us', target: 'scene-2::madball-us', value: 1, weight: 0.7 },
                    ],
                };
                const multiPlan = buildQaChipPlan(
                    { id: 'fugazi-us', canonicalId: 'fugazi-us', type: 'artist', group: 1, label: 'Fugazi' },
                    { summary: 'DC post-hardcore.', details: { artist: 'Fugazi', genre: 'Post-Hardcore', style: 'DIY', origin: 'USA', founded: '1987', notableArtists: ['Jawbox', 'Unwound'] }, links: [] },
                    multiGraph,
                    new Map(),
                    {
                        scenes: multiScenes,
                        seedArtists: ['Radiohead', 'Madball'],
                        userTaste: [{ id: 'm1', name: 'DIY Punk', color: 'purple', isActive: true, favoriteGenre: 'Post-Hardcore', style: '', favoriteOrigin: '', eraMin: null, eraMax: null }],
                    }
                );
                expect(multiPlan.visibleChips).toEqual([
                    'How do they bridge the scenes?',
                    'Gravity vs. roots?',
                    'What sound do they have?',
                    'Their role here?',
                    "Who's in their Scene Circle?",
                ]);
                expect(multiPlan.overflowChips).toEqual([]);

                // Grouped Artist dropdown vs empty on Label
                const groups = buildConnectionDropdownGroups(
                    { id: 'fugazi-us', canonicalId: 'fugazi-us', type: 'artist', group: 1, label: 'Fugazi' },
                    multiGraph,
                    multiScenes
                );
                expect(groups.map((g) => g.label)).toEqual(['Direct Connections', 'Project Roots', 'Across Other Scenes']);
                expect(groups[0].peers).toContain('Madball');
                expect(groups[1].peers).toContain('Radiohead');
                expect(groups[2].peers).toContain('Björk');
                expect(buildConnectionDropdownGroups({ id: 'dischord', type: 'label', group: 2, label: 'Dischord' }, multiGraph, multiScenes)).toEqual([]);

                // UI renders all 5 Artist pills directly with zero Show more / Show less fold button
                const { rerender } = render(
                    <NodeDetailsCard
                        node={{ id: 'fugazi-us', canonicalId: 'fugazi-us', type: 'artist', group: 1, label: 'Fugazi' }}
                        details={{ summary: 'DC post-hardcore.', details: { artist: 'Fugazi', genre: 'Post-Hardcore', style: 'DIY', origin: 'USA', founded: '1987', notableArtists: ['Jawbox', 'Unwound'] }, links: [] }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={multiGraph}
                        libraryArtists={[]}
                        seedArtists={['Radiohead', 'Madball']}
                        scenes={multiScenes}
                        onAddArtist={vi.fn()}
                        isSmallScreen={true}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={[]}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                        userTaste={[{ id: 'm1', name: 'DIY Punk', color: 'purple', isActive: true, favoriteGenre: 'Post-Hardcore', style: '', favoriteOrigin: '', eraMin: null, eraMax: null }]}
                    />
                );

                expect(screen.getByText("Who's in their Scene Circle?")).toBeInTheDocument();
                expect(screen.queryByTestId('qa-chips-toggle')).not.toBeInTheDocument();

                // Label card displays "Released Artists" (not "Released Artists / Scene Circle") and renders no fold toggle
                rerender(
                    <NodeDetailsCard
                        node={{ id: 'dischord', canonicalId: 'dischord', type: 'label', group: 2, label: 'Dischord' }}
                        details={{ summary: 'DC indie label.', details: { artist: 'Dischord', genre: 'Post-Hardcore', origin: 'USA', founded: '1980', notableArtists: ['Fugazi'] }, links: [] }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={multiGraph}
                        libraryArtists={[]}
                        seedArtists={['Radiohead', 'Madball']}
                        scenes={multiScenes}
                        onAddArtist={vi.fn()}
                        isSmallScreen={true}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={[]}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                    />
                );
                expect(screen.getByText('Released Artists')).toBeInTheDocument();
                expect(screen.queryByText('Released Artists / Scene Circle')).not.toBeInTheDocument();
                expect(screen.queryByTestId('qa-chips-toggle')).not.toBeInTheDocument();
                expect(screen.queryByText('When were they founded and where?')).not.toBeInTheDocument();
                expect(screen.getByText('Who are their most notable artists?')).toBeInTheDocument();
            });

            it('builds a bounded 5-scene Deep Web Project Brief fixing Record Label bug and isolating Instant turns from live history', async () => {
                const s1Bjork = { id: 'scene-1::bjork-is', canonicalId: 'bjork-is', sceneId: 'scene-1', type: 'artist', label: 'Björk' } as Node;
                const s1Label = { id: 'scene-1::one-little-independent', canonicalId: 'one-little-independent', sceneId: 'scene-1', type: 'label', label: 'One Little Independent' } as Node;
                const makeScene = (idx: number, seed: string): ProjectScene => ({
                    sceneId: `scene-${idx + 1}`,
                    sceneIndex: idx,
                    title: seed,
                    seedArtists: seed,
                    seedIds: seed.split('::').map((s) => s.trim().toLowerCase().replace(/\s+/g, '-')),
                    discoveryFilters: {},
                    graphData: {
                        nodes: [
                            ...(idx === 0 ? [s1Bjork, s1Label] : []),
                            ...Array.from({ length: 28 }, (_, j) => ({
                                id: `scene-${idx + 1}::artist-${idx}-${j}`,
                                canonicalId: `artist-${idx}-${j}`,
                                sceneId: `scene-${idx + 1}`,
                                type: 'artist' as const,
                                group: 1,
                                label: `Artist ${idx}-${j}`,
                            })),
                        ],
                        links: idx === 0 ? [{ source: 'scene-1::bjork-is', target: 'scene-1::one-little-independent', value: 1, weight: 0.7 }] : [],
                    },
                    synthesisRationale: `Scene ${idx + 1} editorial narrative.`,
                    artistSnippets: idx === 0 ? { 'bjork-is': 'Fused electronics and strings.', 'one-little-independent': 'Fiercely independent art-pop imprint.' } : {},
                    centerOffset: { x: 1000 + idx * 1050, y: 1000 },
                    status: 'completed',
                    updatedAt: 1,
                });

                const fiveScenes = [
                    makeScene(0, 'Radiohead'),
                    makeScene(1, 'Radiohead::Madball'),
                    makeScene(2, 'Madball'),
                    makeScene(3, 'Madball::Miles Davis'),
                    makeScene(4, 'Miles Davis'),
                ];
                const fullGraph = {
                    nodes: fiveScenes.flatMap((s) => s.graphData.nodes),
                    links: fiveScenes.flatMap((s) => s.graphData.links),
                };
                const detailsCache = new Map<string, NodeDetails>([
                    ['bjork-is', {
                        summary: 'Icelandic avant-pop innovator.',
                        details: { artist: 'Björk', genre: 'Art Pop', style: 'Avant-Garde', origin: 'Iceland', founded: '1992' },
                        links: [],
                        sonicDna: { aggression: 2, atmosphere: 9, melody: 8, experimentation: 9, electronic: 8, drive: 6 },
                    }],
                ]);

                const ctx = buildQaEntityContext(
                    { id: 'bjork-is', canonicalId: 'bjork-is', type: 'artist', group: 1, label: 'Björk' },
                    detailsCache,
                    fullGraph,
                    {
                        scenes: fiveScenes,
                        overarchingRationale: 'Five scenes connecting art rock, NYHC, and electric jazz.',
                        projectName: 'Grand 5-Scene Map',
                        activeSceneId: 'scene-1',
                        userTaste: [{ id: 'm1', name: 'Art Pop', color: 'teal', isActive: true, favoriteGenre: 'Art Pop', style: '', favoriteOrigin: '', eraMin: null, eraMax: null }],
                    }
                );
                const brief = buildDeepWebProjectBrief(ctx);

                expect(brief.length).toBeLessThanOrEqual(5400);
                expect(brief).toContain('Connected Labels: One Little Independent');
                expect(brief).not.toContain('Record Label: Björk');
                expect(brief).toContain('Scene 1:');
                expect(brief).toContain('Scene 5:');
                expect(brief).toContain('[BRIDGE SCENE]');
                expect(brief).toContain('[USER MARKERS]');
                expect(brief).not.toContain('\u2014');

                // History isolation: drops Instant (both tagged & legacy) and keeps live messages
                const filtered = filterLiveChatHistory([
                    { role: 'user', text: 'What sound do they have?', mode: 'instant' },
                    { role: 'model', text: 'Instant sound answer.', mode: 'instant' },
                    { role: 'user', text: 'What is the connection to Madball?' }, // legacy untagged
                    { role: 'model', text: 'Legacy instant connection.' },
                    { role: 'user', text: 'Who produced Homogenic?' },
                    { role: 'model', text: 'Mark Bell and Howie B.' },
                ]);
                expect(filtered).toEqual([
                    { role: 'user', text: 'Who produced Homogenic?', timestamp: undefined },
                    { role: 'model', text: 'Mark Bell and Howie B.', timestamp: undefined },
                ]);

                // DetailsPanel -> streamNodeChat forwards scenes + overarchingRationale + filtered live history
                (streamNodeChat as any).mockClear();
                (streamNodeChat as any).mockImplementation(async (_n: any, _h: any, _m: any, _g: any, onChunk: (t: string) => void) => {
                    onChunk('Live reply');
                    return 'Live reply';
                });

                render(
                    <DetailsPanel
                        selectedNode={{ id: 'bjork-is', canonicalId: 'bjork-is', type: 'artist', label: 'Björk' }}
                        activeNodes={[{ id: 'bjork-is', canonicalId: 'bjork-is', type: 'artist', label: 'Björk' }]}
                        detailsCache={detailsCache}
                        loadingNodeIds={new Set()}
                        onTogglePinNode={vi.fn()}
                        pinnedNodes={new Set()}
                        onRefreshNode={vi.fn()}
                        error={null}
                        systemError={null}
                        graphData={fullGraph}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        onAddArtist={vi.fn()}
                        isCollapsed={false}
                        onToggleCollapse={vi.fn()}
                        isSmallScreen={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        isGlobalLoading={false}
                        onCancelGlobalLoading={vi.fn()}
                        unreadCount={0}
                        isActive={true}
                        isMagazineViewOpen={false}
                        onMagazineViewToggle={vi.fn()}
                        chatHistories={new Map()}
                        onUpdateChatHistories={vi.fn()}
                        onAddToStack={vi.fn()}
                        scenes={fiveScenes}
                        activeSceneId="scene-1"
                        overarchingRationale="Five scenes thesis."
                        activeDeepWebSession={{ sessionId: 'dw-1', remainingMessages: 3 }}
                    />
                );

                fireEvent.click(screen.getByText('Deep Web'));
                fireEvent.change(screen.getByPlaceholderText('Ask Deep Web about Björk...'), { target: { value: 'Tell me about Homogenic' } });
                fireEvent.click(screen.getByTitle('Send'));

                await waitFor(() => {
                    expect(streamNodeChat).toHaveBeenCalledTimes(1);
                });
                const callArgs = (streamNodeChat as any).mock.calls[0];
                expect(callArgs[5].scenes).toHaveLength(5);
                expect(callArgs[5].overarchingRationale).toBe('Five scenes thesis.');
                expect(callArgs[5].activeSceneId).toBe('scene-1');
            });
        });

        describe('Pass 9.1: Instant Q&A Natural Language, Deduplication & Ephemeral Saves', () => {
            it('deduplicates 2 AM Voice snippets across Artist chips, folds opener cleanly, and eliminates Bridge Scene / genre splice artifacts', async () => {
                const actualGemini = await vi.importActual<typeof import('../services/geminiService')>('../services/geminiService');

                const s1Radiohead = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Radiohead', isSeed: true, isSceneSeed: true } as Node;
                const s1Bjork = { id: 'scene-1::bjork-is', canonicalId: 'bjork-is', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Björk' } as Node;
                const s1Genre = { id: 'scene-1::alternative-rock', canonicalId: 'alternative-rock', sceneId: 'scene-1', type: 'genre', group: 3, label: 'Alternative Rock', narrativeSnippet: 'Born from 1980s post-punk, alternative rock traded arena gloss for jagged guitars.' } as Node;
                const s2Radiohead = { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-2', type: 'artist', group: 1, label: 'Radiohead', isSeed: true, isSceneSeed: true } as Node;
                const s2CaveIn = { id: 'scene-2::cave-in-us', canonicalId: 'cave-in-us', sceneId: 'scene-2', type: 'artist', group: 1, label: 'Cave In' } as Node;
                const s2Madball = { id: 'scene-2::madball-us', canonicalId: 'madball-us', sceneId: 'scene-2', type: 'artist', group: 1, label: 'Madball', isSeed: true, isSceneSeed: true } as Node;
                const s3Madball = { id: 'scene-3::madball-us', canonicalId: 'madball-us', sceneId: 'scene-3', type: 'artist', group: 1, label: 'Madball', isSeed: true, isSceneSeed: true } as Node;

                const graphData = {
                    nodes: [s1Radiohead, s1Bjork, s1Genre, s2Radiohead, s2CaveIn, s2Madball, s3Madball],
                    links: [
                        { source: 'scene-1::radiohead-gb', target: 'scene-1::bjork-is', value: 1, weight: 0.78, forwardContext: 'shared avant-pop aesthetics with', inverseContext: 'pushed sonic boundaries alongside' },
                        { source: 'scene-1::radiohead-gb', target: 'scene-1::alternative-rock', value: 1, weight: 0.8 },
                        { source: 'scene-2::radiohead-gb', target: 'scene-2::cave-in-us', value: 1, weight: 0.35, forwardContext: 'inspired the atmospheric turn of', inverseContext: 'absorbed the spacey art-rock dynamics of', isCrossSceneBridge: true },
                        { source: 'scene-2::radiohead-gb', target: 'scene-2::madball-us', value: 1, weight: 0.18, forwardContext: 'contrasted sharply with the street hardcore of' },
                    ],
                };

                const hookText = 'Radiohead stared straight into the static on the television screen.';
                const scenes: ProjectScene[] = [
                    {
                        sceneId: 'scene-1',
                        sceneIndex: 0,
                        title: 'Radiohead',
                        curatedSceneName: 'Alternative Rock',
                        seedArtists: 'Radiohead',
                        seedIds: ['radiohead-gb'],
                        discoveryFilters: {},
                        graphData: { nodes: [s1Radiohead, s1Bjork, s1Genre], links: [graphData.links[0], graphData.links[1]] },
                        synthesisRationale: 'Scene 1 explores Alternative Rock.',
                        artistSnippets: { 'radiohead-gb': hookText },
                        centerOffset: { x: 1000, y: 1000 },
                        status: 'completed',
                        updatedAt: 1,
                    },
                    {
                        sceneId: 'scene-2',
                        sceneIndex: 1,
                        title: 'Radiohead + Madball',
                        seedArtists: 'Radiohead::Madball',
                        seedIds: ['radiohead-gb', 'madball-us'],
                        discoveryFilters: {},
                        graphData: { nodes: [s2Radiohead, s2CaveIn, s2Madball], links: [graphData.links[2], graphData.links[3]] },
                        synthesisRationale: 'Bridge Scene connecting both worlds.',
                        artistSnippets: { 'radiohead-gb': hookText },
                        centerOffset: { x: 2050, y: 1000 },
                        status: 'completed',
                        updatedAt: 1,
                    },
                    {
                        sceneId: 'scene-3',
                        sceneIndex: 2,
                        title: 'Madball',
                        curatedSceneName: 'Hardcore Punk',
                        seedArtists: 'Madball',
                        seedIds: ['madball-us'],
                        discoveryFilters: {},
                        graphData: { nodes: [s3Madball], links: [] },
                        synthesisRationale: 'Scene 3 explores NYHC.',
                        artistSnippets: {},
                        centerOffset: { x: 3100, y: 1000 },
                        status: 'completed',
                        updatedAt: 1,
                    },
                ];

                const detailsCache = new Map<string, NodeDetails>([
                    ['radiohead-gb', {
                        summary: 'British art rock band.',
                        details: { artist: 'Radiohead', genre: 'Alternative Rock', style: 'Experimental', origin: 'Abingdon, United Kingdom', founded: '1985' },
                        links: [],
                        sonicDna: { aggression: 3, atmosphere: 9, melody: 8, experimentation: 9, electronic: 7, drive: 6 },
                    }],
                    ['madball-us', {
                        summary: 'New York hardcore pioneers.',
                        details: { artist: 'Madball', genre: 'Hardcore', style: 'Aggressive', origin: 'New York, USA', founded: '1988' },
                        links: [],
                        sonicDna: { aggression: 9, atmosphere: 2, melody: 3, experimentation: 2, electronic: 1, drive: 9 },
                    }],
                ]);

                const cardRadiohead = { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead', narrativeSnippet: hookText, isSeed: true } as Node;

                const bridgeAns = await actualGemini.streamLocalHeuristicChat(cardRadiohead, 'How do they bridge the scenes?', detailsCache, graphData, vi.fn(), { scenes, seedArtists: ['Radiohead', 'Madball'] });
                const soundAns = await actualGemini.streamLocalHeuristicChat(cardRadiohead, 'What sound do they have?', detailsCache, graphData, vi.fn(), { scenes, seedArtists: ['Radiohead', 'Madball'] });
                const roleAns = await actualGemini.streamLocalHeuristicChat(cardRadiohead, 'Their role here?', detailsCache, graphData, vi.fn(), { scenes, seedArtists: ['Radiohead', 'Madball'] });

                // Strict snippet ownership: ONLY "Their role here?" carries the 2 AM Voice snippet
                expect(bridgeAns).not.toContain('stared straight into the static');
                expect(soundAns).not.toContain('stared straight into the static');
                expect(roleAns).toContain('As a Root Artist anchoring Alternative Rock, Radiohead stared straight into the static on the television screen.');
                expect(roleAns).not.toContain('Root Artist. Radiohead');

                // No Bridge Scene (Bridge Scene) duplication & curated scene name preferred
                expect(bridgeAns).toContain('Alternative Rock');
                expect(bridgeAns).toContain('the Bridge Scene');
                expect(bridgeAns).not.toContain('Bridge Scene (Bridge Scene)');

                // What sound do they have?: standalone Tier-1 genre sentence, zero "is defined by", zero /10 fractions
                expect(soundAns).toContain('Radiohead works in experimental Alternative Rock.');
                expect(soundAns).toContain('Born from 1980s post-punk, alternative rock traded arena gloss for jagged guitars.');
                expect(soundAns).not.toContain('is defined by');
                expect(soundAns).not.toContain('/10');

                // Gravity vs Root: full natural sentences, zero telemetry artifacts
                const gravAns = await actualGemini.streamLocalHeuristicChat(cardRadiohead, 'How close are they to Madball?', detailsCache, graphData, vi.fn(), { scenes, seedArtists: ['Radiohead', 'Madball'] });
                expect(gravAns).toContain('Radiohead sits at the far edge of Madball\'s lineage.');
                expect(gravAns).toContain('opposite ends of the sonic spectrum');
                expect(gravAns).not.toContain('vs. ');
                expect(gravAns).not.toContain('(1 hop)');
                expect(gravAns).not.toContain('/5');
                expect(gravAns).not.toContain('(9 vs.');
            }, 15000);

            it("formats Scene Circle (stored notes, fallback, auto-link), legacy Label chips, and strips legacy prompts", async () => {
                const actualGemini = await vi.importActual<typeof import('../services/geminiService')>('../services/geminiService');

                const s1Rh = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Radiohead', isSeed: true } as Node;
                const s1Blur = { id: 'scene-1::blur-gb', canonicalId: 'blur-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Blur' } as Node;
                const s1Coldplay = { id: 'scene-1::coldplay-gb', canonicalId: 'coldplay-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Coldplay' } as Node;
                const s1Label = { id: 'scene-1::parlophone', canonicalId: 'parlophone', sceneId: 'scene-1', type: 'label', group: 2, label: 'Parlophone' } as Node;
                const s1Genre = { id: 'scene-1::alternative-rock', canonicalId: 'alternative-rock', sceneId: 'scene-1', type: 'genre', group: 3, label: 'Alternative Rock', narrativeSnippet: 'Born from 1980s post-punk, alternative rock traded arena gloss for jagged guitars.' } as Node;

                const graphData = {
                    nodes: [s1Rh, s1Blur, s1Coldplay, s1Label, s1Genre],
                    links: [
                        { source: 'scene-1::radiohead-gb', target: 'scene-1::blur-gb', value: 1, weight: 0.7, forwardContext: 'shared 1990s UK alt-rock charts with' },
                        { source: 'scene-1::radiohead-gb', target: 'scene-1::parlophone', value: 1, weight: 0.7 },
                        { source: 'scene-1::parlophone', target: 'scene-1::alternative-rock', value: 1, weight: 0.8 },
                    ],
                };

                const scenes: ProjectScene[] = [
                    {
                        sceneId: 'scene-1',
                        sceneIndex: 0,
                        title: 'Radiohead',
                        curatedSceneName: 'Alternative Rock',
                        seedArtists: 'Radiohead',
                        seedIds: ['radiohead-gb'],
                        discoveryFilters: {},
                        graphData,
                        synthesisRationale: 'Scene 1 explores British alt-rock.',
                        artistSnippets: {
                            parlophone: 'Parlophone acted as the engine for British alt-rock\'s global dominance.',
                        },
                        centerOffset: { x: 1000, y: 1000 },
                        status: 'completed',
                        updatedAt: 1,
                    },
                ];

                const detailsCache = new Map<string, NodeDetails>([
                    [
                        'radiohead-gb',
                        {
                            summary: 'British rock.',
                            members: ['Thom Yorke (Vocals)'],
                            details: {
                                artist: 'Radiohead',
                                genre: 'Alternative Rock',
                                style: 'Experimental',
                                origin: 'Abingdon, United Kingdom',
                                founded: '1985',
                                notableArtists: ['Blur', 'Thom Yorke', 'Radiohead', 'Portishead'],
                                notableArtistNotes: {
                                    blur: 'Shared 1990s Parlophone billing and British guitar-rock tension.',
                                    portishead: 'Parallel 1990s UK act blending dark mood with electronic textures.',
                                },
                            },
                            links: [],
                        },
                    ],
                    ['blur-gb', { summary: 'Britpop icons.', details: { artist: 'Blur', genre: 'Alternative Rock', origin: 'London, United Kingdom', founded: '1988' }, links: [] }],
                    ['coldplay-gb', { summary: 'British alt-rock.', details: { artist: 'Coldplay', genre: 'Alternative Rock', origin: 'London, United Kingdom', founded: '1997' }, links: [] }],
                    ['parlophone', { summary: 'Historic British label founded in 1896.', details: { genre: 'Alternative Rock', origin: 'London, United Kingdom', founded: '1896', notableArtists: ['Radiohead', 'The Beatles', 'Pet Shop Boys'] }, links: [], recommendationReason: 'Parlophone acted as the engine for British alt-rock\'s global dominance.' }],
                ]);

                const cardRh = { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead' } as Node;

                // Scene Circle with stored notes filters out self and band members
                const circleAns = await actualGemini.streamLocalHeuristicChat(cardRh, "Who's in their Scene Circle?", detailsCache, graphData, vi.fn(), { scenes });
                expect(circleAns).toContain('Blur: Shared 1990s Parlophone billing and British guitar-rock tension.');
                expect(circleAns).toContain('Portishead: Parallel 1990s UK act blending dark mood with electronic textures.');
                expect(circleAns).not.toContain('Thom Yorke');
                expect(circleAns).not.toContain('Radiohead:');
                expect(circleAns).not.toContain('\u2014');

                // Auto-linking keeps ":" intact while turning on-board peer "Blur" into a clickable Deep Cut button
                const onNodeClickSpy = vi.fn();
                render(
                    <NodeDetailsCard
                        node={cardRh}
                        details={detailsCache.get('radiohead-gb')!}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={graphData}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        scenes={scenes}
                        onAddArtist={vi.fn()}
                        isSmallScreen={false}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={onNodeClickSpy}
                        onNavigate={vi.fn()}
                        chatHistory={[{ role: 'model', text: circleAns, mode: 'instant' } as QaChatMessage]}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                    />
                );
                const blurLink = screen.getByTestId('qa-artist-link-blur-gb');
                expect(blurLink).toHaveTextContent('Blur');
                expect(blurLink.parentElement?.textContent).toContain('Blur: Shared 1990s Parlophone billing');
                fireEvent.click(blurLink);
                expect(onNodeClickSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'scene-1::blur-gb' }), true);

                // Scene Circle legacy fallback (no notableArtistNotes): uses direct edge predicate when available
                const legacyCache = new Map(detailsCache);
                legacyCache.set('radiohead-gb', {
                    summary: 'British rock.',
                    details: {
                        artist: 'Radiohead',
                        genre: 'Alternative Rock',
                        origin: 'Abingdon, United Kingdom',
                        founded: '1985',
                        notableArtists: ['Blur', 'Portishead'],
                    },
                    links: [],
                });
                const legacyEdgeCircleAns = await actualGemini.streamLocalHeuristicChat(cardRh, "Who's in their Scene Circle?", legacyCache, graphData, vi.fn(), { scenes });
                expect(legacyEdgeCircleAns).toContain('Blur: Radiohead shared 1990s UK alt-rock charts with Blur.');
                expect(legacyEdgeCircleAns).toContain('Also in their circle: Portishead.');

                // Kept Label chips continue working cleanly
                const cardLabel = { id: 'parlophone', canonicalId: 'parlophone', type: 'label', group: 2, label: 'Parlophone' } as Node;
                const lblLegacy = await actualGemini.streamLocalHeuristicChat(cardLabel, 'What is their legacy in the scene?', detailsCache, graphData, vi.fn(), { scenes });
                const lblGenres = await actualGemini.streamLocalHeuristicChat(cardLabel, 'What genres do they specialize in?', detailsCache, graphData, vi.fn(), { scenes });
                expect(lblLegacy).toContain('Parlophone acted as the engine for British alt-rock\'s global dominance.');
                expect(lblLegacy).not.toContain('On this board');
                expect(lblGenres).toContain('Parlophone specializes in Alternative Rock. Born from 1980s post-punk');
                expect(lblGenres).not.toContain('Alternative Rock:');

                // Legacy untagged prompt filter excludes both new and retired Instant prompts
                const filteredLive = filterLiveChatHistory([
                    { role: 'user', text: "Who's in their Scene Circle?" },
                    { role: 'model', text: 'Blur: Shared bills.' },
                    { role: 'user', text: 'Where are they from?' },
                    { role: 'model', text: 'Abingdon, UK.' },
                    { role: 'user', text: 'Who produced OK Computer?' },
                    { role: 'model', text: 'Nigel Godrich.' },
                ]);
                expect(filteredLive).toEqual([
                    { role: 'user', text: 'Who produced OK Computer?', timestamp: undefined },
                    { role: 'model', text: 'Nigel Godrich.', timestamp: undefined },
                ]);
            }, 15000);

            it('serializePersistedChatHistories strips ephemeral Instant turns while preserving Deep Web and legacy untagged turns', () => {
                const map = new Map<string, ChatMessage[]>([
                    ['radiohead-gb', [
                        { role: 'user', text: 'What sound do they have?', mode: 'instant' } as QaChatMessage,
                        { role: 'model', text: 'Instant sound prose.', mode: 'instant' } as QaChatMessage,
                    ]],
                    ['bjork-is', [
                        { role: 'user', text: 'Where are they from?', mode: 'instant' } as QaChatMessage,
                        { role: 'model', text: 'Instant origin prose.', mode: 'instant' } as QaChatMessage,
                        { role: 'user', text: 'Who produced Homogenic?', mode: 'live' } as QaChatMessage,
                        { role: 'model', text: 'Mark Bell and Howie B.', mode: 'live' } as QaChatMessage,
                    ]],
                    ['fugazi-us', [
                        { role: 'user', text: 'Tell me about Dischord?' },
                        { role: 'model', text: 'Founded in 1980 by Ian MacKaye and Jeff Nelson.' },
                    ]],
                ]);

                const serialized = serializePersistedChatHistories(map);
                const parsed = new Map<string, QaChatMessage[]>(JSON.parse(serialized));

                expect(parsed.has('radiohead-gb')).toBe(false);
                expect(parsed.get('bjork-is')).toHaveLength(2);
                expect(parsed.get('bjork-is')?.every((m) => m.mode === 'live')).toBe(true);
                expect(parsed.get('fugazi-us')).toHaveLength(2);
            });
        });

        describe('Pass 9.2: Instant Autosave Churn Fix & Final Editorial Voice Polish', () => {
            it('inserts "were" on passive-participle predicates without mutating active or auxiliary predicates', () => {
                expect(formatSubjectPredicate('they', 'conceived as a virtual side project of', 'Blur')).toBe(
                    'they were conceived as a virtual side project of Blur'
                );
                expect(formatSubjectPredicate('PJ Harvey', 'influenced by', 'Captain Beefheart')).toBe(
                    'PJ Harvey were influenced by Captain Beefheart'
                );
                expect(formatSubjectPredicate('Gorillaz', 'rooted in', 'trip hop')).toBe(
                    'Gorillaz were rooted in trip hop'
                );

                // Active transitive predicates remain untouched
                expect(formatSubjectPredicate('Radiohead', 'inspired the atmospheric turn of', 'Cave In')).toBe(
                    'Radiohead inspired the atmospheric turn of Cave In'
                );
                expect(formatSubjectPredicate('Björk', 'influenced', 'Radiohead')).toBe(
                    'Björk influenced Radiohead'
                );

                // Auxiliary-prefixed predicates do not double "were"
                expect(formatSubjectPredicate('they', 'were signed to', 'Too Pure')).toBe(
                    'they were signed to Too Pure'
                );

                // Paired passive+passive shares single "were"; active+passive adds "were" to second
                expect(
                    formatPairedPredicates(
                        'they',
                        { predicate: 'conceived as a virtual side project of', peerName: 'Blur' },
                        { predicate: 'influenced by', peerName: 'Massive Attack' }
                    )
                ).toBe('they were conceived as a virtual side project of Blur and influenced by Massive Attack');

                expect(
                    formatPairedPredicates(
                        'they',
                        { predicate: 'toured alongside', peerName: 'Blur' },
                        { predicate: 'influenced by', peerName: 'Massive Attack' }
                    )
                ).toBe('they toured alongside Blur and were influenced by Massive Attack');

                expect(formatMarkerCriterionLabel('Founded (1991)')).toBe('founding era (1991)');
                expect(formatMarkerCriterionLabel('Origin (United Kingdom)')).toBe('origin (United Kingdom)');
                expect(formatMarkerCriterionLabel('Origin')).toBe('origin');
            });

            it('polishes Gorillaz role, PJ Harvey marker, R.E.M. low-axis sound, and Sigur Rós multi-root paragraphs cleanly', async () => {
                const actualGemini = await vi.importActual<typeof import('../services/geminiService')>('../services/geminiService');

                const s1Rh = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Radiohead', isSeed: true, isSceneSeed: true } as Node;
                const s1Gorillaz = { id: 'scene-1::gorillaz-gb', canonicalId: 'gorillaz-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Gorillaz' } as Node;
                const s1Blur = { id: 'scene-1::blur-gb', canonicalId: 'blur-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Blur' } as Node;
                const s1Massive = { id: 'scene-1::massive-attack-gb', canonicalId: 'massive-attack-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Massive Attack' } as Node;
                const s1Pj = { id: 'scene-1::pj-harvey-gb', canonicalId: 'pj-harvey-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'PJ Harvey' } as Node;
                const s1Rem = { id: 'scene-1::rem-us', canonicalId: 'rem-us', sceneId: 'scene-1', type: 'artist', group: 1, label: 'R.E.M.' } as Node;
                const s1Sigur = { id: 'scene-1::sigur-ros-is', canonicalId: 'sigur-ros-is', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Sigur Rós' } as Node;
                const s2Rh = { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-2', type: 'artist', group: 1, label: 'Radiohead', isSeed: true, isSceneSeed: true } as Node;
                const s2CaveIn = { id: 'scene-2::cave-in-us', canonicalId: 'cave-in-us', sceneId: 'scene-2', type: 'artist', group: 1, label: 'Cave In' } as Node;
                const s2Madball = { id: 'scene-2::madball-us', canonicalId: 'madball-us', sceneId: 'scene-2', type: 'artist', group: 1, label: 'Madball', isSeed: true, isSceneSeed: true } as Node;

                const graphData = {
                    nodes: [s1Rh, s1Gorillaz, s1Blur, s1Massive, s1Pj, s1Rem, s1Sigur, s2Rh, s2CaveIn, s2Madball],
                    links: [
                        { source: 'scene-1::gorillaz-gb', target: 'scene-1::blur-gb', value: 1, weight: 0.9, forwardContext: 'conceived as a virtual side project of' },
                        { source: 'scene-1::gorillaz-gb', target: 'scene-1::massive-attack-gb', value: 1, weight: 0.8, forwardContext: 'influenced by' },
                        { source: 'scene-1::sigur-ros-is', target: 'scene-1::radiohead-gb', value: 1, weight: 0.85, forwardContext: 'shared atmospheric vision with' },
                        { source: 'scene-2::radiohead-gb', target: 'scene-2::cave-in-us', value: 1, weight: 0.4, forwardContext: 'inspired the atmospheric turn of' },
                        { source: 'scene-2::cave-in-us', target: 'scene-2::madball-us', value: 1, weight: 0.4, forwardContext: 'shared hardcore roots with' },
                    ],
                };

                const scenes: ProjectScene[] = [
                    {
                        sceneId: 'scene-1',
                        sceneIndex: 0,
                        title: 'Radiohead',
                        curatedSceneName: 'Alternative Rock',
                        seedArtists: 'Radiohead',
                        seedIds: ['radiohead-gb'],
                        discoveryFilters: {},
                        graphData: { nodes: [s1Rh, s1Gorillaz, s1Blur, s1Massive, s1Pj, s1Rem, s1Sigur], links: [graphData.links[0], graphData.links[1], graphData.links[2]] },
                        synthesisRationale: 'Scene 1 explores Alternative Rock.',
                        artistSnippets: { 'gorillaz-gb': 'Gorillaz broke down the walls between alt-rock and animation.' },
                        centerOffset: { x: 1000, y: 1000 },
                        status: 'completed',
                        updatedAt: 1,
                    },
                    {
                        sceneId: 'scene-2',
                        sceneIndex: 1,
                        title: 'Radiohead + Madball',
                        seedArtists: 'Radiohead::Madball',
                        seedIds: ['radiohead-gb', 'madball-us'],
                        discoveryFilters: {},
                        graphData: { nodes: [s2Rh, s2CaveIn, s2Madball], links: [graphData.links[3], graphData.links[4]] },
                        synthesisRationale: 'Bridge Scene.',
                        artistSnippets: {},
                        centerOffset: { x: 2050, y: 1000 },
                        status: 'completed',
                        updatedAt: 1,
                    },
                ];

                const crossSceneLinks = [
                    {
                        id: 'csl-rh',
                        sourceSceneId: 'scene-1',
                        targetSceneId: 'scene-2',
                        sourceNodeId: 'scene-1::radiohead-gb',
                        targetNodeId: 'scene-2::radiohead-gb',
                        sourceCanonicalId: 'radiohead-gb',
                        targetCanonicalId: 'radiohead-gb',
                        bridgeType: 'identity' as const,
                        forwardContext: 'anchors',
                        inverseContext: 'anchors',
                        weight: 1,
                    },
                ];

                const detailsCache = new Map<string, NodeDetails>([
                    ['radiohead-gb', { summary: 'Art rock.', details: { artist: 'Radiohead', genre: 'Art Rock', origin: 'UK', founded: '1985' }, links: [], sonicDna: { aggression: 3, atmosphere: 9, melody: 8, experimentation: 9, electronic: 7, drive: 6 } }],
                    ['madball-us', { summary: 'NYHC.', details: { artist: 'Madball', genre: 'Hardcore', origin: 'USA', founded: '1988' }, links: [], sonicDna: { aggression: 9, atmosphere: 2, melody: 3, experimentation: 2, electronic: 1, drive: 9 } }],
                    ['gorillaz-gb', { summary: 'Virtual band.', details: { artist: 'Gorillaz', genre: 'Alt-Rock', origin: 'UK', founded: '1998' }, links: [] }],
                    ['pj-harvey-gb', { summary: 'English singer-songwriter.', details: { artist: 'PJ Harvey', genre: 'Indie', origin: 'UK', founded: '1991' }, links: [] }],
                    ['rem-us', { summary: 'Athens alt-rock.', details: { artist: 'R.E.M.', genre: 'Alternative Rock', origin: 'Athens, USA', founded: '1980' }, links: [], sonicDna: { aggression: 2, atmosphere: 6, melody: 9, experimentation: 5, electronic: 2, drive: 8 } }],
                    ['sigur-ros-is', { summary: 'Post-rock.', details: { artist: 'Sigur Rós', genre: 'Post-Rock', origin: 'Iceland', founded: '1994' }, links: [], sonicDna: { aggression: 2, atmosphere: 10, melody: 9, experimentation: 8, electronic: 5, drive: 4 } }],
                ]);

                // 1. Gorillaz "Their role here?": "Within that circle, they were conceived as..." & no repeated "Inside"
                const gorillazRole = await actualGemini.streamLocalHeuristicChat(
                    { id: 'gorillaz-gb', canonicalId: 'gorillaz-gb', type: 'artist', group: 1, label: 'Gorillaz' },
                    'Their role here?',
                    detailsCache,
                    graphData,
                    vi.fn(),
                    { scenes }
                );
                expect(gorillazRole).toContain('Inside Alternative Rock, Gorillaz broke down the walls');
                expect(gorillazRole).toContain('Within that circle, they were conceived as a virtual side project of Blur and influenced by Massive Attack.');
                expect(gorillazRole).not.toContain('Inside their home scene');

                // 2. R.E.M. "What sound do they have?": natural low-axis phrasing
                const remSound = await actualGemini.streamLocalHeuristicChat(
                    { id: 'rem-us', canonicalId: 'rem-us', type: 'artist', group: 1, label: 'R.E.M.' },
                    'What sound do they have?',
                    detailsCache,
                    graphData,
                    vi.fn(),
                    { scenes }
                );
                expect(remSound).toContain('while keeping aggression low and electronics minimal.');
                expect(remSound).not.toContain('keeping minimal aggression');
                expect(remSound).not.toContain('keeping organic acoustic instrumentation');

                // 4. Sigur Rós "Gravity vs. roots?": paragraph breaks, no "Sonically, ... sonic ...", varied openers
                const sigurGrav = await actualGemini.streamLocalHeuristicChat(
                    { id: 'sigur-ros-is', canonicalId: 'sigur-ros-is', type: 'artist', group: 1, label: 'Sigur Rós' },
                    'Gravity vs. roots?',
                    detailsCache,
                    graphData,
                    vi.fn(),
                    { scenes, seedArtists: ['Radiohead', 'Madball'], crossSceneLinks }
                );
                const paras = sigurGrav.split('\n\n');
                expect(paras.length).toBe(2);
                expect(paras[0]).toContain("Sigur Rós sits inside Radiohead's inner lineage circle. They share a closely matched sound, anchored by atmosphere and melody.");
                expect(paras[1]).toContain('Sigur Rós links to Madball in three steps');
                expect(paras[1]).toContain("They sit at the far edge of Madball's lineage. The two occupy opposite ends of the sonic spectrum");
                expect(sigurGrav).not.toContain('Sonically, they are near sonic twins');
                expect(sigurGrav).not.toContain('Sonically, they share');

                // polishInstantProse preserves double-newline paragraph breaks
                expect(polishInstantProse('First paragraph  with spaces.\n\nSecond **paragraph**..')).toBe(
                    'First paragraph with spaces.\n\nSecond paragraph.'
                );
            }, 15000);

            it('renders Q&A chat bubbles with whitespace-pre-line and keeps serializePersistedChatHistories strictly identical across streamed Instant chunks', () => {
                // UI check: whitespace-pre-line preserves \n\n paragraph breaks
                const mockHistory: ChatMessage[] = [
                    { role: 'model', text: 'Para one.\n\nPara two.', mode: 'instant' } as QaChatMessage,
                ];
                render(
                    <NodeDetailsCard
                        node={{ id: 'sigur-ros-is', canonicalId: 'sigur-ros-is', type: 'artist', label: 'Sigur Rós' }}
                        details={{ summary: 'Post-rock.', details: { artist: 'Sigur Rós' }, links: [] }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{ nodes: [], links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        onAddArtist={vi.fn()}
                        isSmallScreen={false}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={mockHistory}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                    />
                );
                const bubble = screen.getByText((content) => content.includes('Para one.') && content.includes('Para two.'));
                expect(bubble.className).toContain('whitespace-pre-line');

                // Ephemeral chunk stability check: 0 changes in persisted JSON during word-by-word Instant streaming
                const chunk0 = new Map<string, ChatMessage[]>([
                    ['bjork-is', [{ role: 'user', text: 'Who produced Homogenic?', mode: 'live' } as QaChatMessage]],
                    ['sigur-ros-is', [{ role: 'user', text: 'Gravity vs. roots?', mode: 'instant' } as QaChatMessage]],
                ]);
                const chunk1 = new Map(chunk0);
                chunk1.set('sigur-ros-is', [
                    { role: 'user', text: 'Gravity vs. roots?', mode: 'instant' } as QaChatMessage,
                    { role: 'model', text: 'Sigur Rós sits', mode: 'instant' } as QaChatMessage,
                ]);
                const chunk2 = new Map(chunk0);
                chunk2.set('sigur-ros-is', [
                    { role: 'user', text: 'Gravity vs. roots?', mode: 'instant' } as QaChatMessage,
                    { role: 'model', text: 'Sigur Rós sits inside Radiohead\'s inner lineage circle.', mode: 'instant' } as QaChatMessage,
                ]);

                const s0 = serializePersistedChatHistories(chunk0);
                const s1 = serializePersistedChatHistories(chunk1);
                const s2 = serializePersistedChatHistories(chunk2);
                expect(s1 === s0).toBe(true);
                expect(s2 === s0).toBe(true);

                // Appending a live Deep Web message changes persisted output immediately
                const withLive = new Map(chunk2);
                withLive.set('bjork-is', [
                    { role: 'user', text: 'Who produced Homogenic?', mode: 'live' } as QaChatMessage,
                    { role: 'model', text: 'Mark Bell and Howie B.', mode: 'live' } as QaChatMessage,
                ]);
                expect(serializePersistedChatHistories(withLive) === s0).toBe(false);
            });
        });

        describe('Pass 9.3: Deep Web Streaming Spaces, Zine Modal Layering, Unlock Copy & Instant Upgrades', () => {
            it('preserves SSE chunk-boundary spaces and paragraph breaks during streamNodeChat cumulative sanitization', async () => {
                const sseChunks = [
                    'gateway into',
                    ' Radiohead',
                    ' and ',
                    '**alternative**',
                    ' rock',
                    ' \u2014 ',
                    'The Bends',
                    ' from ',
                    '1995.\n\n',
                    'Lush warmth',
                    ' should carry',
                    ' the entire sonic',
                    ' evolution.',
                ];

                vi.resetModules();
                vi.doMock('@google/genai', () => ({
                    GoogleGenAI: class MockGoogleGenAI {
                        models = {
                            generateContentStream: vi.fn(async () => ({
                                async *[Symbol.asyncIterator]() {
                                    for (const text of sseChunks) {
                                        yield { text };
                                    }
                                },
                            })),
                        };
                    },
                    Type: {},
                    ThinkingLevel: {},
                }));

                try {
                    const freshGemini = await vi.importActual<typeof import('../services/geminiService')>('../services/geminiService');
                    const streamedUpdates: string[] = [];
                    const rhNode = { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead' } as Node;
                    const finalText = await freshGemini.streamNodeChat(
                        rhNode,
                        [],
                        'What is their sound?',
                        { nodes: [rhNode], links: [] },
                        (partial) => streamedUpdates.push(partial),
                        { idToken: 'tok-1', deepWebSessionId: 'sess-1' }
                    );

                    expect(finalText).toBe(
                        'gateway into Radiohead and alternative rock, The Bends from 1995.\n\nLush warmth should carry the entire sonic evolution.'
                    );
                    expect(streamedUpdates[1]).toBe('gateway into Radiohead');
                    expect(finalText).not.toContain('intoRadiohead');
                    expect(finalText).not.toContain('alternativerock');
                    expect(finalText).not.toContain('\u2014');
                } finally {
                    vi.doUnmock('@google/genai');
                    vi.resetModules();
                }
            });

            it('renders Unlock Deep Web modal at z-[1200] above Zine z-[1000] with humanized copy and zero Session Scope box', async () => {
                const mockNode = { id: 'radiohead-gb', type: 'artist' as const, label: 'Radiohead' };
                const detailsCache = new Map([['radiohead-gb', { summary: 'Art rock.', details: { artist: 'Radiohead' }, links: [] } as any]]);

                render(
                    <DetailsPanel
                        projectId="proj-1"
                        selectedNode={mockNode}
                        activeNodes={[mockNode]}
                        tokenBalance={20}
                        isAdmin={false}
                        detailsCache={detailsCache}
                        loadingNodeIds={new Set<string>()}
                        onTogglePinNode={vi.fn()}
                        pinnedNodes={new Set<string>()}
                        onRefreshNode={vi.fn()}
                        error={null}
                        systemError={null}
                        graphData={{ nodes: [mockNode], links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        onAddArtist={vi.fn()}
                        isCollapsed={false}
                        onToggleCollapse={vi.fn()}
                        isSmallScreen={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        isGlobalLoading={false}
                        onCancelGlobalLoading={vi.fn()}
                        unreadCount={0}
                        isActive={true}
                        isMagazineViewOpen={true}
                        onMagazineViewToggle={vi.fn()}
                        chatHistories={new Map()}
                        onUpdateChatHistories={vi.fn()}
                        onAddToStack={vi.fn()}
                    />
                );

                fireEvent.click(screen.getByText('Q&A'));
                fireEvent.click(screen.getByText('Deep Web'));
                const textarea = screen.getByPlaceholderText('Ask Deep Web about Radiohead...');
                fireEvent.change(textarea, { target: { value: 'Who produced OK Computer?' } });
                fireEvent.click(screen.getByTitle('Send'));

                const modalTitle = await screen.findByTestId('token-gate-title');
                expect(modalTitle).toHaveTextContent('Unlock Deep Web');

                const backdrop = modalTitle.closest('[data-modal-backdrop="true"]');
                expect(backdrop).not.toBeNull();
                expect(backdrop?.className).toContain('z-[1200]');

                const body = screen.getByTestId('token-gate-modal-body');
                expect(body).toHaveTextContent('Unlock 3 Deep Web questions. Use them on any artist, label, or Zcene, with no expiration.');
                expect(body).not.toHaveTextContent('Session Scope');
                expect(body).not.toHaveTextContent('All Artists & Zcenes (No Expiration)');
                expect(screen.getByTestId('token-gate-cost')).toHaveTextContent('3 Tokens');
                expect(screen.getByTestId('token-pricing-help-link')).toHaveTextContent('Token Pricing');
            });

            it('promotes "What is the connection to..." above Instant preset chips and uses dynamic Deep Web placeholder', () => {
                const rhNode = { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist' as const, group: 1, label: 'Radiohead', isSeed: true };
                const bjorkNode = { id: 'bjork-is', canonicalId: 'bjork-is', type: 'artist' as const, group: 1, label: 'Björk' };

                render(
                    <NodeDetailsCard
                        node={rhNode}
                        details={{ summary: 'British art rock.', details: { artist: 'Radiohead', genre: 'Art Rock', origin: 'UK', founded: '1985' }, links: [] }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{
                            nodes: [rhNode, bjorkNode],
                            links: [{ source: 'radiohead-gb', target: 'bjork-is', value: 1, weight: 0.8 }],
                        }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        onAddArtist={vi.fn()}
                        isSmallScreen={false}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={[]}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                    />
                );

                const connectionSelect = screen.getByLabelText('What is the connection to');
                const firstPresetChip = screen.getByText('What sound do they have?');
                expect(connectionSelect.compareDocumentPosition(firstPresetChip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
                expect(connectionSelect.className).toContain('w-fit');
                expect(connectionSelect.className).toContain('max-w-full');
                expect(connectionSelect.className).toContain('inline-flex');
                expect(connectionSelect.className.split(/\s+/)).not.toContain('w-full');

                // Verify label node uses clean label placeholder in Deep Web mode
                render(
                    <NodeDetailsCard
                        node={{ id: 'parlophone', type: 'label', group: 2, label: 'Parlophone' }}
                        details={{ summary: 'British label.', details: { genre: 'Alternative Rock' }, links: [] }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{ nodes: [], links: [] }}
                        libraryArtists={[]}
                        seedArtists={[]}
                        onAddArtist={vi.fn()}
                        isSmallScreen={false}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={[]}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="live"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                    />
                );
                expect(screen.getByPlaceholderText('Ask Deep Web about Parlophone...')).toBeInTheDocument();
            });

            it('uses pronoun opener in multi-hop connections and narrows matched multi-style tokens in Marker prose', async () => {
                const actualGemini = await vi.importActual<typeof import('../services/geminiService')>('../services/geminiService');

                const s1Portis = { id: 'scene-1::portishead-gb', canonicalId: 'portishead-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Portishead' } as Node;
                const s1Rh = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Radiohead', isSeed: true, isSceneSeed: true } as Node;
                const s2Rh = { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-2', type: 'artist', group: 1, label: 'Radiohead', isSeed: true, isSceneSeed: true } as Node;
                const s2CaveIn = { id: 'scene-2::cave-in-us', canonicalId: 'cave-in-us', sceneId: 'scene-2', type: 'artist', group: 1, label: 'Cave In' } as Node;
                const s2Madball = { id: 'scene-2::madball-us', canonicalId: 'madball-us', sceneId: 'scene-2', type: 'artist', group: 1, label: 'Madball', isSeed: true, isSceneSeed: true } as Node;
                const s3Madball = { id: 'scene-3::madball-us', canonicalId: 'madball-us', sceneId: 'scene-3', type: 'artist', group: 1, label: 'Madball', isSeed: true, isSceneSeed: true } as Node;
                const s3Bio = { id: 'scene-3::biohazard-us', canonicalId: 'biohazard-us', sceneId: 'scene-3', type: 'artist', group: 1, label: 'Biohazard' } as Node;

                const graphData = {
                    nodes: [s1Portis, s1Rh, s2Rh, s2CaveIn, s2Madball, s3Madball, s3Bio],
                    links: [
                        { source: 'scene-1::portishead-gb', target: 'scene-1::radiohead-gb', value: 1, weight: 0.8, forwardContext: 'shared Bristol trip-hop roots with' },
                        { source: 'scene-2::radiohead-gb', target: 'scene-2::cave-in-us', value: 1, weight: 0.4, forwardContext: 'inspired the atmospheric turn of' },
                        { source: 'scene-2::cave-in-us', target: 'scene-2::madball-us', value: 1, weight: 0.4, forwardContext: 'shared hardcore roots with' },
                        { source: 'scene-3::madball-us', target: 'scene-3::biohazard-us', value: 1, weight: 0.9, forwardContext: 'shared NYHC brotherhood with' },
                    ],
                };
                const crossSceneLinks = [
                    { id: 'csl-rh', sourceSceneId: 'scene-1', targetSceneId: 'scene-2', sourceNodeId: 'scene-1::radiohead-gb', targetNodeId: 'scene-2::radiohead-gb', sourceCanonicalId: 'radiohead-gb', targetCanonicalId: 'radiohead-gb', bridgeType: 'identity' as const, forwardContext: 'anchors', inverseContext: 'anchors', weight: 1 },
                    { id: 'csl-mb', sourceSceneId: 'scene-2', targetSceneId: 'scene-3', sourceNodeId: 'scene-2::madball-us', targetNodeId: 'scene-3::madball-us', sourceCanonicalId: 'madball-us', targetCanonicalId: 'madball-us', bridgeType: 'identity' as const, forwardContext: 'anchors', inverseContext: 'anchors', weight: 1 },
                ];
                const scenes: ProjectScene[] = [
                    { sceneId: 'scene-1', sceneIndex: 0, title: 'Radiohead', seedArtists: 'Radiohead', seedIds: ['radiohead-gb'], discoveryFilters: {}, graphData: { nodes: [s1Portis, s1Rh], links: [graphData.links[0]] }, synthesisRationale: 'S1', artistSnippets: {}, centerOffset: { x: 1000, y: 1000 }, status: 'completed', updatedAt: 1 },
                    { sceneId: 'scene-2', sceneIndex: 1, title: 'Radiohead + Madball', seedArtists: 'Radiohead::Madball', seedIds: ['radiohead-gb', 'madball-us'], discoveryFilters: {}, graphData: { nodes: [s2Rh, s2CaveIn, s2Madball], links: [graphData.links[1], graphData.links[2]] }, synthesisRationale: 'S2', artistSnippets: {}, centerOffset: { x: 2050, y: 1000 }, status: 'completed', updatedAt: 1 },
                    { sceneId: 'scene-3', sceneIndex: 2, title: 'Madball', seedArtists: 'Madball', seedIds: ['madball-us'], discoveryFilters: {}, graphData: { nodes: [s3Madball, s3Bio], links: [graphData.links[3]] }, synthesisRationale: 'S3', artistSnippets: {}, centerOffset: { x: 3100, y: 1000 }, status: 'completed', updatedAt: 1 },
                ];
                const detailsCache = new Map<string, NodeDetails>([
                    ['portishead-gb', { summary: 'Bristol trip-hop.', details: { artist: 'Portishead', genre: 'Trip-Hop', style: 'Atmospheric', origin: 'Bristol, United Kingdom', founded: '1991' }, links: [], sonicDna: { aggression: 2, atmosphere: 9, melody: 8, experimentation: 8, electronic: 9, drive: 4 } }],
                    ['biohazard-us', { summary: 'Brooklyn hardcore.', details: { artist: 'Biohazard', genre: 'Hardcore', style: 'Groove-Heavy', origin: 'New York, USA', founded: '1987' }, links: [], sonicDna: { aggression: 9, atmosphere: 2, melody: 3, experimentation: 2, electronic: 1, drive: 9 } }],
                ]);

                const multiHop = await actualGemini.streamLocalHeuristicChat(
                    { id: 'portishead-gb', canonicalId: 'portishead-gb', type: 'artist', group: 1, label: 'Portishead' },
                    'What is the connection to Biohazard?',
                    detailsCache,
                    graphData,
                    vi.fn(),
                    { scenes, crossSceneLinks, seedArtists: ['Radiohead', 'Madball'] }
                );
                expect(multiHop).toContain('Portishead links to Biohazard in four steps');
                expect(multiHop).toContain('That trail opens where Portishead shared Bristol trip-hop roots with Radiohead.');
                expect(multiHop).toContain("They sit at the far edge of Biohazard's lineage.");
                expect(multiHop).toContain('The two occupy opposite ends of the sonic spectrum');
                expect(multiHop).not.toContain("Portishead sits at the far edge of Biohazard's lineage.");
            }, 15000);
        });

        describe('Pass 9.4: Admin Deep Web Parity, 45s Timeout + clearTimeout & Taller Q&A Scroll', () => {
            it('enforces atomic remainingMessages decrement in server.js whenever deepWebSessionId is present (admin parity)', () => {
                const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.js'), 'utf-8');
                expect(serverSrc).toContain('if (!deepWebSessionId && !isCallerAdmin)');
                expect(serverSrc).toContain('if (deepWebSessionId) {');
                expect(serverSrc).toContain('remainingMessages: remaining - 1');
                expect(serverSrc).toContain('decrementedSessionRef = sessionRef;');
                expect(serverSrc).not.toContain('if (isCallerAdmin && deepWebSessionId)');
                expect(serverSrc).not.toContain('if (!isCallerAdmin) {\n    if (!deepWebSessionId)');
            });

            it('uses a 45s chat timeout with clearTimeout cleanup so >20s streams succeed without dangling timers', async () => {
                (streamNodeChat as any).mockClear();
                (streamNodeChat as any).mockImplementationOnce(
                    (_n: any, _h: any, _m: any, _g: any, onChunk: (t: string) => void) =>
                        new Promise<string>((resolve) => {
                            setTimeout(() => {
                                onChunk('Grounded 25s Deep Web insight.');
                                resolve('Grounded 25s Deep Web insight.');
                            }, 25000);
                        })
                );

                vi.useFakeTimers();
                const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
                const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');

                try {
                    const mockNode = { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist' as const, label: 'Radiohead' };
                    const detailsCache = new Map([['radiohead-gb', { summary: 'Art rock.', details: { artist: 'Radiohead' }, links: [] } as any]]);
                    const onUpdateChatHistories = vi.fn();

                    render(
                        <DetailsPanel
                            projectId="proj-1"
                            selectedNode={mockNode}
                            activeNodes={[mockNode]}
                            tokenBalance={20}
                            isAdmin={true}
                            detailsCache={detailsCache}
                            loadingNodeIds={new Set<string>()}
                            onTogglePinNode={vi.fn()}
                            pinnedNodes={new Set<string>()}
                            onRefreshNode={vi.fn()}
                            error={null}
                            systemError={null}
                            graphData={{ nodes: [mockNode], links: [] }}
                            libraryArtists={[]}
                            seedArtists={['Radiohead']}
                            onAddArtist={vi.fn()}
                            isCollapsed={false}
                            onToggleCollapse={vi.fn()}
                            isSmallScreen={false}
                            onNodeClick={vi.fn()}
                            onNavigate={vi.fn()}
                            isGlobalLoading={false}
                            onCancelGlobalLoading={vi.fn()}
                            unreadCount={0}
                            isActive={true}
                            isMagazineViewOpen={false}
                            onMagazineViewToggle={vi.fn()}
                            chatHistories={new Map()}
                            onUpdateChatHistories={onUpdateChatHistories}
                            onAddToStack={vi.fn()}
                            activeDeepWebSession={{ sessionId: 'admin_global_deepweb_pass', remainingMessages: 3 }}
                        />
                    );

                    fireEvent.click(screen.getByText('Deep Web'));
                    fireEvent.change(screen.getByPlaceholderText('Ask Deep Web about Radiohead...'), {
                        target: { value: 'Who engineered Kid A?' },
                    });
                    fireEvent.click(screen.getByTitle('Send'));

                    // Flush getIdToken & kick off streamNodeChat + 45s timeoutPromise
                    await act(async () => {
                        await vi.advanceTimersByTimeAsync(10);
                    });

                    const timeoutCallIdx = setTimeoutSpy.mock.calls.findIndex((c) => c[1] === 45000);
                    expect(timeoutCallIdx).toBeGreaterThanOrEqual(0);
                    const registeredTimerId = setTimeoutSpy.mock.results[timeoutCallIdx]?.value;

                    // Advance past old 20s limit to 25s when mock stream resolves cleanly
                    await act(async () => {
                        await vi.advanceTimersByTimeAsync(25000);
                    });

                    expect(clearTimeoutSpy).toHaveBeenCalledWith(registeredTimerId);
                    const lastCall = onUpdateChatHistories.mock.calls[onUpdateChatHistories.mock.calls.length - 1][0];
                    const resolvedMap = typeof lastCall === 'function' ? lastCall(new Map()) : lastCall;
                    const msgs = resolvedMap.get('radiohead-gb') || [];
                    expect(msgs[msgs.length - 1]?.text).toBe('Grounded 25s Deep Web insight.');
                } finally {
                    setTimeoutSpy.mockRestore();
                    clearTimeoutSpy.mockRestore();
                    vi.useRealTimers();
                }
            });

            it('renders the Q&A scroll container with responsive max-h-80 sm:max-h-96 height', () => {
                render(
                    <NodeDetailsCard
                        node={{ id: 'radiohead-gb', type: 'artist', label: 'Radiohead' }}
                        details={{ summary: 'Art rock.', details: { artist: 'Radiohead' }, links: [] }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{ nodes: [], links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        onAddArtist={vi.fn()}
                        isSmallScreen={false}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={[{ role: 'model', text: 'Taller scroll box check.', mode: 'instant' } as QaChatMessage]}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                    />
                );

                const bubble = screen.getByText('Taller scroll box check.');
                const scrollBox = bubble.closest('.overflow-y-auto');
                expect(scrollBox).not.toBeNull();
                expect(scrollBox?.className).toContain('max-h-80');
                expect(scrollBox?.className).toContain('sm:max-h-96');
                expect(scrollBox?.className).not.toContain('max-h-60');
            });
        });

        describe('Pass 10.1: Mobile Performance Phase 1 (Closed Q&A Deferral, Gravity Cache & Print-Safe GPU Polish)', () => {
            it('defers buildQaChipPlan and buildConnectionDropdownGroups while Q&A accordion is closed in Zine mode and hydrates on expand', () => {
                const chipSpy = vi.spyOn(qaContextBuilder, 'buildQaChipPlan');
                const dropdownSpy = vi.spyOn(qaContextBuilder, 'buildConnectionDropdownGroups');
                try {
                    const rhNode: Node = { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead', isSeed: true };
                    const bjorkNode: Node = { id: 'bjork-is', canonicalId: 'bjork-is', type: 'artist', group: 1, label: 'Bjork' };
                    const detailsCache = new Map<string, NodeDetails>([
                        ['radiohead-gb', { summary: 'Art rock pioneers from Oxfordshire with deep experimental textures.', details: { artist: 'Radiohead', genre: 'Art Rock', origin: 'Oxfordshire, UK' }, links: [] }],
                        ['bjork-is', { summary: 'Icelandic experimental vocalist and composer.', details: { artist: 'Bjork', genre: 'Art Pop', origin: 'Reykjavik, Iceland' }, links: [] }],
                    ]);

                    const { rerender } = render(
                        <DetailsPanel
                            selectedNode={rhNode}
                            activeNodes={[rhNode, bjorkNode]}
                            detailsCache={detailsCache}
                            loadingNodeIds={new Set<string>()}
                            onTogglePinNode={vi.fn()}
                            pinnedNodes={new Set<string>()}
                            onRefreshNode={vi.fn()}
                            error={null}
                            systemError={null}
                            graphData={{ nodes: [rhNode, bjorkNode], links: [{ source: 'radiohead-gb', target: 'bjork-is', value: 1 }] }}
                            libraryArtists={[]}
                            seedArtists={['Radiohead']}
                            onAddArtist={vi.fn()}
                            isCollapsed={false}
                            onToggleCollapse={vi.fn()}
                            isSmallScreen={false}
                            onNodeClick={vi.fn()}
                            onNavigate={vi.fn()}
                            isGlobalLoading={false}
                            onCancelGlobalLoading={vi.fn()}
                            unreadCount={0}
                            isActive={true}
                            isMagazineViewOpen={true}
                            onMagazineViewToggle={vi.fn()}
                            chatHistories={new Map()}
                            onUpdateChatHistories={vi.fn()}
                            onAddToStack={vi.fn()}
                        />
                    );

                    expect(chipSpy).not.toHaveBeenCalled();
                    expect(dropdownSpy).not.toHaveBeenCalled();

                    const qaButtons = screen.getAllByText('Q&A');
                    fireEvent.click(qaButtons[0]);

                    expect(chipSpy).toHaveBeenCalled();
                    expect(dropdownSpy).toHaveBeenCalled();
                    expect(screen.getByLabelText('What is the connection to')).toBeInTheDocument();

                    // Deep Cuts panel mode keeps Q&A expanded and renders chips immediately
                    chipSpy.mockClear();
                    dropdownSpy.mockClear();
                    rerender(
                        <DetailsPanel
                            selectedNode={rhNode}
                            activeNodes={[rhNode]}
                            detailsCache={detailsCache}
                            loadingNodeIds={new Set<string>()}
                            onTogglePinNode={vi.fn()}
                            pinnedNodes={new Set<string>()}
                            onRefreshNode={vi.fn()}
                            error={null}
                            systemError={null}
                            graphData={{ nodes: [rhNode], links: [] }}
                            libraryArtists={[]}
                            seedArtists={['Radiohead']}
                            onAddArtist={vi.fn()}
                            isCollapsed={false}
                            onToggleCollapse={vi.fn()}
                            isSmallScreen={false}
                            onNodeClick={vi.fn()}
                            onNavigate={vi.fn()}
                            isGlobalLoading={false}
                            onCancelGlobalLoading={vi.fn()}
                            unreadCount={0}
                            isActive={true}
                            isMagazineViewOpen={false}
                            onMagazineViewToggle={vi.fn()}
                            chatHistories={new Map()}
                            onUpdateChatHistories={vi.fn()}
                            onAddToStack={vi.fn()}
                        />
                    );
                    expect(chipSpy).toHaveBeenCalled();
                } finally {
                    chipSpy.mockRestore();
                    dropdownSpy.mockRestore();
                }
            });

            it('caches Gravity target roots per graph/scenes, invalidates on scene rename, keeps sonicDna live, and supports standalone GravityReadout', () => {
                const gravitySpy = vi.spyOn(gravityModule, 'resolveGravityTargetRoots');
                try {
                    const rootNode: Node = { id: 'scene-1::fugazi-us', canonicalId: 'fugazi-us', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Fugazi', isSeed: true, isSceneSeed: true };
                    const peerNode: Node = { id: 'scene-1::jawbox-us', canonicalId: 'jawbox-us', sceneId: 'scene-1', type: 'artist', group: 1, label: 'Jawbox' };
                    const graphData = {
                        nodes: [rootNode, peerNode],
                        links: [{ source: 'scene-1::fugazi-us', target: 'scene-1::jawbox-us', value: 1 }],
                    };
                    const baseScenes: ProjectScene[] = [
                        {
                            id: 'scene-1',
                            sceneId: 'scene-1',
                            sceneIndex: 0,
                            title: 'Scene 1',
                            seedArtists: 'Fugazi',
                            curatedSeedArtists: 'Fugazi',
                            seedIds: ['fugazi-us'],
                            discoveryFilters: {},
                            synthesisRationale: '',
                            centerOffset: { x: 1000, y: 1000 },
                            updatedAt: 0,
                            customName: 'DC Post-Hardcore',
                            status: 'completed',
                            graphData,
                        },
                    ];
                    const baseCache = new Map<string, NodeDetails>([
                        ['fugazi-us', {
                            summary: 'DC post-hardcore pioneers.',
                            details: { artist: 'Fugazi', genre: 'Post-Hardcore', origin: 'Washington, D.C.' },
                            links: [],
                            sonicDna: { aggression: 8, atmosphere: 4, melody: 5, experimentation: 7, electronic: 1, drive: 9 },
                        }],
                        ['scene-1::jawbox-us', {
                            summary: 'DC post-hardcore band led by J. Robbins.',
                            details: { artist: 'Jawbox', genre: 'Post-Hardcore', origin: 'Washington, D.C.' },
                            links: [],
                        }],
                        ['jawbox-us', {
                            summary: 'DC post-hardcore band led by J. Robbins.',
                            details: { artist: 'Jawbox', genre: 'Post-Hardcore', origin: 'Washington, D.C.' },
                            links: [],
                        }],
                    ]);

                    const { rerender } = render(
                        <DetailsPanel
                            selectedNode={peerNode}
                            activeNodes={[peerNode]}
                            detailsCache={baseCache}
                            loadingNodeIds={new Set<string>()}
                            onTogglePinNode={vi.fn()}
                            pinnedNodes={new Set<string>()}
                            onRefreshNode={vi.fn()}
                            error={null}
                            systemError={null}
                            graphData={graphData}
                            libraryArtists={[]}
                            seedArtists={['Fugazi']}
                            onAddArtist={vi.fn()}
                            isCollapsed={false}
                            onToggleCollapse={vi.fn()}
                            isSmallScreen={false}
                            onNodeClick={vi.fn()}
                            onNavigate={vi.fn()}
                            isGlobalLoading={false}
                            onCancelGlobalLoading={vi.fn()}
                            unreadCount={0}
                            isActive={true}
                            isMagazineViewOpen={true}
                            onMagazineViewToggle={vi.fn()}
                            chatHistories={new Map()}
                            onUpdateChatHistories={vi.fn()}
                            onAddToStack={vi.fn()}
                            scenes={baseScenes}
                            activeSceneId="scene-1"
                        />
                    );

                    const initialCallCount = gravitySpy.mock.calls.length;
                    expect(initialCallCount).toBe(1);

                    // Unrelated UI prop update (unreadCount) hits cache without recomputing Dijkstra
                    rerender(
                        <DetailsPanel
                            selectedNode={peerNode}
                            activeNodes={[peerNode]}
                            detailsCache={baseCache}
                            loadingNodeIds={new Set<string>()}
                            onTogglePinNode={vi.fn()}
                            pinnedNodes={new Set<string>()}
                            onRefreshNode={vi.fn()}
                            error={null}
                            systemError={null}
                            graphData={graphData}
                            libraryArtists={[]}
                            seedArtists={['Fugazi']}
                            onAddArtist={vi.fn()}
                            isCollapsed={false}
                            onToggleCollapse={vi.fn()}
                            isSmallScreen={false}
                            onNodeClick={vi.fn()}
                            onNavigate={vi.fn()}
                            isGlobalLoading={false}
                            onCancelGlobalLoading={vi.fn()}
                            unreadCount={1}
                            isActive={true}
                            isMagazineViewOpen={true}
                            onMagazineViewToggle={vi.fn()}
                            chatHistories={new Map()}
                            onUpdateChatHistories={vi.fn()}
                            onAddToStack={vi.fn()}
                            scenes={baseScenes}
                            activeSceneId="scene-1"
                        />
                    );
                    expect(gravitySpy.mock.calls.length).toBe(initialCallCount);

                    // Updating detailsCache (adding sonicDna) updates Sound dots live while Lineage stays cached
                    const updatedCache = new Map(baseCache);
                    const updatedJawbox: NodeDetails = {
                        ...baseCache.get('jawbox-us')!,
                        sonicDna: { aggression: 8, atmosphere: 4, melody: 5, experimentation: 7, electronic: 1, drive: 9 },
                    };
                    updatedCache.set('jawbox-us', updatedJawbox);
                    updatedCache.set('scene-1::jawbox-us', updatedJawbox);
                    rerender(
                        <DetailsPanel
                            selectedNode={peerNode}
                            activeNodes={[peerNode]}
                            detailsCache={updatedCache}
                            loadingNodeIds={new Set<string>()}
                            onTogglePinNode={vi.fn()}
                            pinnedNodes={new Set<string>()}
                            onRefreshNode={vi.fn()}
                            error={null}
                            systemError={null}
                            graphData={graphData}
                            libraryArtists={[]}
                            seedArtists={['Fugazi']}
                            onAddArtist={vi.fn()}
                            isCollapsed={false}
                            onToggleCollapse={vi.fn()}
                            isSmallScreen={false}
                            onNodeClick={vi.fn()}
                            onNavigate={vi.fn()}
                            isGlobalLoading={false}
                            onCancelGlobalLoading={vi.fn()}
                            unreadCount={1}
                            isActive={true}
                            isMagazineViewOpen={true}
                            onMagazineViewToggle={vi.fn()}
                            chatHistories={new Map()}
                            onUpdateChatHistories={vi.fn()}
                            onAddToStack={vi.fn()}
                            scenes={baseScenes}
                            activeSceneId="scene-1"
                        />
                    );
                    expect(gravitySpy.mock.calls.length).toBe(initialCallCount);
                    expect(screen.getByLabelText(/Sound 5 of 5/i)).toBeInTheDocument();

                    // Updating scenes (e.g., rename/reorder) invalidates the cache
                    const renamedScenes: ProjectScene[] = [{ ...baseScenes[0], customName: 'Dischord Era' }];
                    rerender(
                        <DetailsPanel
                            selectedNode={peerNode}
                            activeNodes={[peerNode]}
                            detailsCache={updatedCache}
                            loadingNodeIds={new Set<string>()}
                            onTogglePinNode={vi.fn()}
                            pinnedNodes={new Set<string>()}
                            onRefreshNode={vi.fn()}
                            error={null}
                            systemError={null}
                            graphData={graphData}
                            libraryArtists={[]}
                            seedArtists={['Fugazi']}
                            onAddArtist={vi.fn()}
                            isCollapsed={false}
                            onToggleCollapse={vi.fn()}
                            isSmallScreen={false}
                            onNodeClick={vi.fn()}
                            onNavigate={vi.fn()}
                            isGlobalLoading={false}
                            onCancelGlobalLoading={vi.fn()}
                            unreadCount={1}
                            isActive={true}
                            isMagazineViewOpen={true}
                            onMagazineViewToggle={vi.fn()}
                            chatHistories={new Map()}
                            onUpdateChatHistories={vi.fn()}
                            onAddToStack={vi.fn()}
                            scenes={renamedScenes}
                            activeSceneId="scene-1"
                        />
                    );
                    expect(gravitySpy.mock.calls.length).toBe(initialCallCount + 1);

                    // Standalone GravityReadout without gravityTargetRootsCache behaves identically
                    render(
                        <GravityReadout
                            artistNode={peerNode}
                            artistDetails={updatedCache.get('jawbox-us')!}
                            graphData={graphData}
                            detailsCache={updatedCache}
                            scenes={renamedScenes}
                            seedArtists={['Fugazi']}
                            activeSceneId="scene-1"
                        />
                    );
                    expect(screen.getAllByLabelText(/Sound 5 of 5/i).length).toBe(2);
                } finally {
                    gravitySpy.mockRestore();
                }
            });

            it('gates Zine sticky pill backdrop-blur behind md:, uses decoding="async" on card images without loading="lazy" (Save as PDF safety), and keeps loading="lazy" on editorial images', () => {
                const detailsPanelSrc = fs.readFileSync(path.resolve(__dirname, './DetailsPanel.tsx'), 'utf-8');
                expect(detailsPanelSrc).toContain('bg-zinc-900/95 md:bg-zinc-900/80 md:backdrop-blur-md');
                expect(detailsPanelSrc).not.toContain('bg-zinc-900/80 backdrop-blur-md');

                const artistNode: Node = { id: 'radiohead-gb', type: 'artist', group: 1, label: 'Radiohead' };
                render(
                    <NodeDetailsCard
                        node={artistNode}
                        details={{
                            summary: 'Art rock pioneers.',
                            details: { artist: 'Radiohead', genre: 'Art Rock', origin: 'UK' },
                            links: [],
                            imageUrl: 'https://example.com/radiohead.jpg',
                        }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{ nodes: [artistNode], links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        onAddArtist={vi.fn()}
                        isSmallScreen={false}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={[]}
                        onSendMessage={vi.fn()}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isFullScreenMode={true}
                    />
                );

                const heroImg = screen.getByAltText('Radiohead') as HTMLImageElement;
                expect(heroImg.getAttribute('decoding')).toBe('async');
                expect(heroImg.getAttribute('loading')).toBeNull();
            });
        });

        describe('Pass 10.2: Panel-Mode Active Windowing, Audio/Stream Continuity & React.memo', () => {
            const buildNodes = (count: number, namespaced = false) => {
                const nodes: Node[] = Array.from({ length: count }, (_, idx) => ({
                    id: namespaced ? `scene-1::artist-${idx}-us` : `artist-${idx}-us`,
                    canonicalId: `artist-${idx}-us`,
                    sceneId: namespaced ? 'scene-1' : undefined,
                    type: 'artist' as const,
                    group: 1,
                    label: `Artist ${idx}`,
                    isSeed: idx === 0,
                }));
                const cache = new Map<string, NodeDetails>();
                nodes.forEach((n, idx) => {
                    const entry: NodeDetails = {
                        summary: `Artist ${idx} detailed biography for panel windowing verification.`,
                        details: { artist: `Artist ${idx}`, genre: 'Post-Hardcore', origin: 'Washington, D.C.' },
                        discography: [{ albumName: `Record ${idx}`, releaseYear: '1994', itunesCollectionId: 1000 + idx }],
                        links: [],
                    };
                    cache.set(n.id, entry);
                    cache.set(`artist-${idx}-us`, entry);
                });
                return { nodes, cache };
            };

            it('renders only [viewedIndex - 1, viewedIndex + 1] + selectedIndex in panel mode and mounts neighbors cleanly on jump', () => {
                const { nodes, cache } = buildNodes(10);
                const { container, rerender } = render(
                    <DetailsPanel
                        selectedNode={nodes[0]}
                        activeNodes={nodes}
                        detailsCache={cache}
                        loadingNodeIds={new Set<string>()}
                        onTogglePinNode={vi.fn()}
                        pinnedNodes={new Set<string>()}
                        onRefreshNode={vi.fn()}
                        error={null}
                        systemError={null}
                        graphData={{ nodes, links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Artist 0']}
                        onAddArtist={vi.fn()}
                        isCollapsed={false}
                        onToggleCollapse={vi.fn()}
                        isSmallScreen={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        isGlobalLoading={false}
                        onCancelGlobalLoading={vi.fn()}
                        unreadCount={0}
                        isActive={true}
                        isMagazineViewOpen={false}
                        onMagazineViewToggle={vi.fn()}
                        chatHistories={new Map()}
                        onUpdateChatHistories={vi.fn()}
                        onAddToStack={vi.fn()}
                    />
                );

                // All 10 pagination dots stay rendered
                const dotElements = container.querySelectorAll('.scrollbar-hide [title]');
                expect(dotElements.length).toBe(10);

                // Only indices [0, 1] mount full cards; indices 2..9 are lightweight placeholders
                expect(document.getElementById('magazine-card-artist-0-us')?.getAttribute('data-panel-placeholder')).toBeNull();
                expect(document.getElementById('magazine-card-artist-1-us')?.getAttribute('data-panel-placeholder')).toBeNull();
                for (let i = 2; i < 10; i++) {
                    const slot = document.getElementById(`magazine-card-artist-${i}-us`);
                    expect(slot?.getAttribute('data-panel-placeholder')).toBe('true');
                    expect(slot?.children.length).toBe(0);
                }

                // Jump directly to index 8 -> [7, 8, 9] mount immediately and 0..6 become placeholders
                rerender(
                    <DetailsPanel
                        selectedNode={nodes[8]}
                        activeNodes={nodes}
                        detailsCache={cache}
                        loadingNodeIds={new Set<string>()}
                        onTogglePinNode={vi.fn()}
                        pinnedNodes={new Set<string>()}
                        onRefreshNode={vi.fn()}
                        error={null}
                        systemError={null}
                        graphData={{ nodes, links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Artist 0']}
                        onAddArtist={vi.fn()}
                        isCollapsed={false}
                        onToggleCollapse={vi.fn()}
                        isSmallScreen={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        isGlobalLoading={false}
                        onCancelGlobalLoading={vi.fn()}
                        unreadCount={0}
                        isActive={true}
                        isMagazineViewOpen={false}
                        onMagazineViewToggle={vi.fn()}
                        chatHistories={new Map()}
                        onUpdateChatHistories={vi.fn()}
                        onAddToStack={vi.fn()}
                    />
                );

                expect(document.getElementById('magazine-card-artist-7-us')?.getAttribute('data-panel-placeholder')).toBeNull();
                expect(document.getElementById('magazine-card-artist-8-us')?.getAttribute('data-panel-placeholder')).toBeNull();
                expect(document.getElementById('magazine-card-artist-9-us')?.getAttribute('data-panel-placeholder')).toBeNull();
                for (let i = 0; i <= 6; i++) {
                    expect(document.getElementById(`magazine-card-artist-${i}-us`)?.getAttribute('data-panel-placeholder')).toBe('true');
                }
            });

            it('mounts 100% of cards with zero placeholders when isMagazineViewOpen is true (Zine and Save as PDF safety)', () => {
                const { nodes, cache } = buildNodes(10);
                const { container } = render(
                    <DetailsPanel
                        selectedNode={nodes[0]}
                        activeNodes={nodes}
                        detailsCache={cache}
                        loadingNodeIds={new Set<string>()}
                        onTogglePinNode={vi.fn()}
                        pinnedNodes={new Set<string>()}
                        onRefreshNode={vi.fn()}
                        error={null}
                        systemError={null}
                        graphData={{ nodes, links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Artist 0']}
                        onAddArtist={vi.fn()}
                        isCollapsed={false}
                        onToggleCollapse={vi.fn()}
                        isSmallScreen={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        isGlobalLoading={false}
                        onCancelGlobalLoading={vi.fn()}
                        unreadCount={0}
                        isActive={true}
                        isMagazineViewOpen={true}
                        onMagazineViewToggle={vi.fn()}
                        chatHistories={new Map()}
                        onUpdateChatHistories={vi.fn()}
                        onAddToStack={vi.fn()}
                    />
                );

                expect(container.querySelectorAll('[data-panel-placeholder="true"]').length).toBe(0);
                for (let i = 0; i < 10; i++) {
                    expect(screen.getByText(`Artist ${i} detailed biography for panel windowing verification.`)).toBeInTheDocument();
                }
            });

            it('preserves V45.20 off-window audio playback on namespaced nodes and in-flight Deep Web streams across card jumps', async () => {
                stopGlobalAudio();
                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });
                let resolveStream!: (val: any) => void;
                const mockedStream = vi.mocked(streamNodeChat);
                mockedStream.mockClear();
                mockedStream.mockImplementationOnce((_node, _history, _msg, _graph, onChunk) => {
                    return new Promise((resolve) => {
                        resolveStream = (finalText: string) => {
                            onChunk(finalText);
                            resolve(finalText);
                        };
                    });
                });

                try {
                    const { nodes, cache } = buildNodes(6, true);
                    let currentHistories = new Map<string, ChatMessage[]>();
                    const handleUpdateHistories = (updater: any) => {
                        currentHistories = typeof updater === 'function' ? updater(currentHistories) : updater;
                    };

                    const baseProps = {
                        activeNodes: nodes,
                        detailsCache: cache,
                        loadingNodeIds: new Set<string>(),
                        onTogglePinNode: vi.fn(),
                        pinnedNodes: new Set<string>(),
                        onRefreshNode: vi.fn(),
                        error: null,
                        systemError: null,
                        graphData: { nodes, links: [] },
                        libraryArtists: [],
                        seedArtists: ['Artist 0'],
                        onAddArtist: vi.fn(),
                        isCollapsed: false,
                        onToggleCollapse: vi.fn(),
                        isSmallScreen: false,
                        onNodeClick: vi.fn(),
                        onNavigate: vi.fn(),
                        isGlobalLoading: false,
                        onCancelGlobalLoading: vi.fn(),
                        unreadCount: 0,
                        isActive: true,
                        isMagazineViewOpen: false,
                        onMagazineViewToggle: vi.fn(),
                        onUpdateChatHistories: handleUpdateHistories,
                        onAddToStack: vi.fn(),
                        activeDeepWebSession: { sessionId: 'sess-1', remainingMessages: 3 },
                    };

                    const { rerender } = render(
                        <DetailsPanel
                            {...baseProps}
                            selectedNode={nodes[0]}
                            chatHistories={currentHistories}
                        />
                    );

                    // 1. Start album audio on namespaced card 0 and start an in-flight Deep Web stream
                    act(() => {
                        audioController.play('scene-1::artist-0-us::album::0', 'https://audio-ssl.itunes.apple.com/track0.m4a');
                    });
                    expect(audioController.isTrackPlaying('scene-1::artist-0-us::album::0')).toBe(true);

                    fireEvent.click(screen.getAllByText('Deep Web')[0]);
                    const textarea = screen.getByPlaceholderText('Ask Deep Web about Artist 0...');
                    fireEvent.change(textarea, { target: { value: 'Influence on scene?' } });
                    fireEvent.click(screen.getByTitle('Send'));
                    await waitFor(() => expect(mockedStream).toHaveBeenCalledTimes(1));

                    // 2. Jump to index 5 (distance > 1 from index 0)
                    rerender(
                        <DetailsPanel
                            {...baseProps}
                            selectedNode={nodes[5]}
                            chatHistories={currentHistories}
                        />
                    );

                    // Audio keeps playing and card 0 stays mounted until audio stops
                    expect(audioController.isTrackPlaying('scene-1::artist-0-us::album::0')).toBe(true);
                    expect(document.getElementById('magazine-card-scene-1::artist-0-us')?.getAttribute('data-panel-placeholder')).toBeNull();
                    // Cards 1..3 (neither window nor playing audio) are placeholders
                    expect(document.getElementById('magazine-card-scene-1::artist-2-us')?.getAttribute('data-panel-placeholder')).toBe('true');

                    // 3. Resolve in-flight Deep Web stream while still on index 5, then jump back to index 0
                    await act(async () => {
                        resolveStream('Streamed answer completed off-window.');
                    });
                    rerender(
                        <DetailsPanel
                            {...baseProps}
                            selectedNode={nodes[0]}
                            chatHistories={currentHistories}
                        />
                    );
                    expect(screen.getByText('Streamed answer completed off-window.')).toBeInTheDocument();

                    // 4. Stopping global audio lets card 0 unmount when jumping off-window again
                    act(() => {
                        stopGlobalAudio();
                    });
                    rerender(
                        <DetailsPanel
                            {...baseProps}
                            selectedNode={nodes[5]}
                            chatHistories={currentHistories}
                        />
                    );
                    expect(document.getElementById('magazine-card-scene-1::artist-0-us')?.getAttribute('data-panel-placeholder')).toBe('true');
                } finally {
                    stopGlobalAudio();
                    playSpy.mockRestore();
                    mockedStream.mockReset();
                }
            });

            it('wraps core presentation components in React.memo and preserves live updates on Zine cards', () => {
                const memoSymbol = Symbol.for('react.memo');
                expect((DetailsPanel as any).$$typeof).toBe(memoSymbol);
                expect((NodeDetailsCard as any).$$typeof).toBe(memoSymbol);
                expect((GravityReadout as any).$$typeof).toBe(memoSymbol);
                expect((AudioPreviewPlayer as any).$$typeof).toBe(memoSymbol);
                expect((AlbumAudioPreviewButton as any).$$typeof).toBe(memoSymbol);
                expect((GraphPage as any).$$typeof).toBe(memoSymbol);

                const { nodes, cache } = buildNodes(2);
                const onTogglePin = vi.fn();
                const { rerender } = render(
                    <DetailsPanel
                        selectedNode={nodes[0]}
                        activeNodes={nodes}
                        detailsCache={cache}
                        loadingNodeIds={new Set<string>()}
                        onTogglePinNode={onTogglePin}
                        pinnedNodes={new Set<string>()}
                        onRefreshNode={vi.fn()}
                        error={null}
                        systemError={null}
                        graphData={{ nodes, links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Artist 0']}
                        onAddArtist={vi.fn()}
                        isCollapsed={false}
                        onToggleCollapse={vi.fn()}
                        isSmallScreen={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        isGlobalLoading={false}
                        onCancelGlobalLoading={vi.fn()}
                        unreadCount={0}
                        isActive={true}
                        isMagazineViewOpen={true}
                        onMagazineViewToggle={vi.fn()}
                        chatHistories={new Map()}
                        onUpdateChatHistories={vi.fn()}
                        onAddToStack={vi.fn()}
                    />
                );

                // Pinning card 0 updates card 0 immediately, while updating detailsCache for card 1 updates card 1 live
                const nextCache = new Map(cache);
                const updatedCard1: NodeDetails = {
                    ...cache.get('artist-1-us')!,
                    summary: 'Updated live summary for Artist 1 under React.memo.',
                };
                nextCache.set('artist-1-us', updatedCard1);

                rerender(
                    <DetailsPanel
                        selectedNode={nodes[0]}
                        activeNodes={nodes}
                        detailsCache={nextCache}
                        loadingNodeIds={new Set<string>()}
                        onTogglePinNode={onTogglePin}
                        pinnedNodes={new Set<string>(['artist-0-us'])}
                        onRefreshNode={vi.fn()}
                        error={null}
                        systemError={null}
                        graphData={{ nodes, links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Artist 0']}
                        onAddArtist={vi.fn()}
                        isCollapsed={false}
                        onToggleCollapse={vi.fn()}
                        isSmallScreen={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        isGlobalLoading={false}
                        onCancelGlobalLoading={vi.fn()}
                        unreadCount={0}
                        isActive={true}
                        isMagazineViewOpen={true}
                        onMagazineViewToggle={vi.fn()}
                        chatHistories={new Map()}
                        onUpdateChatHistories={vi.fn()}
                        onAddToStack={vi.fn()}
                    />
                );

                expect(screen.getByTitle('Unpin Card')).toBeInTheDocument();
                expect(screen.getByText('Updated live summary for Artist 1 under React.memo.')).toBeInTheDocument();
            });
        });

        describe('Pass 10.2.1: Desktop Close Zine Instant Windowing, Scroll Reset & Fixed Header', () => {
            const buildNodes = (count: number) => {
                const nodes: Node[] = Array.from({ length: count }, (_, idx) => ({
                    id: `artist-${idx}-us`,
                    canonicalId: `artist-${idx}-us`,
                    type: 'artist' as const,
                    group: 1,
                    label: `Artist ${idx}`,
                    isSeed: idx === 0,
                }));
                const cache = new Map<string, NodeDetails>();
                nodes.forEach((n, idx) => {
                    cache.set(n.id, {
                        summary: `Artist ${idx} detailed biography for desktop close zine verification.`,
                        details: { artist: `Artist ${idx}`, genre: 'Post-Hardcore', origin: 'Washington, D.C.' },
                        discography: [{ albumName: `Record ${idx}`, releaseYear: '1994', itunesCollectionId: 1000 + idx }],
                        links: [],
                    });
                });
                return { nodes, cache };
            };

            it('unmounts off-window cards on Frame 1 of desktop Close Zine, avoids opacity-0 / min-w-[100vw] and off-window buildQaChipPlan, and resets scrollTop to 0', () => {
                const chipSpy = vi.spyOn(qaContextBuilder, 'buildQaChipPlan');
                try {
                    const { nodes, cache } = buildNodes(10);
                    const baseProps = {
                        activeNodes: nodes,
                        detailsCache: cache,
                        loadingNodeIds: new Set<string>(),
                        onTogglePinNode: vi.fn(),
                        pinnedNodes: new Set<string>(),
                        onRefreshNode: vi.fn(),
                        error: null,
                        systemError: null,
                        graphData: { nodes, links: [] },
                        libraryArtists: [],
                        seedArtists: ['Artist 0'],
                        onAddArtist: vi.fn(),
                        isCollapsed: false,
                        onToggleCollapse: vi.fn(),
                        isSmallScreen: false,
                        onNodeClick: vi.fn(),
                        onNavigate: vi.fn(),
                        isGlobalLoading: false,
                        onCancelGlobalLoading: vi.fn(),
                        unreadCount: 0,
                        isActive: true,
                        onMagazineViewToggle: vi.fn(),
                        chatHistories: new Map<string, ChatMessage[]>(),
                        onUpdateChatHistories: vi.fn(),
                        onAddToStack: vi.fn(),
                    };

                    const { container, rerender } = render(
                        <DetailsPanel
                            {...baseProps}
                            selectedNode={nodes[0]}
                            isMagazineViewOpen={true}
                        />
                    );

                    const scrollContainer = container.querySelector('#magazine-scroll-container') as HTMLDivElement;
                    expect(scrollContainer).toBeTruthy();
                    scrollContainer.scrollTop = 1200;
                    expect(scrollContainer.scrollTop).toBe(1200);
                    expect(chipSpy).not.toHaveBeenCalled();

                    chipSpy.mockClear();

                    // Close Zine without advancing any timers: panel mode and windowing must engage on Frame 1
                    rerender(
                        <DetailsPanel
                            {...baseProps}
                            selectedNode={nodes[0]}
                            isMagazineViewOpen={false}
                        />
                    );

                    const cardsContainer = screen.getByTestId('deep-cut-cards-container');
                    expect(cardsContainer.className).toContain('flex ');
                    expect(cardsContainer.className).not.toContain('min-w-[100vw]');
                    expect(cardsContainer.className).not.toContain('opacity-0');

                    expect(document.getElementById('magazine-card-artist-0-us')?.getAttribute('data-panel-placeholder')).toBeNull();
                    expect(document.getElementById('magazine-card-artist-1-us')?.getAttribute('data-panel-placeholder')).toBeNull();
                    for (let i = 2; i < 10; i++) {
                        expect(document.getElementById(`magazine-card-artist-${i}-us`)?.getAttribute('data-panel-placeholder')).toBe('true');
                    }

                    const calledNodeIds = chipSpy.mock.calls.map((call) => call[0]?.id);
                    expect(calledNodeIds.length).toBeGreaterThan(0);
                    expect(calledNodeIds.every((id) => id === 'artist-0-us' || id === 'artist-1-us')).toBe(true);
                    expect(scrollContainer.scrollTop).toBe(0);
                } finally {
                    chipSpy.mockRestore();
                }
            });

            it('keeps desktop Header at fixed h-16 height without transition-all and preserves print:hidden while Zine is open', () => {
                const { container } = render(
                    <Header
                        user={null}
                        view="graph"
                        projectName="My Chemical Romance + Jean-Michel Jarre + KETTAMA"
                        isSmallScreen={false}
                        isMagazineViewOpen={true}
                        stackCount={0}
                        isStackNew={false}
                        onOpenStack={vi.fn()}
                        onNavigate={vi.fn()}
                        onLogout={vi.fn()}
                        onDeleteAccount={vi.fn()}
                        isProfileOpen={false}
                        setIsProfileOpen={vi.fn()}
                        isDeleteAccountModalOpen={false}
                        setIsDeleteAccountModalOpen={vi.fn()}
                        isMenuOpen={false}
                        setIsMenuOpen={vi.fn()}
                    />
                );

                const headerEl = container.querySelector('header');
                expect(headerEl).toBeTruthy();
                expect(headerEl!.className).toContain('h-16');
                expect(headerEl!.className).toContain('md:flex');
                expect(headerEl!.className).toContain('transition-opacity');
                expect(headerEl!.className).toContain('print:hidden');
                expect(headerEl!.className).not.toContain('h-0');
                expect(headerEl!.className).not.toContain('transition-all');
            });

            it('renders content-sized "What is the connection to..." trigger on mobile with a wide Design-System listbox popover and aligned Zine clearance', () => {
                const rhNode = { id: 'radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist' as const, group: 1, label: 'Radiohead', isSeed: true };
                const longPeerNode = {
                    id: 'the-world-is-a-beautiful-place-us',
                    canonicalId: 'the-world-is-a-beautiful-place-us',
                    type: 'artist' as const,
                    group: 1,
                    label: 'The World Is A Beautiful Place & I Am No Longer Afraid to Die',
                };
                const onSendMessage = vi.fn();

                const { container } = render(
                    <NodeDetailsCard
                        node={rhNode}
                        details={{ summary: 'British art rock.', details: { artist: 'Radiohead', genre: 'Art Rock', origin: 'UK', founded: '1985' }, links: [] }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{
                            nodes: [rhNode, longPeerNode],
                            links: [{ source: 'radiohead-gb', target: longPeerNode.id, value: 1, weight: 0.8 }],
                        }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead']}
                        onAddArtist={vi.fn()}
                        isSmallScreen={true}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={vi.fn()}
                        onNavigate={vi.fn()}
                        chatHistory={[]}
                        onSendMessage={onSendMessage}
                        isChatLoading={false}
                        chatMode="instant"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={0}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                    />
                );

                // Trigger pill is content-sized on mobile with truncate label and shrink-0 chevron
                const trigger = screen.getByRole('button', { name: 'What is the connection to' });
                expect(trigger.className).toContain('w-fit');
                expect(trigger.className).toContain('max-w-full');
                expect(trigger.className).toContain('inline-flex');
                expect(trigger.className).toContain('items-center');
                expect(trigger.className).toContain('gap-2');
                expect(trigger.className.split(/\s+/)).not.toContain('w-full');
                const triggerLabel = trigger.querySelector('span');
                expect(triggerLabel?.className).toContain('truncate');
                const chevron = trigger.querySelector('.material-symbols-outlined');
                expect(chevron?.className).toContain('shrink-0');

                // Clicking opens a Design-System listbox popover (min-w-60, max-w-full, no overflow-hidden on absolute shell)
                fireEvent.click(trigger);
                const listbox = screen.getByRole('listbox', { name: 'Select artist to compare' });
                expect(listbox.className).toContain('min-w-60');
                expect(listbox.className).toContain('max-w-full');
                expect(listbox.className).toContain('rounded-xl');
                expect(listbox.className).toContain('bg-zinc-950');
                expect(listbox.className).not.toContain('overflow-hidden');

                // Escape closes cleanly
                fireEvent.keyDown(document, { key: 'Escape' });
                expect(screen.queryByRole('listbox', { name: 'Select artist to compare' })).not.toBeInTheDocument();

                // Re-open and select peer dispatches connection question and closes
                fireEvent.click(trigger);
                const option = screen.getByRole('option', { name: longPeerNode.label });
                fireEvent.click(option);
                expect(onSendMessage).toHaveBeenCalledWith(`What is the connection to ${longPeerNode.label}?`);
                expect(screen.queryByRole('listbox', { name: 'Select artist to compare' })).not.toBeInTheDocument();

                // Scrollable panel container enforces md:pb-20 and +9.5rem mobile bottom padding
                const scrollInner = container.querySelector('.min-h-full');
                expect(scrollInner?.className).toContain('pb-[calc(env(safe-area-inset-bottom)+9.5rem)]');
                expect(scrollInner?.className).toContain('md:pb-20');
                expect(scrollInner?.className).not.toContain('sm:pb-20');

                // Mobile DetailsPanel Zine button wrapper uses +5.5rem clearance (lifted by active audio pill offset)
                const detailsPanelSrc = fs.readFileSync(path.resolve(__dirname, './DetailsPanel.tsx'), 'utf-8');
                expect(detailsPanelSrc).toContain("bottom-[calc(env(safe-area-inset-bottom)+5.5rem+var(--zcene-audio-pill-offset,0px))]");
            });

            it('auto-links on-board artists in Instant and Deep Web assistant Q&A replies with case-sensitive, diacritic-aware, dimmed-duplicate-safe routing', () => {
                // 1. Pure tokenizer unit checks: case-sensitive anti-misfire, diacritics, punctuation, possessives, longest-match
                const blurNode: Node = { id: 'scene-1::blur-gb', canonicalId: 'blur-gb', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Blur', group: 2 };
                const pulpNode: Node = { id: 'scene-1::pulp-gb', canonicalId: 'pulp-gb', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Pulp', group: 2 };
                const sigurNode: Node = { id: 'scene-1::sigur-ros-is', canonicalId: 'sigur-ros-is', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Sigur Rós', group: 2 };
                const remNode: Node = { id: 'scene-1::rem-us', canonicalId: 'rem-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'R.E.M.', group: 2 };
                const pumpkinsShort: Node = { id: 'scene-1::smashing-pumpkins-us', canonicalId: 'smashing-pumpkins-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Smashing Pumpkins', group: 2 };
                const pumpkinsFull: Node = { id: 'scene-1::the-smashing-pumpkins-us', canonicalId: 'the-smashing-pumpkins-us', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'The Smashing Pumpkins', group: 2 };
                const selfNode: Node = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Radiohead', isSeed: true, isSceneSeed: true, group: 1 };

                const index = buildQaArtistLinkIndex({
                    artistGraphNodes: [selfNode, blurNode, pulpNode, sigurNode, remNode, pumpkinsShort, pumpkinsFull],
                    currentNode: selfNode,
                    activeSceneId: 'scene-1',
                });

                const sampleText =
                    "Radiohead blurred the line between Blur and pulp fiction, toured with R.E.M. and Sigur Ros, and echoed The Smashing Pumpkins's, Sigur Rós's, Blur, and The Smashing Pumpkins dynamics.";
                const tokens = tokenizeQaMessageWithArtistLinks(sampleText, index);
                const linkedArtists = tokens.filter((t): t is { type: 'artist'; text: string; node: Node } => t.type === 'artist');

                // Self-reference "Radiohead", lowercase "pulp" / "blurred", AND repeated mentions in the same message (including "The Smashing Pumpkins" not falling through to "Smashing Pumpkins" or second "Sigur Rós"/"Blur") stay plain text
                expect(linkedArtists.map(t => t.text)).toEqual([
                    'Blur',
                    'R.E.M.',
                    'Sigur Ros',
                    'The Smashing Pumpkins',
                ]);
                expect(linkedArtists[3].node.id).toBe('scene-1::the-smashing-pumpkins-us');
                expect(tokens.map(t => t.text).join('')).toBe(sampleText);

                // 2. Multi-scene dimmed-duplicate resolution + Deep Cuts-first fallback + component rendering
                const rhScene1: Node = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', sceneIndex: 0, type: 'artist', label: 'Radiohead', isSeed: true, isSceneSeed: true, group: 1 };
                const rhScene2Dimmed: Node = { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'Radiohead', isSeed: true, isSceneSeed: true, group: 1 };
                const madballScene2Dimmed: Node = { id: 'scene-2::madball-us', canonicalId: 'madball-us', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'Madball', isSeed: true, isSceneSeed: true, group: 1 };
                const madballScene3: Node = { id: 'scene-3::madball-us', canonicalId: 'madball-us', sceneId: 'scene-3', sceneIndex: 2, type: 'artist', label: 'Madball', isSeed: true, isSceneSeed: true, group: 1 };
                const caveInScene2: Node = { id: 'scene-2::cave-in-us', canonicalId: 'cave-in-us', sceneId: 'scene-2', sceneIndex: 1, type: 'artist', label: 'Cave In', group: 2 };
                const solelyDimmedSceneNode: Node = { id: 'scene-4::biohazard-us', canonicalId: 'biohazard-us', sceneId: 'scene-4', sceneIndex: 3, type: 'artist', label: 'Biohazard', group: 2 };

                const onNodeClick = vi.fn();
                const allBoardArtists = [rhScene1, rhScene2Dimmed, madballScene2Dimmed, madballScene3, caveInScene2, solelyDimmedSceneNode];
                const dimmedDupSet = new Set(['scene-2::radiohead-gb', 'scene-2::madball-us']);
                const dimmedScenes = ['scene-4'];

                const { rerender } = render(
                    <NodeDetailsCard
                        node={caveInScene2}
                        details={{ summary: 'Spacey post-hardcore.', details: { artist: 'Cave In', genre: 'Post-Hardcore', origin: 'US', founded: '1995' }, links: [] }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{ nodes: allBoardArtists, links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead', 'Madball']}
                        onAddArtist={vi.fn()}
                        isSmallScreen={false}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={onNodeClick}
                        onNavigate={vi.fn()}
                        chatHistory={[
                            { role: 'user', text: 'How does Cave In connect to Radiohead and Madball?', timestamp: 1000 },
                            { role: 'model', text: "Cave In bridges Radiohead's atmosphere, Madball's grit, Biohazard's heaviness, and later echoed Radiohead and Madball again.", timestamp: 1001 },
                            { role: 'model', text: 'Streaming partial Radiohead', timestamp: 1002 },
                        ]}
                        isChatLoading={true}
                        chatMode="live"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={1}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                        activeSceneId="scene-2"
                        artistGraphNodes={allBoardArtists}
                        dimmedSceneIds={dimmedScenes}
                        dimmedDuplicateNodeIds={dimmedDupSet}
                    />
                );

                // User message is never linkified; streaming final model message is deferred while isChatLoading=true
                expect(screen.getAllByTestId('qa-artist-link-radiohead-gb')).toHaveLength(1);

                // Settled model message links Radiohead (bright scene-1 copy, not dimmed scene-2), Madball (bright scene-3 copy, not dimmed scene-2), and Biohazard (Deep Cuts-first fallback even when sole scene-4 is dimmed)
                const rhLink = screen.getByTestId('qa-artist-link-radiohead-gb');
                expect(rhLink.getAttribute('data-resolved-node-id')).toBe('scene-1::radiohead-gb');
                expect(rhLink.className).toContain('text-primary');
                fireEvent.click(rhLink);
                expect(onNodeClick).toHaveBeenCalledWith(rhScene1, true);

                const madballLink = screen.getByTestId('qa-artist-link-madball-us');
                expect(madballLink.getAttribute('data-resolved-node-id')).toBe('scene-3::madball-us');
                fireEvent.click(madballLink);
                expect(onNodeClick).toHaveBeenCalledWith(madballScene3, true);

                const biohazardLink = screen.getByTestId('qa-artist-link-biohazard-us');
                expect(biohazardLink.getAttribute('data-resolved-node-id')).toBe('scene-4::biohazard-us');
                fireEvent.click(biohazardLink);
                expect(onNodeClick).toHaveBeenCalledWith(solelyDimmedSceneNode, true);

                // Current artist "Cave In" is never self-linked
                expect(screen.queryByTestId('qa-artist-link-cave-in-us')).not.toBeInTheDocument();

                // Once streaming finishes (isChatLoading=false), final model reply activates its artist link too
                rerender(
                    <NodeDetailsCard
                        node={caveInScene2}
                        details={{ summary: 'Spacey post-hardcore.', details: { artist: 'Cave In', genre: 'Post-Hardcore', origin: 'US', founded: '1995' }, links: [] }}
                        isLoading={false}
                        isGlobalLoading={false}
                        graphData={{ nodes: allBoardArtists, links: [] }}
                        libraryArtists={[]}
                        seedArtists={['Radiohead', 'Madball']}
                        onAddArtist={vi.fn()}
                        isSmallScreen={false}
                        onTogglePin={vi.fn()}
                        isPinned={false}
                        onNodeClick={onNodeClick}
                        onNavigate={vi.fn()}
                        chatHistory={[
                            { role: 'user', text: 'How does Cave In connect to Radiohead and Madball?', timestamp: 1000 },
                            { role: 'model', text: "Cave In bridges Radiohead's atmosphere, Madball's grit, Biohazard's heaviness, and later echoed Radiohead and Madball again.", timestamp: 1001 },
                            { role: 'model', text: 'Streaming partial Radiohead', timestamp: 1002 },
                        ]}
                        isChatLoading={false}
                        chatMode="live"
                        onChatModeChange={vi.fn()}
                        liveMessageCount={1}
                        onAddToStack={vi.fn()}
                        isGuest={false}
                        activeSceneId="scene-2"
                        artistGraphNodes={allBoardArtists}
                        dimmedSceneIds={dimmedScenes}
                        dimmedDuplicateNodeIds={dimmedDupSet}
                    />
                );
                expect(screen.getAllByTestId('qa-artist-link-radiohead-gb')).toHaveLength(2);
            });
        });

        describe('Adaptive Discography Headers & ESSENTIAL Badges', () => {
            const makeCardProps = (node: any, details: any) => ({
                node,
                details,
                isLoading: false,
                isGlobalLoading: false,
                graphData: { nodes: [node], links: [] } as any,
                libraryArtists: [],
                seedArtists: [],
                onAddArtist: vi.fn(),
                isSmallScreen: false,
                onTogglePin: vi.fn(),
                isPinned: false,
                onNodeClick: vi.fn(),
                onNavigate: vi.fn(),
                chatHistory: [],
                onSendMessage: vi.fn(),
                isChatLoading: false,
                chatMode: 'instant' as const,
                onChatModeChange: vi.fn(),
                liveMessageCount: 0,
                onAddToStack: vi.fn(),
                isGuest: false,
            });

            it('renders adaptive headers: Discography for modern & neoclassical artists, Selected Works for pre-recording classical composers, and Key Catalog Releases for labels', () => {
                const { rerender } = render(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'radiohead-gb', type: 'artist', label: 'Radiohead', group: 1 },
                            {
                                summary: 'English experimental rock band formed in Oxfordshire in 1985.',
                                details: { artist: 'Radiohead', genre: 'Alternative Rock', origin: 'UK', founded: '1985' },
                                discography: [{ albumName: 'OK Computer', releaseYear: '1997' }],
                                links: [],
                            }
                        )}
                    />
                );
                expect(screen.getByText('Selected Works')).toBeInTheDocument();

                rerender(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'wolfgang-amadeus-mozart-at', type: 'artist', label: 'Wolfgang Amadeus Mozart', group: 1 },
                            {
                                summary: 'Austrian Classical-era composer born in Salzburg in 1756.',
                                details: { artist: 'Wolfgang Amadeus Mozart', genre: 'Classical', origin: 'Austria', founded: '1756' },
                                discography: [{ albumName: 'Symphony No. 40 in G minor, K. 550', releaseYear: '1788' }],
                                links: [],
                            }
                        )}
                    />
                );
                expect(screen.getByText('Selected Works')).toBeInTheDocument();

                rerender(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'max-richter-gb', type: 'artist', label: 'Max Richter', group: 1 },
                            {
                                summary: 'German-British neoclassical composer born in 1966.',
                                details: { artist: 'Max Richter', genre: 'Neoclassical', origin: 'UK', founded: '1966' },
                                discography: [{ albumName: 'The Blue Notebooks', releaseYear: '2004' }],
                                links: [],
                            }
                        )}
                    />
                );
                expect(screen.getByText('Selected Works')).toBeInTheDocument();

                rerender(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'dischord', type: 'label', label: 'Dischord Records', group: 1 },
                            {
                                summary: 'Washington, D.C. independent hardcore punk label founded in 1980.',
                                details: { artist: 'Dischord Records', genre: 'Hardcore Punk', origin: 'USA', founded: '1980' },
                                discography: [{ albumName: 'Minor Threat', releaseYear: '1981' }],
                                links: [],
                            }
                        )}
                    />
                );
                expect(screen.getByText('Key Catalog Releases')).toBeInTheDocument();
            });

            it('hides ESSENTIAL badges when catalog has <= 3 items, caps at 2 badges in chronological order when >= 4 items, degrades gracefully on legacy docs, and omits badges on labels', () => {
                // 1. <= 3 items: 0 badges even if flagged isEssential: true
                const { rerender } = render(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'short-catalog-us', type: 'artist', label: 'Short Catalog', group: 1 },
                            {
                                summary: 'Short catalog artist formed in 1995.',
                                details: { artist: 'Short Catalog', genre: 'Indie Rock', origin: 'USA', founded: '1995' },
                                discography: [
                                    { albumName: 'First', releaseYear: '1996', isEssential: true },
                                    { albumName: 'Second', releaseYear: '1998', isEssential: true },
                                    { albumName: 'Third', releaseYear: '2000' },
                                ],
                                links: [],
                            }
                        )}
                    />
                );
                expect(screen.queryByText('Essential')).not.toBeInTheDocument();

                // 2. >= 4 items with 4 flags: strictly caps at 2 badges in chronological order with print: monochrome classes
                rerender(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'madball-us', type: 'artist', label: 'Madball', group: 1 },
                            {
                                summary: 'New York hardcore institution formed in 1988.',
                                details: { artist: 'Madball', genre: 'Hardcore Punk', origin: 'USA', founded: '1988' },
                                discography: [
                                    { albumName: 'Ball of Destruction', releaseYear: '1989', isEssential: true },
                                    { albumName: 'Demonstrating My Style', releaseYear: '1996', isEssential: true },
                                    { albumName: 'Look My Way', releaseYear: '1998', isEssential: true },
                                    { albumName: 'Hold It Down', releaseYear: '2000', isEssential: true },
                                ],
                                links: [],
                            }
                        )}
                    />
                );
                const badges = screen.getAllByText('Essential');
                expect(badges).toHaveLength(2);
                expect(screen.getByTestId('discography-essential-badge-0')).toBeInTheDocument();
                expect(screen.getByTestId('discography-essential-badge-1')).toBeInTheDocument();
                expect(screen.queryByTestId('discography-essential-badge-2')).not.toBeInTheDocument();
                expect(badges[0].className).toContain('print:bg-transparent');
                expect(badges[0].className).toContain('print:text-zinc-700');

                // Chronological order preserved
                const row0 = screen.getByTestId('essential-listening-row-0');
                const row1 = screen.getByTestId('essential-listening-row-1');
                const row2 = screen.getByTestId('essential-listening-row-2');
                const row3 = screen.getByTestId('essential-listening-row-3');
                expect(row0.textContent).toContain('Ball of Destruction');
                expect(row1.textContent).toContain('Demonstrating My Style');
                expect(row2.textContent).toContain('Look My Way');
                expect(row3.textContent).toContain('Hold It Down');

                // 3. Legacy cached artist without isEssential renders 0 badges cleanly
                rerender(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'legacy-artist-us', type: 'artist', label: 'Legacy Artist', group: 1 },
                            {
                                summary: 'Legacy cached artist without essential flags.',
                                details: { artist: 'Legacy Artist', genre: 'Emo', origin: 'USA', founded: '1994' },
                                discography: [
                                    { albumName: 'Record 1', releaseYear: '1995' },
                                    { albumName: 'Record 2', releaseYear: '1997' },
                                    { albumName: 'Record 3', releaseYear: '1999' },
                                    { albumName: 'Record 4', releaseYear: '2001' },
                                ],
                                links: [],
                            }
                        )}
                    />
                );
                expect(screen.getByText('Selected Works')).toBeInTheDocument();
                expect(screen.queryByText('Essential')).not.toBeInTheDocument();

                // 4. Label with >= 4 releases renders 0 ESSENTIAL badges even if flagged
                rerender(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'vagrant', type: 'label', label: 'Vagrant Records', group: 1 },
                            {
                                summary: 'Independent record label founded in 1996.',
                                details: { artist: 'Vagrant Records', genre: 'Emo', origin: 'USA', founded: '1996' },
                                discography: [
                                    { albumName: 'Rel 1', releaseYear: '1997', isEssential: true },
                                    { albumName: 'Rel 2', releaseYear: '1999', isEssential: true },
                                    { albumName: 'Rel 3', releaseYear: '2001' },
                                    { albumName: 'Rel 4', releaseYear: '2003' },
                                ],
                                links: [],
                            }
                        )}
                    />
                );
                expect(screen.getByText('Key Catalog Releases')).toBeInTheDocument();
                expect(screen.queryByText('Essential')).not.toBeInTheDocument();
            });

            it('resolves classical Hero audio preview via heroItunesCollectionId, blocks orchestra itunesArtistId write-back, and suppresses row play buttons on Selected Works without affecting modern or neoclassical artists', async () => {
                clearPreviewMemoryCacheForTests();
                stopGlobalAudio();

                const playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(async function(this: any) {
                    Object.defineProperty(this, 'paused', { value: false, configurable: true });
                    this.dispatchEvent(new Event('play'));
                });
                const pauseSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(function(this: any) {
                    Object.defineProperty(this, 'paused', { value: true, configurable: true });
                    this.dispatchEvent(new Event('pause'));
                });
                const fetchMock = vi.fn().mockImplementation(async (input: any) => {
                    const url = String(input);
                    if (url.includes('lookup?id=1452189999&entity=song')) {
                        return {
                            ok: true,
                            status: 200,
                            json: async () => ({
                                results: [{
                                    wrapperType: 'track',
                                    kind: 'song',
                                    artistId: 999888777, // Orchestra/conductor performer ID
                                    collectionId: 1452189999,
                                    trackName: 'Symphony No. 5 in C minor: I. Allegro con brio',
                                    collectionName: 'Beethoven: Symphonies Nos. 1-9',
                                    previewUrl: 'https://audio-ssl.itunes.apple.com/beethoven-5.m4a',
                                }],
                            }),
                        };
                    }
                    return { ok: true, status: 200, json: async () => ({ results: [] }) };
                });
                const originalFetch = global.fetch;
                global.fetch = fetchMock as any;

                try {
                    const beethovenDetails: any = {
                        summary: 'German Classical and Romantic composer.',
                        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/beethoven/600x600bb.jpg',
                        itunesArtistId: null,
                        heroItunesCollectionId: 1452189999,
                        details: { artist: 'Ludwig van Beethoven', genre: 'Classical', origin: 'Germany', founded: '1770' },
                        discography: [
                            { albumName: 'Symphony No. 5 in C minor, Op. 67', releaseYear: '1808', isEssential: true },
                            { albumName: 'Symphony No. 9 in D minor, Op. 125', releaseYear: '1824', isEssential: true },
                            { albumName: 'Piano Sonata No. 14', releaseYear: '1802' },
                            { albumName: 'String Quartet No. 14, Op. 131', releaseYear: '1826' },
                        ],
                        links: [],
                    };

                    const { rerender } = render(
                        <NodeDetailsCard
                            {...makeCardProps(
                                { id: 'ludwig-van-beethoven-de', type: 'artist', label: 'Ludwig van Beethoven', group: 1 },
                                beethovenDetails
                            )}
                        />
                    );

                    expect(fetchMock).not.toHaveBeenCalled();

                    await act(async () => {
                        fireEvent.click(screen.getByTestId('audio-preview-button'));
                    });

                    await waitFor(() => {
                        expect(fetchMock).toHaveBeenCalledTimes(1);
                    });
                    await waitFor(() => {
                        expect(screen.getByTestId('audio-preview-button')).toHaveAttribute('aria-label', 'Pause Preview');
                    });
                    act(() => {
                        audioController.pause();
                    });
                    expect(fetchMock.mock.calls[0][0]).toBe('https://itunes.apple.com/lookup?id=1452189999&entity=song&limit=5&country=DE');

                    // Hero 30s audio preview button is playable, row play buttons are suppressed, Essential badges remain visible
                    expect(await screen.findByRole('button', { name: /Play 30s Audio Preview: Symphony No. 5 in C minor/i })).toBeInTheDocument();
                    expect(screen.getByText('Selected Works')).toBeInTheDocument();
                    expect(screen.getAllByText('Essential')).toHaveLength(2);
                    expect(screen.queryByRole('button', { name: /Play 30s preview for /i })).not.toBeInTheDocument();
                    // Orchestra artistId must never contaminate the composer details object
                    expect(beethovenDetails.itunesArtistId).toBeNull();

                    // Post-1920 neoclassical artist (Max Richter 1966) keeps Discography header and row play buttons
                    rerender(
                        <NodeDetailsCard
                            {...makeCardProps(
                                { id: 'max-richter-gb', type: 'artist', label: 'Max Richter', group: 1 },
                                {
                                    summary: 'British contemporary composer blending classical and electronic music.',
                                    imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/richter/600x600bb.jpg',
                                    itunesArtistId: 55112233,
                                    details: { artist: 'Max Richter', genre: 'Neoclassical', origin: 'UK', founded: '1966' },
                                    discography: [
                                        { albumName: 'Memoryhouse', releaseYear: '2002', itunesCollectionId: 101 },
                                        { albumName: 'The Blue Notebooks', releaseYear: '2004', itunesCollectionId: 102, isEssential: true },
                                        { albumName: 'Songs from Before', releaseYear: '2006', itunesCollectionId: 103 },
                                        { albumName: 'Infra', releaseYear: '2010', itunesCollectionId: 104 },
                                    ],
                                    links: [],
                                }
                            )}
                        />
                    );
                    expect(screen.getByText('Selected Works')).toBeInTheDocument();
                    expect(screen.getAllByRole('button', { name: /Play 30s preview for /i })).toHaveLength(4);
                } finally {
                    stopGlobalAudio();
                    clearPreviewMemoryCacheForTests();
                    global.fetch = originalFetch;
                    playSpy.mockRestore();
                    pauseSpy.mockRestore();
                }
            });

            it('defensively sorts already-persisted out-of-order Selected Works chronologically while preserving Essential badges and leaving Label catalog order untouched', () => {
                const { rerender } = render(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'franz-liszt-hu', type: 'artist', label: 'Franz Liszt', group: 1 },
                            {
                                summary: 'Hungarian Romantic composer and virtuoso pianist.',
                                details: { artist: 'Franz Liszt', genre: 'Classical', origin: 'Raiding, Austria', founded: '1811' },
                                discography: [
                                    { albumName: 'Undated Sketch', releaseYear: '' },
                                    { albumName: 'Transcendental Etudes', releaseYear: '1852' },
                                    { albumName: 'Piano Sonata in B minor', releaseYear: '1853', isEssential: true },
                                    { albumName: 'Les Preludes', releaseYear: '1854' },
                                    { albumName: 'Hungarian Rhapsodies', releaseYear: '1853' },
                                    { albumName: 'Faust Symphony', releaseYear: '1857', isEssential: true },
                                ],
                                links: [],
                            }
                        )}
                    />
                );

                // Click "Show 1 more" to reveal all 6 rows cleanly in DOM order
                fireEvent.click(screen.getByTestId('essential-listening-toggle'));

                expect(screen.getByText('Selected Works')).toBeInTheDocument();
                expect(screen.getAllByText('Essential')).toHaveLength(2);
                const orderedTitles = [
                    'Transcendental Etudes',
                    'Piano Sonata in B minor',
                    'Hungarian Rhapsodies',
                    'Les Preludes',
                    'Faust Symphony',
                    'Undated Sketch',
                ];
                orderedTitles.forEach((title, idx) => {
                    expect(screen.getByTestId(`essential-listening-row-${idx}`).textContent).toContain(title);
                });
                // Essential badges follow the sorted positions (indices 1 and 4)
                expect(screen.getByTestId('discography-essential-badge-1')).toBeInTheDocument();
                expect(screen.getByTestId('discography-essential-badge-4')).toBeInTheDocument();
                expect(screen.queryByTestId('discography-essential-badge-0')).not.toBeInTheDocument();

                // Label Key Catalog Releases preserves curated order without chronological re-sorting
                rerender(
                    <NodeDetailsCard
                        {...makeCardProps(
                            { id: 'artaria', type: 'label', label: 'Artaria', group: 1 },
                            {
                                summary: 'Historic Vienna music publishing house founded in 1770.',
                                details: { artist: 'Artaria', genre: 'Classical', origin: 'Vienna, Austria', founded: '1770' },
                                discography: [
                                    { albumName: 'Later Release', releaseYear: '1805' },
                                    { albumName: 'Earlier Release', releaseYear: '1785' },
                                ],
                                links: [],
                            }
                        )}
                    />
                );
                expect(screen.getByText('Key Catalog Releases')).toBeInTheDocument();
                expect(screen.getByTestId('essential-listening-row-0').textContent).toContain('Later Release');
                expect(screen.getByTestId('essential-listening-row-1').textContent).toContain('Earlier Release');
            });

            it('opens Gravity +1 overflow popover above Zine View overlay (z-index 1060) and switches active root comparison cleanly in both Zine View and Deep Cuts', () => {
                const sakamotoRoot: Node = {
                    id: 'scene-1::ryuichi-sakamoto-jp',
                    canonicalId: 'ryuichi-sakamoto-jp',
                    sceneId: 'scene-1',
                    type: 'artist',
                    group: 1,
                    label: 'Ryuichi Sakamoto',
                    isSeed: true,
                    isSceneSeed: true,
                };
                const madballRoot: Node = {
                    id: 'scene-2::madball-us',
                    canonicalId: 'madball-us',
                    sceneId: 'scene-2',
                    type: 'artist',
                    group: 1,
                    label: 'Madball',
                    isSeed: true,
                    isSceneSeed: true,
                };
                const beethovenRoot: Node = {
                    id: 'scene-3::ludwig-van-beethoven-de',
                    canonicalId: 'ludwig-van-beethoven-de',
                    sceneId: 'scene-3',
                    type: 'artist',
                    group: 1,
                    label: 'Ludwig van Beethoven',
                    isSeed: true,
                    isSceneSeed: true,
                };
                const cherubiniNode: Node = {
                    id: 'scene-3::luigi-cherubini-it',
                    canonicalId: 'luigi-cherubini-it',
                    sceneId: 'scene-3',
                    type: 'artist',
                    group: 2,
                    label: 'Luigi Cherubini',
                };

                const graphData = {
                    nodes: [sakamotoRoot, madballRoot, beethovenRoot, cherubiniNode],
                    links: [
                        { source: beethovenRoot.id, target: cherubiniNode.id, value: 1 },
                        { source: sakamotoRoot.id, target: beethovenRoot.id, value: 1, type: 'sonic_lineage' as const },
                    ],
                };

                const scenes: ProjectScene[] = [
                    {
                        id: 'scene-1',
                        sceneId: 'scene-1',
                        sceneIndex: 0,
                        title: 'Tokyo Avant Pop',
                        seedArtists: 'Ryuichi Sakamoto',
                        curatedSeedArtists: 'Ryuichi Sakamoto',
                        seedIds: ['ryuichi-sakamoto-jp'],
                        discoveryFilters: {},
                        synthesisRationale: '',
                        centerOffset: { x: 0, y: 0 },
                        updatedAt: 0,
                        status: 'completed',
                        graphData: { nodes: [sakamotoRoot], links: [] },
                    },
                    {
                        id: 'scene-2',
                        sceneId: 'scene-2',
                        sceneIndex: 1,
                        title: 'NYHC',
                        seedArtists: 'Madball',
                        curatedSeedArtists: 'Madball',
                        seedIds: ['madball-us'],
                        discoveryFilters: {},
                        synthesisRationale: '',
                        centerOffset: { x: 1000, y: 0 },
                        updatedAt: 0,
                        status: 'completed',
                        graphData: { nodes: [madballRoot], links: [] },
                    },
                    {
                        id: 'scene-3',
                        sceneId: 'scene-3',
                        sceneIndex: 2,
                        title: 'Viennese Classical',
                        seedArtists: 'Ludwig van Beethoven',
                        curatedSeedArtists: 'Ludwig van Beethoven',
                        seedIds: ['ludwig-van-beethoven-de'],
                        discoveryFilters: {},
                        synthesisRationale: '',
                        centerOffset: { x: 2000, y: 0 },
                        updatedAt: 0,
                        status: 'completed',
                        graphData: {
                            nodes: [beethovenRoot, cherubiniNode],
                            links: [{ source: beethovenRoot.id, target: cherubiniNode.id, value: 1 }],
                        },
                    },
                ];

                const detailsCache = new Map<string, NodeDetails>([
                    ['ryuichi-sakamoto-jp', {
                        summary: 'Japanese composer and electronic pioneer.',
                        details: { artist: 'Ryuichi Sakamoto', genre: 'Art Pop', origin: 'Tokyo, Japan', founded: '1978' },
                        links: [],
                        sonicDna: { aggression: 2, atmosphere: 9, melody: 8, experimentation: 8, electronic: 8, drive: 4 },
                    }],
                    ['madball-us', {
                        summary: 'New York hardcore punk institution.',
                        details: { artist: 'Madball', genre: 'Hardcore Punk', origin: 'New York, USA', founded: '1988' },
                        links: [],
                        sonicDna: { aggression: 10, atmosphere: 2, melody: 2, experimentation: 2, electronic: 1, drive: 10 },
                    }],
                    ['ludwig-van-beethoven-de', {
                        summary: 'German Classical and Romantic composer.',
                        details: { artist: 'Ludwig van Beethoven', genre: 'Classical', origin: 'Bonn, Germany', founded: '1770' },
                        links: [],
                        sonicDna: { aggression: 5, atmosphere: 8, melody: 9, experimentation: 6, electronic: 1, drive: 7 },
                    }],
                    ['scene-3::luigi-cherubini-it', {
                        summary: 'Italian Classical composer admired by Beethoven.',
                        details: { artist: 'Luigi Cherubini', genre: 'Classical', origin: 'Florence, Italy', founded: '1760' },
                        links: [],
                        sonicDna: { aggression: 4, atmosphere: 8, melody: 8, experimentation: 5, electronic: 1, drive: 6 },
                    }],
                    ['luigi-cherubini-it', {
                        summary: 'Italian Classical composer admired by Beethoven.',
                        details: { artist: 'Luigi Cherubini', genre: 'Classical', origin: 'Florence, Italy', founded: '1760' },
                        links: [],
                        sonicDna: { aggression: 4, atmosphere: 8, melody: 8, experimentation: 5, electronic: 1, drive: 6 },
                    }],
                ]);

                const baseProps = {
                    selectedNode: cherubiniNode,
                    activeNodes: [cherubiniNode],
                    detailsCache,
                    loadingNodeIds: new Set<string>(),
                    onTogglePinNode: vi.fn(),
                    pinnedNodes: new Set<string>(),
                    onRefreshNode: vi.fn(),
                    error: null,
                    systemError: null,
                    graphData,
                    libraryArtists: [],
                    seedArtists: ['Ryuichi Sakamoto', 'Madball', 'Ludwig van Beethoven'],
                    onAddArtist: vi.fn(),
                    isCollapsed: false,
                    onToggleCollapse: vi.fn(),
                    isSmallScreen: false,
                    onNodeClick: vi.fn(),
                    onNavigate: vi.fn(),
                    isGlobalLoading: false,
                    onCancelGlobalLoading: vi.fn(),
                    unreadCount: 0,
                    isActive: true,
                    onMagazineViewToggle: vi.fn(),
                    chatHistories: new Map(),
                    onUpdateChatHistories: vi.fn(),
                    onAddToStack: vi.fn(),
                    scenes,
                    activeSceneId: 'scene-3',
                };

                const { rerender } = render(
                    <DetailsPanel
                        {...baseProps}
                        isMagazineViewOpen={true}
                    />
                );

                // 1. Zine View: +1 button opens document.body-portaled popover at z-index 1060 (above Zine z-[1000] & pill z-[1050])
                const zineCard = document.getElementById('magazine-card-scene-3::luigi-cherubini-it');
                expect(zineCard).not.toBeNull();
                const zineOverflowBtn = within(zineCard!).getByTestId('gravity-root-overflow-btn');
                expect(zineOverflowBtn).toHaveTextContent('+1');

                fireEvent.click(zineOverflowBtn);
                const zinePopover = screen.getByTestId('gravity-root-overflow-popover');
                expect(zinePopover.parentElement).toBe(document.body);
                expect(zinePopover).toHaveStyle({ position: 'fixed', zIndex: '1060' });
                expect(zinePopover.className).toContain('print:hidden');

                // Hidden 3rd root (Madball) appears in the popover; clicking it promotes it to slot 1 & switches Gravity
                const madballOption = within(zinePopover).getByTestId('gravity-overflow-option-madball-us');
                fireEvent.click(madballOption);
                expect(screen.queryByTestId('gravity-root-overflow-popover')).toBeNull();

                const promotedChip = within(zineCard!).getByTestId('gravity-root-chip-madball-us');
                expect(promotedChip).toHaveAttribute('aria-pressed', 'true');
                expect(within(zineCard!).getByTestId('gravity-lineage-meter')).toHaveTextContent('Unlinked');
                expect(within(zineCard!).getByTestId('gravity-sound-meter')).toHaveTextContent('Sonic Contrast');
                expect(within(zineCard!).getByTestId('gravity-print-root-label')).toHaveTextContent('Madball');

                // 2. Deep Cuts panel mode stays live-synced with Zine selection, resets cleanly on default root, and keeps +1 popover at z-index 70
                rerender(
                    <DetailsPanel
                        {...baseProps}
                        isMagazineViewOpen={false}
                    />
                );

                const panelCard = document.getElementById('magazine-card-scene-3::luigi-cherubini-it');
                expect(panelCard).not.toBeNull();
                expect(within(panelCard!).getByTestId('gravity-root-chip-madball-us')).toHaveAttribute('aria-pressed', 'true');
                expect(within(panelCard!).getByTestId('gravity-lineage-meter')).toHaveTextContent('Unlinked');

                // Reset back to default root so Madball moves back into the +1 overflow popover
                fireEvent.click(within(panelCard!).getByTestId('gravity-root-chip-ludwig-van-beethoven-de'));
                expect(within(panelCard!).getByTestId('gravity-root-chip-ludwig-van-beethoven-de')).toHaveAttribute('aria-pressed', 'true');

                fireEvent.click(within(panelCard!).getByTestId('gravity-root-overflow-btn'));
                const panelPopover = screen.getByTestId('gravity-root-overflow-popover');
                expect(panelPopover.parentElement).toBe(document.body);
                expect(panelPopover).toHaveStyle({ position: 'fixed', zIndex: '70' });

                fireEvent.click(within(panelPopover).getByTestId('gravity-overflow-option-madball-us'));
                expect(screen.queryByTestId('gravity-root-overflow-popover')).toBeNull();
                expect(within(panelCard!).getByTestId('gravity-root-chip-madball-us')).toHaveAttribute('aria-pressed', 'true');
                expect(within(panelCard!).getByTestId('gravity-lineage-meter')).toHaveTextContent('Unlinked');
            });
        });

        describe('Shared /z/:id SCENE CIRCLE & RELEASED ARTISTS Capability Separation', () => {
            beforeEach(async () => {
                const actual = await vi.importActual<typeof import('../services/artistCacheService')>('../services/artistCacheService');
                vi.mocked(isArtistIdMatch).mockImplementation(actual.isArtistIdMatch);
            });

            afterEach(() => {
                vi.mocked(isArtistIdMatch).mockImplementation(() => false);
            });

            const radioheadNode = { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', type: 'artist' as const, label: 'Radiohead', group: 1 };
            const blurNode = { id: 'scene-1::blur-gb', canonicalId: 'blur-gb', type: 'artist' as const, label: 'Blur', group: 1 };
            const verveNode = { id: 'scene-1::the-verve-gb', canonicalId: 'the-verve-gb', type: 'artist' as const, label: 'The Verve', group: 1 };
            const labelNode = { id: 'scene-1::parlophone-gb', canonicalId: 'parlophone-gb', type: 'label' as const, label: 'Parlophone', group: 2 };

            const artistDetails = {
                summary: 'British rock band formed in Oxfordshire in 1985.',
                details: {
                    artist: 'Radiohead',
                    genre: 'Alternative Rock',
                    style: 'Art Rock',
                    origin: 'United Kingdom',
                    founded: '1985',
                    notableArtists: ['Blur', 'The Verve', 'R.E.M', 'Coldplay'],
                },
                itunesArtistId: 657515,
                discography: [],
                links: [],
            };

            const labelDetails = {
                summary: 'British record label founded in 1896.',
                details: {
                    artist: 'Parlophone',
                    genre: 'Alternative Rock',
                    origin: 'United Kingdom',
                    founded: '1896',
                    notableArtists: ['Blur', 'Coldplay'],
                },
                discography: [],
                links: [],
            };

            const makeSharedCardProps = (overrides: Record<string, any> = {}) => ({
                node: radioheadNode,
                details: artistDetails as any,
                isLoading: false,
                isGlobalLoading: false,
                graphData: { nodes: [radioheadNode, blurNode, verveNode, labelNode], links: [] } as any,
                libraryArtists: [],
                seedArtists: ['Radiohead'],
                onAddArtist: vi.fn(),
                isSmallScreen: false,
                onTogglePin: vi.fn(),
                isPinned: false,
                onNodeClick: vi.fn(),
                onNavigate: vi.fn(),
                chatHistory: [],
                onSendMessage: vi.fn(),
                isChatLoading: false,
                chatMode: 'instant' as const,
                onChatModeChange: vi.fn(),
                liveMessageCount: 0,
                onAddToStack: vi.fn(),
                onStashArtist: vi.fn(),
                onAuthRequest: vi.fn(),
                isGuest: true,
                user: null,
                isFullScreenMode: false,
                ...overrides,
            });

            it('Option A (signed-out guest): enables gold check_circle + click-to-jump for on-board SCENE CIRCLE & RELEASED ARTISTS pills while keeping off-board pills static', () => {
                for (const isFullScreenMode of [false, true]) {
                    const onNodeClick = vi.fn();
                    const onStashArtist = vi.fn();
                    const onAddArtist = vi.fn();

                    const { unmount } = render(
                        <NodeDetailsCard
                            {...makeSharedCardProps({
                                isFullScreenMode,
                                user: null,
                                onNodeClick,
                                onStashArtist,
                                onAddArtist,
                            })}
                        />
                    );

                    expect(screen.getByText('Scene Circle')).toBeInTheDocument();

                    const blurBtn = screen.getByRole('button', { name: /Blur/ });
                    const verveBtn = screen.getByRole('button', { name: /The Verve/ });
                    expect(blurBtn.querySelector('.text-primary')).toHaveTextContent('check_circle');
                    expect(verveBtn.querySelector('.text-primary')).toHaveTextContent('check_circle');

                    fireEvent.click(blurBtn);
                    fireEvent.click(verveBtn);
                    expect(onNodeClick).toHaveBeenNthCalledWith(1, blurNode);
                    expect(onNodeClick).toHaveBeenNthCalledWith(2, verveNode);

                    const remChip = screen.getByText('R.E.M');
                    expect(remChip.closest('button')).toBeNull();
                    expect(remChip.parentElement?.tagName).toBe('DIV');
                    fireEvent.click(remChip);

                    const coldplayChip = screen.getByText('Coldplay');
                    expect(coldplayChip.closest('button')).toBeNull();
                    expect(coldplayChip.parentElement?.tagName).toBe('DIV');
                    fireEvent.click(coldplayChip);

                    expect(onStashArtist).not.toHaveBeenCalled();
                    expect(onAddArtist).not.toHaveBeenCalled();
                    unmount();

                    // Label card: RELEASED ARTISTS parity
                    const labelOnNodeClick = vi.fn();
                    const labelOnStashArtist = vi.fn();
                    const labelOnAddArtist = vi.fn();

                    const labelRender = render(
                        <NodeDetailsCard
                            {...makeSharedCardProps({
                                node: labelNode,
                                details: labelDetails,
                                isFullScreenMode,
                                user: null,
                                onNodeClick: labelOnNodeClick,
                                onStashArtist: labelOnStashArtist,
                                onAddArtist: labelOnAddArtist,
                            })}
                        />
                    );

                    expect(screen.getByText('Released Artists')).toBeInTheDocument();
                    const labelBlurBtn = screen.getByRole('button', { name: /Blur/ });
                    expect(labelBlurBtn.querySelector('.text-primary')).toHaveTextContent('check_circle');
                    fireEvent.click(labelBlurBtn);
                    expect(labelOnNodeClick).toHaveBeenCalledWith(blurNode);

                    const labelColdplayChip = screen.getByText('Coldplay');
                    expect(labelColdplayChip.closest('button')).toBeNull();
                    fireEvent.click(labelColdplayChip);
                    expect(labelOnStashArtist).not.toHaveBeenCalled();
                    expect(labelOnAddArtist).not.toHaveBeenCalled();
                    labelRender.unmount();
                }
            });

            it('signed-in viewer on /z/:id: navigates on-board pills, stashes off-board pills to My Stack, and never reaches onAddArtist', () => {
                const viewer = { uid: 'viewer-1' };

                for (const isFullScreenMode of [false, true]) {
                    const onNodeClick = vi.fn();
                    const onStashArtist = vi.fn();
                    const onAddArtist = vi.fn();

                    const { unmount } = render(
                        <NodeDetailsCard
                            {...makeSharedCardProps({
                                isFullScreenMode,
                                user: viewer,
                                onNodeClick,
                                onStashArtist,
                                onAddArtist,
                            })}
                        />
                    );

                    const blurBtn = screen.getByRole('button', { name: /Blur/ });
                    expect(blurBtn.querySelector('.text-primary')).toHaveTextContent('check_circle');
                    fireEvent.click(blurBtn);
                    expect(onNodeClick).toHaveBeenCalledWith(blurNode);

                    const remBtn = screen.getByRole('button', { name: /R\.E\.M/ });
                    expect(remBtn.querySelector('.text-primary')).toBeNull();
                    fireEvent.click(remBtn);
                    expect(onStashArtist).toHaveBeenCalledWith('R.E.M');
                    expect(onAddArtist).not.toHaveBeenCalled();
                    unmount();

                    // Label card: RELEASED ARTISTS off-board stash
                    const labelOnStash = vi.fn();
                    const labelOnAdd = vi.fn();
                    const labelRender = render(
                        <NodeDetailsCard
                            {...makeSharedCardProps({
                                node: labelNode,
                                details: labelDetails,
                                isFullScreenMode,
                                user: viewer,
                                onStashArtist: labelOnStash,
                                onAddArtist: labelOnAdd,
                            })}
                        />
                    );

                    const coldplayBtn = screen.getByRole('button', { name: /Coldplay/ });
                    fireEvent.click(coldplayBtn);
                    expect(labelOnStash).toHaveBeenCalledWith('Coldplay');
                    expect(labelOnAdd).not.toHaveBeenCalled();
                    labelRender.unmount();
                }

                // When onStashArtist is omitted on isGuest: true, off-board pills stay static and never invoke onAddArtist
                const fallbackOnAdd = vi.fn();
                render(
                    <NodeDetailsCard
                        {...makeSharedCardProps({
                            user: viewer,
                            onStashArtist: undefined,
                            onAddArtist: fallbackOnAdd,
                        })}
                    />
                );
                const remStatic = screen.getByText('R.E.M');
                expect(remStatic.closest('button')).toBeNull();
                fireEvent.click(remStatic);
                expect(fallbackOnAdd).not.toHaveBeenCalled();
            });

            it('keeps document read-only locks intact for signed-in viewer on /z/:id, enables Instant Q&A, gates Deep Web inline even with an active pass, and exposes Zine Save to edit CTA', async () => {
                vi.mocked(streamNodeChat).mockClear();
                vi.mocked(streamLocalHeuristicChat).mockClear();
                vi.mocked(streamLocalHeuristicChat).mockResolvedValue(undefined as any);

                const viewer = { uid: 'viewer-1' };
                const onAuthRequest = vi.fn();
                const detailsCache = new Map<string, any>([
                    ['radiohead-gb', artistDetails],
                    ['scene-1::radiohead-gb', artistDetails],
                ]);
                const sharedPanelProps = {
                    activeNodes: [radioheadNode, blurNode, verveNode],
                    selectedNode: radioheadNode,
                    detailsCache,
                    loadingNodeIds: new Set<string>(),
                    onTogglePinNode: vi.fn(),
                    pinnedNodes: new Set<string>(),
                    onRefreshNode: vi.fn(),
                    error: null,
                    systemError: null,
                    graphData: { nodes: [radioheadNode, blurNode, verveNode], links: [] } as any,
                    libraryArtists: [],
                    seedArtists: ['Radiohead'],
                    onAddArtist: vi.fn(),
                    isCollapsed: false,
                    onToggleCollapse: vi.fn(),
                    isSmallScreen: false,
                    onNodeClick: vi.fn(),
                    onNavigate: vi.fn(),
                    isGlobalLoading: false,
                    onCancelGlobalLoading: vi.fn(),
                    unreadCount: 0,
                    isMagazineViewOpen: false,
                    onMagazineViewToggle: vi.fn(),
                    chatHistories: new Map(),
                    onUpdateChatHistories: vi.fn(),
                    isActive: true,
                    onAddToStack: vi.fn(),
                    onStashArtist: vi.fn(),
                    onAuthRequest,
                    isGuest: true,
                    user: viewer,
                    activeDeepWebSession: { sessionId: 'viewer-1_global_deepweb_pass', remainingMessages: 3 },
                    onUpdateZineImages: vi.fn(),
                    onSwapArtistArtwork: vi.fn(),
                };

                const { rerender } = render(<DetailsPanel {...sharedPanelProps} isMagazineViewOpen={false} />);
                expect(screen.queryByTestId('artist-artwork-swap-btn')).not.toBeInTheDocument();
                expect(screen.getByTestId('deep-cuts-connections-container')).toBeInTheDocument();
                expect(screen.queryByTestId('guest-deep-web-gate')).not.toBeInTheDocument();

                // Instant Q&A executes locally on /z/:id with zero live AI calls
                const firstChip = screen.getByRole('button', { name: /Scene Circle/i });
                fireEvent.click(firstChip);
                await waitFor(() => {
                    expect(streamLocalHeuristicChat).toHaveBeenCalledTimes(1);
                });
                expect(streamNodeChat).not.toHaveBeenCalled();

                // Switching to Deep Web shows calm inline gate (no padlock wall, no redundant eyebrow, no pricing) and triggers onAuthRequest
                fireEvent.click(screen.getByRole('button', { name: 'Deep Web' }));
                const deepWebGate = screen.getByTestId('guest-deep-web-gate');
                expect(deepWebGate).toHaveTextContent(
                    'Ask open-ended questions grounded in live web sources. Save this Zcene to unlock Deep Web answers and keep your chat history.'
                );
                expect(within(deepWebGate).queryByText(/Deep Web Q&A/i)).not.toBeInTheDocument();
                expect(deepWebGate.textContent).not.toContain('3T for 3 messages');
                expect(screen.queryByText('lock')).not.toBeInTheDocument();
                expect(screen.getByTestId('guest-deep-connections-cta')).toHaveTextContent('Save to my Zcenes');
                expect(streamNodeChat).not.toHaveBeenCalled();

                // Unconditional handleSendMessage guard blocks live send even when remainingMessages === 3
                const detailsSrc = fs.readFileSync(path.resolve(__dirname, './DetailsPanel.tsx'), 'utf8');
                const sendFnStart = detailsSrc.indexOf('const handleSendMessage = async');
                const sendFnHead = detailsSrc.slice(sendFnStart, sendFnStart + 320);
                expect(sendFnHead).toContain("if (currentMode === 'live' && isGuest)");

                // Zine View desktop toolbar: Edit stays hidden, Save to edit appears and calls onAuthRequest
                rerender(<DetailsPanel {...sharedPanelProps} isMagazineViewOpen={true} />);
                expect(screen.queryByTestId('zine-edit-toggle-btn')).not.toBeInTheDocument();
                expect(screen.queryByTestId('zine-edit-toggle-btn-mobile')).not.toBeInTheDocument();
                expect(screen.queryByTestId('artist-artwork-swap-btn')).not.toBeInTheDocument();

                const saveToEditBtn = screen.getByTestId('zine-save-to-edit-btn');
                expect(saveToEditBtn).toHaveTextContent('Save to edit');
                fireEvent.click(saveToEditBtn);
                expect(onAuthRequest).toHaveBeenCalledTimes(1);

                // Signed-out guest on mobile Zine View sees Sign in to edit
                rerender(<DetailsPanel {...sharedPanelProps} user={null} isSmallScreen={true} isMagazineViewOpen={true} />);
                const mobileSaveBtn = screen.getByTestId('zine-save-to-edit-btn-mobile');
                expect(mobileSaveBtn).toHaveTextContent('Sign in to edit');
                fireEvent.click(mobileSaveBtn);
                expect(onAuthRequest).toHaveBeenCalledTimes(2);
            });
        });

        describe('Deep Cuts mobile touch swipe axis-locking & scroll hardening', () => {
            const makeSwipeNodes = () => ([
                { id: 'artist-alpha-us', canonicalId: 'artist-alpha-us', type: 'artist', label: 'Alpha' },
                { id: 'artist-beta-us', canonicalId: 'artist-beta-us', type: 'artist', label: 'Beta' },
                { id: 'artist-gamma-us', canonicalId: 'artist-gamma-us', type: 'artist', label: 'Gamma' },
            ] as unknown as Node[]);

            const makeSwipeDetailsCache = () => {
                const map = new Map<string, NodeDetails>();
                const summary = 'Detailed biography text for swipe hardening regression testing with enough characters to be considered rich data in Deep Cuts panel mode.';
                for (const [id, name] of [
                    ['artist-alpha-us', 'Alpha'],
                    ['artist-beta-us', 'Beta'],
                    ['artist-gamma-us', 'Gamma'],
                ] as const) {
                    map.set(id, {
                        summary,
                        imageUrl: `https://example.com/${id}.jpg`,
                        details: { artist: name, genre: 'Post-Punk', origin: 'US', founded: '1990' },
                        links: [],
                        discography: [],
                    } as unknown as NodeDetails);
                }
                return map;
            };

            const renderSwipePanel = (overrides: Partial<React.ComponentProps<typeof DetailsPanel>> = {}) => {
                const nodes = makeSwipeNodes();
                const onNodeClick = vi.fn();
                const props: React.ComponentProps<typeof DetailsPanel> = {
                    selectedNode: nodes[1],
                    activeNodes: nodes,
                    detailsCache: makeSwipeDetailsCache(),
                    onUpdateDetailsCache: vi.fn(),
                    loadingNodeIds: new Set<string>(),
                    onTogglePinNode: vi.fn(),
                    pinnedNodes: new Set<string>(),
                    onRefreshNode: vi.fn(),
                    error: null,
                    graphData: { nodes, links: [] } as any,
                    libraryArtists: [],
                    seedArtists: ['Alpha'],
                    onAddArtist: vi.fn(),
                    isCollapsed: false,
                    onToggleCollapse: vi.fn(),
                    isSmallScreen: true,
                    activeMobileTab: 'details',
                    onNodeClick,
                    onNavigate: vi.fn(),
                    isGlobalLoading: false,
                    onCancelGlobalLoading: vi.fn(),
                    unreadCount: 0,
                    isMagazineViewOpen: false,
                    onMagazineViewToggle: vi.fn(),
                    chatHistories: new Map<string, ChatMessage[]>(),
                    onUpdateChatHistories: vi.fn(),
                    isActive: true,
                    onAddToStack: vi.fn(),
                    ...overrides,
                };
                const result = render(<DetailsPanel {...props} />);
                const scrollContainer = result.container.querySelector('#magazine-scroll-container') as HTMLElement;
                const activeCard = result.container.querySelector('#magazine-card-artist-beta-us') as HTMLElement;
                const cardScrollEl = activeCard?.querySelector('.overflow-y-auto') as HTMLElement | null;
                return { ...result, nodes, onNodeClick, scrollContainer, activeCard, cardScrollEl, props };
            };

            const t = (clientX: number, clientY: number, identifier = 0) => ({ clientX, clientY, identifier });

            it('supports intentional left/right swipes, fast horizontal flicks, and clientX === 0 start/end coordinates', () => {
                let fakeNow = 1000;
                const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
                try {
                    const { onNodeClick, scrollContainer, nodes, rerender, props } = renderSwipePanel();

                    // Pure helper checks
                    expect(resolveDeepCutSwipeAxis('pending', -20, 4)).toBe('x');
                    expect(evaluateDeepCutSwipeCommit({ axis: 'x', dx: -80, dy: 10, elapsedMs: 300, hasVerticalScrollDelta: false })).toBe('next');
                    expect(evaluateDeepCutSwipeCommit({ axis: 'x', dx: 44, dy: 4, elapsedMs: 120, hasVerticalScrollDelta: false })).toBe('prev');

                    // Intentional left swipe -> next (Gamma)
                    fakeNow = 1000;
                    fireEvent.touchStart(scrollContainer, { touches: [t(260, 200)] });
                    fakeNow = 1120;
                    fireEvent.touchMove(scrollContainer, { touches: [t(220, 205)] });
                    fakeNow = 1320;
                    fireEvent.touchEnd(scrollContainer, { changedTouches: [t(180, 210)] });
                    expect(onNodeClick).toHaveBeenCalledTimes(1);
                    expect(onNodeClick).toHaveBeenLastCalledWith(nodes[2], true);

                    // Reset selectedNode back to Beta for right swipe
                    onNodeClick.mockClear();
                    rerender(<DetailsPanel {...props} selectedNode={nodes[1]} />);

                    // Intentional right swipe -> prev (Alpha)
                    fakeNow = 2000;
                    fireEvent.touchStart(scrollContainer, { touches: [t(120, 200)] });
                    fakeNow = 2120;
                    fireEvent.touchMove(scrollContainer, { touches: [t(160, 194)] });
                    fakeNow = 2320;
                    fireEvent.touchEnd(scrollContainer, { changedTouches: [t(200, 188)] });
                    expect(onNodeClick).toHaveBeenCalledTimes(1);
                    expect(onNodeClick).toHaveBeenLastCalledWith(nodes[0], true);

                    // Fast crisp horizontal flick (|dx| = 44 < 56, elapsed = 110ms) -> next (Gamma)
                    onNodeClick.mockClear();
                    rerender(<DetailsPanel {...props} selectedNode={nodes[1]} />);
                    fakeNow = 3000;
                    fireEvent.touchStart(scrollContainer, { touches: [t(220, 200)] });
                    fakeNow = 3050;
                    fireEvent.touchMove(scrollContainer, { touches: [t(195, 201)] });
                    fakeNow = 3110;
                    fireEvent.touchEnd(scrollContainer, { changedTouches: [t(176, 204)] });
                    expect(onNodeClick).toHaveBeenCalledTimes(1);
                    expect(onNodeClick).toHaveBeenLastCalledWith(nodes[2], true);

                    // Starting at clientX === 0 (right swipe -> prev)
                    onNodeClick.mockClear();
                    rerender(<DetailsPanel {...props} selectedNode={nodes[1]} />);
                    fakeNow = 4000;
                    fireEvent.touchStart(scrollContainer, { touches: [t(0, 200)] });
                    fakeNow = 4150;
                    fireEvent.touchMove(scrollContainer, { touches: [t(40, 202)] });
                    fakeNow = 4320;
                    fireEvent.touchEnd(scrollContainer, { changedTouches: [t(75, 204)] });
                    expect(onNodeClick).toHaveBeenCalledTimes(1);
                    expect(onNodeClick).toHaveBeenLastCalledWith(nodes[0], true);

                    // Ending at clientX === 0 (left swipe -> next)
                    onNodeClick.mockClear();
                    rerender(<DetailsPanel {...props} selectedNode={nodes[1]} />);
                    fakeNow = 5000;
                    fireEvent.touchStart(scrollContainer, { touches: [t(80, 200)] });
                    fakeNow = 5150;
                    fireEvent.touchMove(scrollContainer, { touches: [t(35, 202)] });
                    fakeNow = 5320;
                    fireEvent.touchEnd(scrollContainer, { changedTouches: [t(0, 204)] });
                    expect(onNodeClick).toHaveBeenCalledTimes(1);
                    expect(onNodeClick).toHaveBeenLastCalledWith(nodes[2], true);
                } finally {
                    nowSpy.mockRestore();
                }
            });

            it('locks fast vertical flicks with curved thumb arc to y and does not paginate (scrolled or at scrollTop === 0)', () => {
                const { onNodeClick, cardScrollEl } = renderSwipePanel();
                expect(cardScrollEl).toBeTruthy();

                // Pure helper check: early y movement locks permanently
                expect(resolveDeepCutSwipeAxis('pending', 4, -20)).toBe('y');
                expect(resolveDeepCutSwipeAxis('y', 120, -20)).toBe('y');
                expect(evaluateDeepCutSwipeCommit({ axis: 'y', dx: 70, dy: -360, elapsedMs: 180, hasVerticalScrollDelta: false })).toBeNull();

                // At scrollTop === 0, curved vertical thumb flick (|dy| = 360, |dx| = 70)
                cardScrollEl!.scrollTop = 0;
                fireEvent.touchStart(cardScrollEl!, { touches: [t(200, 500)] });
                fireEvent.touchMove(cardScrollEl!, { touches: [t(204, 480)] });
                fireEvent.touchMove(cardScrollEl!, { touches: [t(265, 160)] });
                fireEvent.touchEnd(cardScrollEl!, { changedTouches: [t(270, 140)] });
                expect(onNodeClick).not.toHaveBeenCalled();

                // Already scrolled mid-card, curved vertical thumb flick back up
                cardScrollEl!.scrollTop = 320;
                fireEvent.touchStart(cardScrollEl!, { touches: [t(220, 160)] });
                fireEvent.touchMove(cardScrollEl!, { touches: [t(214, 184)] });
                fireEvent.touchMove(cardScrollEl!, { touches: [t(152, 490)] });
                fireEvent.touchEnd(cardScrollEl!, { changedTouches: [t(150, 520)] });
                expect(onNodeClick).not.toHaveBeenCalled();
            });

            it('aborts swipe when card container or nested vertically scrollable ancestor scrollTop shifts by > 2px', () => {
                const { onNodeClick, cardScrollEl } = renderSwipePanel();
                expect(cardScrollEl).toBeTruthy();

                // Scenario 1: outer card scroll container shifts during touchmove
                cardScrollEl!.scrollTop = 40;
                fireEvent.touchStart(cardScrollEl!, { touches: [t(260, 200)] });
                cardScrollEl!.scrollTop = 45;
                fireEvent.touchMove(cardScrollEl!, { touches: [t(180, 202)] });
                fireEvent.touchEnd(cardScrollEl!, { changedTouches: [t(170, 202)] });
                expect(onNodeClick).not.toHaveBeenCalled();

                // Scenario 2: nested vertically scrollable ancestor (e.g., Q&A chat scroller) shifts before touchend
                const nestedScroller = document.createElement('div');
                nestedScroller.className = 'overflow-y-auto';
                nestedScroller.style.overflowY = 'auto';
                nestedScroller.scrollTop = 10;
                const nestedChild = document.createElement('div');
                nestedScroller.appendChild(nestedChild);
                cardScrollEl!.appendChild(nestedScroller);

                fireEvent.touchStart(nestedChild, { touches: [t(260, 200)] });
                fireEvent.touchMove(nestedChild, { touches: [t(180, 202)] });
                nestedScroller.scrollTop = 16;
                fireEvent.touchEnd(nestedChild, { changedTouches: [t(170, 202)] });
                expect(onNodeClick).not.toHaveBeenCalled();

                // Scenario 3: nested child is stationary, outer ancestor shifts (scroll chaining)
                cardScrollEl!.scrollTop = 100;
                nestedScroller.scrollTop = 16;
                fireEvent.touchStart(nestedChild, { touches: [t(260, 200)] });
                cardScrollEl!.scrollTop = 108;
                fireEvent.touchMove(nestedChild, { touches: [t(180, 202)] });
                fireEvent.touchEnd(nestedChild, { changedTouches: [t(170, 202)] });
                expect(onNodeClick).not.toHaveBeenCalled();

                nestedScroller.remove();
            });

            it('cancels multi-touch/pinch gestures and clears gesture state on touchCancel', () => {
                const { onNodeClick, scrollContainer } = renderSwipePanel();

                // Multi-touch on touchStart
                fireEvent.touchStart(scrollContainer, { touches: [t(260, 200, 0), t(120, 200, 1)] });
                fireEvent.touchMove(scrollContainer, { touches: [t(150, 200, 0)] });
                fireEvent.touchEnd(scrollContainer, { changedTouches: [t(150, 200, 0)] });
                expect(onNodeClick).not.toHaveBeenCalled();

                // Second finger added during touchMove
                fireEvent.touchStart(scrollContainer, { touches: [t(260, 200, 0)] });
                fireEvent.touchMove(scrollContainer, { touches: [t(200, 200, 0), t(140, 220, 1)] });
                fireEvent.touchMove(scrollContainer, { touches: [t(160, 200, 0)] });
                fireEvent.touchEnd(scrollContainer, { changedTouches: [t(160, 200, 0)] });
                expect(onNodeClick).not.toHaveBeenCalled();

                // touchCancel clears gesture so a trailing touchEnd cannot misfire
                fireEvent.touchStart(scrollContainer, { touches: [t(260, 200, 0)] });
                fireEvent.touchMove(scrollContainer, { touches: [t(170, 202, 0)] });
                fireEvent.touchCancel(scrollContainer);
                fireEvent.touchEnd(scrollContainer, { changedTouches: [t(160, 202, 0)] });
                expect(onNodeClick).not.toHaveBeenCalled();
            });

            it('excludes touches starting on Q&A textarea, input/slider controls, and horizontally scrollable descendants', () => {
                const { onNodeClick, activeCard, cardScrollEl } = renderSwipePanel();

                // Q&A Deep Web textarea (if rendered or injected inside active card)
                const textarea = document.createElement('textarea');
                activeCard.appendChild(textarea);
                fireEvent.touchStart(textarea, { touches: [t(260, 200)] });
                fireEvent.touchMove(textarea, { touches: [t(160, 200)] });
                fireEvent.touchEnd(textarea, { changedTouches: [t(150, 200)] });
                expect(onNodeClick).not.toHaveBeenCalled();
                textarea.remove();

                // Input and slider controls
                const input = document.createElement('input');
                activeCard.appendChild(input);
                fireEvent.touchStart(input, { touches: [t(260, 200)] });
                fireEvent.touchMove(input, { touches: [t(160, 200)] });
                fireEvent.touchEnd(input, { changedTouches: [t(150, 200)] });
                expect(onNodeClick).not.toHaveBeenCalled();
                input.remove();

                const slider = document.createElement('div');
                slider.setAttribute('role', 'slider');
                activeCard.appendChild(slider);
                fireEvent.touchStart(slider, { touches: [t(260, 200)] });
                fireEvent.touchMove(slider, { touches: [t(160, 200)] });
                fireEvent.touchEnd(slider, { changedTouches: [t(150, 200)] });
                expect(onNodeClick).not.toHaveBeenCalled();
                slider.remove();

                // Horizontally scrollable descendant (scrollWidth > clientWidth)
                const hScroller = document.createElement('div');
                hScroller.className = 'overflow-x-auto';
                hScroller.style.overflowX = 'auto';
                Object.defineProperty(hScroller, 'scrollWidth', { value: 600, configurable: true });
                Object.defineProperty(hScroller, 'clientWidth', { value: 300, configurable: true });
                const hChild = document.createElement('span');
                hScroller.appendChild(hChild);
                (cardScrollEl || activeCard).appendChild(hScroller);

                fireEvent.touchStart(hChild, { touches: [t(260, 200)] });
                fireEvent.touchMove(hChild, { touches: [t(160, 200)] });
                fireEvent.touchEnd(hChild, { changedTouches: [t(150, 200)] });
                expect(onNodeClick).not.toHaveBeenCalled();
                hScroller.remove();
            });

            it('ignores touches from React-portaled overlays, inactive mobile tabs, and Zine view', () => {
                // 1. React-portaled overlay target (outside #magazine-scroll-container DOM)
                const { onNodeClick, scrollContainer, rerender, props } = renderSwipePanel();
                const portalEl = document.createElement('div');
                document.body.appendChild(portalEl);
                try {
                    const startEvt = new Event('touchstart', { bubbles: true });
                    Object.defineProperty(startEvt, 'target', { value: portalEl });
                    Object.defineProperty(startEvt, 'touches', { value: [t(260, 200)] });
                    scrollContainer.dispatchEvent(startEvt);
                    fireEvent.touchMove(scrollContainer, { touches: [t(160, 200)] });
                    fireEvent.touchEnd(scrollContainer, { changedTouches: [t(150, 200)] });
                    expect(onNodeClick).not.toHaveBeenCalled();
                } finally {
                    portalEl.remove();
                }

                // 2. Inactive mobile tab (spiderweb)
                rerender(<DetailsPanel {...props} activeMobileTab="spiderweb" />);
                fireEvent.touchStart(scrollContainer, { touches: [t(260, 200)] });
                fireEvent.touchMove(scrollContainer, { touches: [t(160, 200)] });
                fireEvent.touchEnd(scrollContainer, { changedTouches: [t(150, 200)] });
                expect(onNodeClick).not.toHaveBeenCalled();

                // 3. Zine view open
                rerender(<DetailsPanel {...props} activeMobileTab="details" isMagazineViewOpen={true} />);
                fireEvent.touchStart(scrollContainer, { touches: [t(260, 200)] });
                fireEvent.touchMove(scrollContainer, { touches: [t(160, 200)] });
                fireEvent.touchEnd(scrollContainer, { changedTouches: [t(150, 200)] });
                expect(onNodeClick).not.toHaveBeenCalled();
            });

            it('sets overscrollBehaviorY contain on side panel and preserves touch-pan-y and overscrollBehaviorX none on card track', () => {
                const { cardScrollEl } = renderSwipePanel();
                expect(cardScrollEl).toBeTruthy();
                expect(cardScrollEl!.style.overscrollBehaviorY).toBe('contain');

                const cardsContainer = screen.getByTestId('deep-cut-cards-container');
                expect(cardsContainer.className).toContain('touch-pan-y');
                expect(cardsContainer.style.overscrollBehaviorX).toBe('none');
            });

            it('omits overscroll traps, disables horizontal touch swipe, and keeps CollectionIntelligenceVisual pointer-events-none in isStaticMockup mode', () => {
                // Live workspace (isStaticMockup={false}) preserves contain/none
                const live = renderSwipePanel({ isStaticMockup: false });
                expect(live.cardScrollEl).toBeTruthy();
                expect(live.cardScrollEl!.style.overscrollBehaviorY).toBe('contain');
                expect(screen.getByTestId('deep-cut-cards-container').style.overscrollBehaviorX).toBe('none');
                live.unmount();

                // Static mockup mode omits overscroll containment and disables touch swipe
                const staticPanel = renderSwipePanel({ isStaticMockup: true });
                const staticSidePanel = staticPanel.activeCard.firstElementChild as HTMLElement;
                expect(staticSidePanel).toBeTruthy();
                expect(staticSidePanel.className).toContain('h-auto');
                expect(staticSidePanel.className).toContain('overflow-hidden');
                expect(staticSidePanel.style.overscrollBehaviorY).toBe('');

                const staticCardsTrack = screen.getByTestId('deep-cut-cards-container');
                expect(staticCardsTrack.style.overscrollBehaviorX).toBe('');

                fireEvent.touchStart(staticPanel.scrollContainer, { touches: [t(260, 200)] });
                fireEvent.touchMove(staticPanel.scrollContainer, { touches: [t(160, 200)] });
                fireEvent.touchEnd(staticPanel.scrollContainer, { changedTouches: [t(150, 200)] });
                expect(staticPanel.onNodeClick).not.toHaveBeenCalled();
                staticPanel.unmount();

                // Homepage CollectionIntelligenceVisual inherits pointer-events-none and sets no overscrollBehaviorY contain
                const { container } = render(<CollectionIntelligenceVisual />);
                const outerFrame = container.firstElementChild as HTMLElement;
                expect(outerFrame.className).toContain('pointer-events-none');
                const innerWrapper = outerFrame.querySelector('.max-w-xl') as HTMLElement;
                expect(innerWrapper).toBeTruthy();
                expect(innerWrapper.className).not.toContain('pointer-events-auto');

                const mockupCardsTrack = screen.getByTestId('deep-cut-cards-container');
                expect(mockupCardsTrack.style.overscrollBehaviorX).toBe('');
                const mockupSidePanels = Array.from(
                    container.querySelectorAll('[id^="magazine-card-"] > div')
                ) as HTMLElement[];
                expect(mockupSidePanels.length).toBeGreaterThan(0);
                for (const el of mockupSidePanels) {
                    expect(el.style.overscrollBehaviorY).toBe('');
                }
            });
        });
    });
});


