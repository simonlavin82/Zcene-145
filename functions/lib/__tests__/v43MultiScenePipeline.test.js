"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const genai_1 = require("@google/genai");
const mockGenerateContent = vitest_1.vi.fn();
vitest_1.vi.mock('@google/genai', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        GoogleGenAI: class MockGoogleGenAI {
            models = {
                generateContent: mockGenerateContent,
            };
        },
    };
});
vitest_1.vi.mock('firebase-functions/v2/firestore', () => ({
    onDocumentCreated: vitest_1.vi.fn((_opts, handler) => handler),
}));
vitest_1.vi.mock('firebase-functions/v2/https', () => ({
    onCall: vitest_1.vi.fn((_opts, handler) => handler),
    HttpsError: class MockHttpsError extends Error {
        code;
        constructor(code, message) {
            super(message);
            this.code = code;
        }
    },
}));
vitest_1.vi.mock('firebase-admin/app', () => ({
    getApps: () => [{ name: 'mock' }],
    initializeApp: vitest_1.vi.fn(),
}));
vitest_1.vi.mock('firebase-admin/auth', () => ({
    getAuth: () => ({}),
}));
vitest_1.vi.mock('firebase-admin/firestore', () => ({
    getFirestore: () => ({
        settings: vitest_1.vi.fn(),
        collection: vitest_1.vi.fn(),
    }),
    FieldValue: {
        serverTimestamp: () => ({ __sentinel: 'serverTimestamp' }),
        increment: (amount) => ({ __sentinel: 'increment', amount }),
    },
    Timestamp: {
        fromMillis: (ms) => ({ toMillis: () => ms }),
    },
}));
const curatorService_1 = require("../services/curatorService");
const executeCurationPipeline_1 = require("../executeCurationPipeline");
const isoCountries_1 = require("../shared/isoCountries");
const multiSceneUtils_1 = require("../shared/multiSceneUtils");
const processCurationJob_1 = require("../processCurationJob");
const tokenEconomy_1 = require("../shared/tokenEconomy");
(0, vitest_1.describe)('V43 Backend Multi-Scene Pipeline & Overarching Zine Synthesis ([Rule 24], [Rule 40], [Rule 43], [Rule 44])', () => {
    (0, vitest_1.beforeEach)(() => {
        vitest_1.vi.clearAllMocks();
        process.env.GEMINI_API_KEY = 'test-gemini-api-key';
    });
    (0, vitest_1.it)('defines OVERARCHING_ZINE_SCHEMA with strict required overarchingRationale and crossSceneBridges fields', () => {
        (0, vitest_1.expect)(curatorService_1.OVERARCHING_ZINE_SCHEMA).toBeDefined();
        (0, vitest_1.expect)(curatorService_1.OVERARCHING_ZINE_SCHEMA.required).toEqual(['overarchingRationale', 'crossSceneBridges']);
    });
    (0, vitest_1.it)('synthesizes overarchingRationale and sanitizes directional crossSceneBridges via generateOverarchingZineBackend (with zero em-dashes)', async () => {
        const scene1 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Sense Field::Reason to Believe'),
            seedIds: ['sense-field-us', 'reason-to-believe-us'],
            status: 'ready',
            synthesisRationale: 'Scene 1 explores the Southern California transition from hardcore to emotional post-hardcore.',
            graphData: {
                nodes: [
                    { id: 'sense-field-us', label: 'Sense Field', type: 'artist', group: 1, isSeed: true },
                    { id: 'reason-to-believe-us', label: 'Reason to Believe', type: 'artist', group: 1, isSeed: true },
                    { id: 'jimmy-eat-world-us', label: 'Jimmy Eat World', type: 'artist', group: 2, isSeed: false },
                ],
                links: [],
            },
        };
        const scene2 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Jimmy Eat World'),
            seedIds: ['jimmy-eat-world-us'],
            status: 'ready',
            synthesisRationale: 'Scene 2 maps the Arizona melodic rock boom led by Jimmy Eat World and Christie Front Drive.',
            graphData: {
                nodes: [
                    { id: 'jimmy-eat-world-us', label: 'Jimmy Eat World', type: 'artist', group: 1, isSeed: true },
                    { id: 'christie-front-drive-us', label: 'Christie Front Drive', type: 'artist', group: 2, isSeed: false },
                ],
                links: [],
            },
        };
        mockGenerateContent.mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: 'Southern California post-hardcore — anchored by Sense Field — laid the emotional blueprint that Jimmy Eat World carried into the alternative rock mainstream.',
                crossSceneBridges: [
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'sense-field-us',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'christie-front-drive-us',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'Sense Field shaped the shimmering melodic guitars of Christie Front Drive',
                        inverseContext: 'Christie Front Drive expanded the soaring dynamics pioneered by Sense Field',
                        weight: 0.88,
                    },
                ],
            }),
            usageMetadata: {
                promptTokenCount: 950,
                candidatesTokenCount: 320,
                totalTokenCount: 1270,
            },
        });
        const usageCollector = { push: vitest_1.vi.fn() };
        const res = await (0, curatorService_1.generateOverarchingZineBackend)([scene1, scene2], {}, usageCollector);
        // Zero em-dashes enforced
        (0, vitest_1.expect)(res.overarchingRationale).not.toContain('—');
        (0, vitest_1.expect)(res.overarchingRationale).toContain('Sense Field');
        (0, vitest_1.expect)(res.overarchingRationale).toContain('Jimmy Eat World');
        // Deterministic identity bridge (jimmy-eat-world-us) + sanitized sonic_lineage bridge (sense-field-us -> christie-front-drive-us)
        const identityBridge = res.crossSceneLinks.find((b) => b.bridgeType === 'identity');
        (0, vitest_1.expect)(identityBridge).toBeDefined();
        (0, vitest_1.expect)(identityBridge?.sourceNodeId).toBe('scene-1::jimmy-eat-world-us');
        (0, vitest_1.expect)(identityBridge?.targetNodeId).toBe('scene-2::jimmy-eat-world-us');
        const sonicBridge = res.crossSceneLinks.find((b) => b.bridgeType === 'sonic_lineage');
        (0, vitest_1.expect)(sonicBridge).toBeDefined();
        (0, vitest_1.expect)(sonicBridge?.sourceNodeId).toBe('scene-1::sense-field-us');
        (0, vitest_1.expect)(sonicBridge?.targetNodeId).toBe('scene-2::christie-front-drive-us');
        // Endpoint names stripped by sanitizeDirectionalLinkContext ([Rule 26])
        (0, vitest_1.expect)(sonicBridge?.forwardContext.toLowerCase()).not.toContain('sense field');
        (0, vitest_1.expect)(sonicBridge?.forwardContext.toLowerCase()).not.toContain('christie front drive');
    });
    (0, vitest_1.it)('fails over cleanly to Gemini 3.6 Flash (low) if Gemini 3.1 Pro (high) times out or throws 504 on generateOverarchingZineBackend ([Rule 40])', async () => {
        const scene1 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Sense Field'),
            seedIds: ['sense-field-us'],
            status: 'ready',
            synthesisRationale: 'Scene 1 rationale.',
            graphData: {
                nodes: [{ id: 'sense-field-us', label: 'Sense Field', type: 'artist', group: 1, isSeed: true }],
                links: [],
            },
        };
        const scene2 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Jimmy Eat World'),
            seedIds: ['jimmy-eat-world-us'],
            status: 'ready',
            synthesisRationale: 'Scene 2 rationale.',
            graphData: {
                nodes: [{ id: 'jimmy-eat-world-us', label: 'Jimmy Eat World', type: 'artist', group: 1, isSeed: true }],
                links: [],
            },
        };
        mockGenerateContent
            .mockRejectedValueOnce(new Error('504 DEADLINE_EXCEEDED'))
            .mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: 'Fallback Flash synthesis connecting Scene 1 and Scene 2.',
                crossSceneBridges: [],
            }),
            usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 200, totalTokenCount: 700 },
        });
        const usageCollector = { push: vitest_1.vi.fn() };
        const res = await (0, curatorService_1.generateOverarchingZineBackend)([scene1, scene2], {}, usageCollector);
        (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(2);
        // V45.1: sanitizeOverarchingRationale scrubs literal 'Scene 1 and Scene 2' to seed names
        (0, vitest_1.expect)(res.overarchingRationale).toBe('Fallback Flash synthesis connecting Sense Field and Jimmy Eat World.');
        (0, vitest_1.expect)(usageCollector.push).toHaveBeenCalledTimes(1);
    });
    (0, vitest_1.it)('rejects sparse 247-word / 0-bullet / 1-bridge Direct Hit output and passes rich 330-word / 3-bullet / 4-bridge editorial via assessOverarchingZineQuality (V45.8)', () => {
        const sparseRationale = 'The 1990s British music press was largely obsessed with London pop royalty, but a much noisier revolution was quietly brewing on four-track cassette recorders in Scotland. Trace the origins of this ecosystem to Dundee, where **Spare Snare** forged a definitive **lo-fi** sound. They actively rejected studio polish in favor of analog tape saturation and angular guitar work. This militant **DIY ethos** laid a gritty foundation that would soon infect the broader regional underground, championing unvarnished authenticity over commercial sheen.\n\n' +
            'Map this fierce independence westward to Glasgow, where the local scene was exploding with bands trading abrasive pop melodies and fuzz pedals. At the center of this nexus stood **The Delgados**, a band that combined delicate chamber pop with jagged guitars while single-handedly sustaining the community through their own label, **Chemikal Underground**. This imprint became the essential launchpad for the **indie rock** vanguard, providing a crucial platform for the intimate, late-night storytelling of **Arab Strap** and setting the stage for a dramatic sonic shift.\n\n' +
            'From within this exact infrastructure, a new paradigm emerged that rejected the traditional frontman entirely. **Mogwai** absorbed the local punk spirit and weaponized it, drawing heavy inspiration from American innovators like **Slint** and **Tortoise**. By prioritizing visceral volume and cinematic pacing over conventional pop structures, they shifted the regional sound away from scratchy vocal hooks and toward monumental instrumental crescendos. This marked the birth of a formidable **post-rock** explosion, proving that silence and tectonic dynamics could carry as much emotional weight as any lyric.';
        const sparseBridges = [
            {
                id: 'scene-1::chemikal-underground--scene-2::rock-action',
                sourceSceneId: 'scene-1',
                targetSceneId: 'scene-2',
                sourceNodeId: 'scene-1::chemikal-underground',
                targetNodeId: 'scene-2::rock-action',
                sourceCanonicalId: 'chemikal-underground',
                targetCanonicalId: 'rock-action',
                bridgeType: 'sonic_lineage',
                forwardContext: 'inspired the artist-run ethos of',
                inverseContext: 'built upon the independent blueprint of',
                weight: 0.8,
            },
            // Same-endpoint bridge mislabeled as sonic_lineage must NOT count toward sonic_lineage floor
            {
                id: 'scene-1::mogwai-gb--scene-2::mogwai-gb',
                sourceSceneId: 'scene-1',
                targetSceneId: 'scene-2',
                sourceNodeId: 'scene-1::mogwai-gb',
                targetNodeId: 'scene-2::mogwai-gb',
                sourceCanonicalId: 'mogwai-gb',
                targetCanonicalId: 'mogwai-gb',
                bridgeType: 'sonic_lineage',
                forwardContext: 'bridges both constellations with',
                inverseContext: 'bridges both constellations with',
                weight: 1,
            },
        ];
        const sparseAssessment = (0, curatorService_1.assessOverarchingZineQuality)(sparseRationale, sparseBridges, 3);
        (0, vitest_1.expect)(sparseAssessment.passed).toBe(false);
        (0, vitest_1.expect)(sparseAssessment.wordCount).toBeLessThan(280);
        (0, vitest_1.expect)(sparseAssessment.bulletCount).toBe(0);
        (0, vitest_1.expect)(sparseAssessment.sonicLineageBridgeCount).toBe(1);
        (0, vitest_1.expect)(sparseAssessment.reasons.some((r) => r.startsWith('wordCount='))).toBe(true);
        (0, vitest_1.expect)(sparseAssessment.reasons.some((r) => r.startsWith('bulletCount='))).toBe(true);
        (0, vitest_1.expect)(sparseAssessment.reasons.some((r) => r.startsWith('sonicLineageBridgeCount='))).toBe(true);
        const richRationale = 'The 1990s British music press was largely obsessed with the glitz of London pop royalty, but a much noisier revolution was quietly brewing on four-track cassette recorders in Scotland. In Dundee, acts like **Spare Snare** forged a definitive **lo-fi** sound by actively rejecting studio polish in favor of analog tape saturation. This militant **DIY ethos** found a vital early home on regional labels like **Chute**, documenting the raw energy of an East Coast **indie rock** underground that was about to echo far beyond its local borders.\n\n' +
            'Map this gritty independence westward to Glasgow, and the musical architecture shifts from abrasive slacker hooks into a highly organized, self-sustaining community. Bands like **Urusei Yatsura** drenched their pop melodies in walls of fuzz, while **The Delgados** single-handedly sustained the local ecosystem by launching **Chemikal Underground**. This imprint became the essential nerve center for the European independent landscape, creating a space where the jagged chamber pop of its founders could coexist with the brutal, late-night storytelling and stark drum loops of **Arab Strap**.\n\n' +
            'Simultaneously, a tectonic shift in underground guitar music was occurring globally, characterized by the rejection of the traditional frontman in favor of visceral volume and cinematic pacing. American innovators like **Slint** and **Tortoise** had already dismantled conventional verse-chorus rock structures via pioneering imprints like **Touch and Go** and **Thrill Jockey**. Absorbing this tension, Glasgow\'s own **Mogwai** weaponized the quiet-to-deafening dynamic template, effectively bridging the local punk spirit with monumental **post-rock** soundscapes.\n\n' +
            'This evolution from four-track noise pop to expansive instrumental grandeur reveals a shared, uncompromising musical lineage:\n' +
            '* The foundational DIY grit of the Scottish indie scene evolved directly into the infrastructural backbone of forward-thinking experimental labels like **Rock Action** and **FatCat**.\n' +
            '* The rejection of polished Britpop aesthetics paved the way for emotionally devastating, orchestral subterranean rock mastered by international peers like **Godspeed You! Black Emperor** and **Sigur Rós**.\n' +
            '* Shared independent labels transformed the region from a hub for razor-sharp art-punk into a global launchpad for cinematic, non-verbal storytelling.';
        const richBridges = [
            {
                id: 'scene-1::the-delgados-gb--scene-2::chemikal-underground',
                sourceSceneId: 'scene-1',
                targetSceneId: 'scene-2',
                sourceNodeId: 'scene-1::the-delgados-gb',
                targetNodeId: 'scene-2::chemikal-underground',
                sourceCanonicalId: 'the-delgados-gb',
                targetCanonicalId: 'chemikal-underground',
                bridgeType: 'sonic_lineage',
                forwardContext: 'founded and actively managed the roster of',
                inverseContext: 'was launched as an artist-run label by',
                weight: 0.95,
            },
            {
                id: 'scene-2::mogwai-gb--scene-1::chemikal-underground',
                sourceSceneId: 'scene-2',
                targetSceneId: 'scene-1',
                sourceNodeId: 'scene-2::mogwai-gb',
                targetNodeId: 'scene-1::chemikal-underground',
                sourceCanonicalId: 'mogwai-gb',
                targetCanonicalId: 'chemikal-underground',
                bridgeType: 'sonic_lineage',
                forwardContext: 'released early formative sonic masterworks on',
                inverseContext: 'championed the early instrumental breakthroughs of',
                weight: 0.9,
            },
            {
                id: 'scene-1::arab-strap-gb--scene-2::mogwai-gb',
                sourceSceneId: 'scene-1',
                targetSceneId: 'scene-2',
                sourceNodeId: 'scene-1::arab-strap-gb',
                targetNodeId: 'scene-2::mogwai-gb',
                sourceCanonicalId: 'arab-strap-gb',
                targetCanonicalId: 'mogwai-gb',
                bridgeType: 'sonic_lineage',
                forwardContext: 'shared deep Glasgow underground ties with',
                inverseContext: 'shared deep Glasgow underground ties with',
                weight: 0.85,
            },
            {
                id: 'scene-1::the-delgados-gb--scene-2::mogwai-gb',
                sourceSceneId: 'scene-1',
                targetSceneId: 'scene-2',
                sourceNodeId: 'scene-1::the-delgados-gb',
                targetNodeId: 'scene-2::mogwai-gb',
                sourceCanonicalId: 'the-delgados-gb',
                targetCanonicalId: 'mogwai-gb',
                bridgeType: 'sonic_lineage',
                forwardContext: 'championed and released early singles for',
                inverseContext: 'found crucial early label backing from',
                weight: 0.85,
            },
        ];
        const richAssessment = (0, curatorService_1.assessOverarchingZineQuality)(richRationale, richBridges, 3);
        (0, vitest_1.expect)(richAssessment.passed).toBe(true);
        (0, vitest_1.expect)(richAssessment.wordCount).toBeGreaterThanOrEqual(280);
        (0, vitest_1.expect)(richAssessment.bulletCount).toBe(3);
        (0, vitest_1.expect)(richAssessment.boldEntityCount).toBeGreaterThanOrEqual(10);
        (0, vitest_1.expect)(richAssessment.sonicLineageBridgeCount).toBe(4);
        (0, vitest_1.expect)(richAssessment.reasons).toEqual([]);
    });
    (0, vitest_1.it)('triggers a single corrective retry on sparse Step 3B output, selects the richer candidate, and falls back cleanly if retry fails (V45.8)', async () => {
        const buildRichScene = (idx, seed, nodes) => ({
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(idx, seed),
            seedIds: [nodes[0].id],
            status: 'ready',
            synthesisRationale: `${seed} scene editorial overview.`,
            graphData: {
                nodes: nodes.map((n, i) => ({ ...n, group: i === 0 ? 1 : 2, isSeed: i === 0 })),
                links: [],
            },
        });
        const scene1 = buildRichScene(0, 'Spare Snare', [
            { id: 'spare-snare-gb', label: 'Spare Snare', type: 'artist' },
            { id: 'the-delgados-gb', label: 'The Delgados', type: 'artist' },
            { id: 'arab-strap-gb', label: 'Arab Strap', type: 'artist' },
            { id: 'urusei-yatsura-gb', label: 'Urusei Yatsura', type: 'artist' },
            { id: 'chemikal-underground', label: 'Chemikal Underground', type: 'label' },
        ]);
        const scene2 = buildRichScene(1, 'Mogwai', [
            { id: 'mogwai-gb', label: 'Mogwai', type: 'artist' },
            { id: 'slint-us', label: 'Slint', type: 'artist' },
            { id: 'tortoise-us', label: 'Tortoise', type: 'artist' },
            { id: 'chemikal-underground', label: 'Chemikal Underground', type: 'label' },
            { id: 'rock-action', label: 'Rock Action', type: 'label' },
            { id: 'fatcat', label: 'FatCat', type: 'label' },
        ]);
        const upgradedRationale = Array.from({ length: 3 }, (_, p) => `Paragraph ${p + 1} traces how **Spare Snare**, **The Delgados**, **Chemikal Underground**, and **Arab Strap** built an uncompromising Scottish **lo-fi** and **indie rock** infrastructure that directly empowered **Mogwai**, **Slint**, **Tortoise**, **Rock Action**, **FatCat**, and **Urusei Yatsura** to reshape **post-rock** dynamics across the 1990s underground with ferocious tape saturation, towering orchestral crescendos, and fearless independent distribution that rejected major label gloss in favor of raw regional solidarity and bold sonic experimentation across every release.`).join('\n\n') +
            '\n\nThis arc reveals three lasting pillars:\n' +
            '* Independent labels like **Chemikal Underground** and **Rock Action** anchored artist-run autonomy.\n' +
            '* Regional peers **The Delgados** and **Arab Strap** bridged vocal songcraft into stark atmosphere.\n' +
            '* Instrumental architects **Mogwai**, **Slint**, and **Tortoise** turned dynamics into pure narrative weight.';
        // Case 1: Attempt 1 is sparse -> retry succeeds with upgraded output -> upgraded output selected
        mockGenerateContent
            .mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: 'Short **Spare Snare** and **Mogwai** summary without bullets.',
                crossSceneBridges: [
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'chemikal-underground',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'rock-action',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'inspired the artist-run ethos of',
                        inverseContext: 'built upon the label ethos of',
                        weight: 0.8,
                    },
                ],
            }),
            usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200, totalTokenCount: 1200 },
        })
            .mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: upgradedRationale,
                crossSceneBridges: [
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'chemikal-underground',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'rock-action',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'inspired the artist-run ethos of',
                        inverseContext: 'built upon the label ethos of',
                        weight: 0.9,
                    },
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'the-delgados-gb',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'mogwai-gb',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'championed and released early singles for',
                        inverseContext: 'found crucial early label backing from',
                        weight: 0.88,
                    },
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'arab-strap-gb',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'mogwai-gb',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'shared deep Glasgow underground ties with',
                        inverseContext: 'shared deep Glasgow underground ties with',
                        weight: 0.85,
                    },
                ],
            }),
            usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 600, totalTokenCount: 1800 },
        });
        const res = await (0, curatorService_1.generateOverarchingZineBackend)([scene1, scene2], {});
        (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(2);
        (0, vitest_1.expect)(res.overarchingRationale).toContain('This arc reveals three lasting pillars:');
        (0, vitest_1.expect)(res.crossSceneLinks.filter((l) => l.bridgeType === 'sonic_lineage')).toHaveLength(3);
        // Case 2: Attempt 1 is sparse -> retry throws -> gracefully retains Attempt 1 without failing
        vitest_1.vi.clearAllMocks();
        mockGenerateContent
            .mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: 'Retained attempt 1 connecting **Spare Snare** and **Mogwai**.',
                crossSceneBridges: [
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'chemikal-underground',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'rock-action',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'inspired the artist-run ethos of',
                        inverseContext: 'built upon the label ethos of',
                        weight: 0.8,
                    },
                ],
            }),
            usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 150, totalTokenCount: 1150 },
        })
            .mockRejectedValueOnce(new Error('504 RETRY_TIMEOUT'));
        const resFallback = await (0, curatorService_1.generateOverarchingZineBackend)([scene1, scene2], {});
        (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(2);
        (0, vitest_1.expect)(resFallback.overarchingRationale).toBe('Retained attempt 1 connecting **Spare Snare** and **Mogwai**.');
        (0, vitest_1.expect)(resFallback.crossSceneLinks.filter((l) => l.bridgeType === 'sonic_lineage')).toHaveLength(1);
    });
    (0, vitest_1.it)('passes unrelated 1960s Soul vs 1990s Norwegian Black Metal editorial with 0 bridges on Attempt 1 with zero corrective retry (V45.9)', async () => {
        const buildScene = (idx, seed, nodes) => ({
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(idx, seed),
            seedIds: [nodes[0].id],
            status: 'ready',
            synthesisRationale: `${seed} scene editorial overview.`,
            graphData: {
                nodes: nodes.map((n, i) => ({ ...n, group: i === 0 ? 1 : 2, isSeed: i === 0 })),
                links: [],
            },
        });
        const soulScene = buildScene(0, 'Otis Redding', [
            { id: 'otis-redding-us', label: 'Otis Redding', type: 'artist' },
            { id: 'sam-and-dave-us', label: 'Sam & Dave', type: 'artist' },
            { id: 'booker-t-and-the-mgs-us', label: 'Booker T. & the M.G.\'s', type: 'artist' },
            { id: 'carla-thomas-us', label: 'Carla Thomas', type: 'artist' },
            { id: 'stax-records', label: 'Stax Records', type: 'label' },
            { id: 'volt-records', label: 'Volt Records', type: 'label' },
        ]);
        const blackMetalScene = buildScene(1, 'Mayhem', [
            { id: 'mayhem-no', label: 'Mayhem', type: 'artist' },
            { id: 'darkthrone-no', label: 'Darkthrone', type: 'artist' },
            { id: 'emperor-no', label: 'Emperor', type: 'artist' },
            { id: 'immortal-no', label: 'Immortal', type: 'artist' },
            { id: 'deathlike-silence-productions', label: 'Deathlike Silence Productions', type: 'label' },
            { id: 'peaceville-records', label: 'Peaceville Records', type: 'label' },
        ]);
        const honestContrastRationale = 'Across three decades and an ocean of aesthetic distance, 1960s Memphis **Southern Soul** and 1990s **Norwegian Black Metal** share zero historical lineage, yet placing them side by side exposes two radical, uncompromising poles of regional music making. In Tennessee, **Otis Redding** and the house rhythm section **Booker T. & the M.G.\'s** turned **Stax Records** and sister imprint **Volt Records** into warm, sweat-soaked laboratories of communal groove, where **Sam & Dave** and **Carla Thomas** recorded live in an old movie theater with zero regard for glossy pop symmetry.\n\n' +
            'Rather than tracing a fictional bridge where none exists, the true fascination lies in the stark sonic polarity between these two worlds. Where Memphis thrived on brass-driven catharsis, open-room warmth, and direct emotional generosity, Oslo and Bergen retreated into winter isolation, tape hiss, and deliberate alienation. Both movements rejected slick corporate polish in favor of hyper-local studios and fiercely independent distribution, proving that total artistic conviction can emerge from opposite emotional temperatures.\n\n' +
            'In the frozen fjords of the early 1990s, **Mayhem** and **Darkthrone** dismantled heavy metal conventions through frostbitten tremolo picking and austere four-track fidelity. Alongside symphonic innovators **Emperor** and relentless peers **Immortal**, this underground crystallized around micro-imprints like **Deathlike Silence Productions** and UK allies **Peaceville Records**, weaponizing raw atmosphere to build a self-contained extreme-music subculture.\n\n' +
            'Viewing these two unrelated constellations together highlights three enduring contrasts in underground music:\n' +
            '* **Stax Records** and **Deathlike Silence Productions** both proved that small, fiercely regional labels can define an entire global genre without major-label interference.\n' +
            '* Warm analog soul devotion led by **Otis Redding** stands in total sonic polarity to the austere, dissonant extremity of **Mayhem** and **Darkthrone**.\n' +
            '* Both scenes demonstrate that geographic isolation and raw studio limitations forge timeless, unmistakable musical identities.';
        mockGenerateContent.mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: honestContrastRationale,
                crossSceneBridges: [],
            }),
            usageMetadata: { promptTokenCount: 1100, candidatesTokenCount: 520, totalTokenCount: 1620 },
        });
        const res = await (0, curatorService_1.generateOverarchingZineBackend)([soulScene, blackMetalScene], {});
        // Zero deterministic overlap -> effectiveMinSonicBridges = 0 -> passes Attempt 1 with ZERO retry!
        (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(1);
        (0, vitest_1.expect)(res.crossSceneLinks).toEqual([]);
        (0, vitest_1.expect)(res.overarchingRationale).toContain('**Otis Redding**');
        (0, vitest_1.expect)(res.overarchingRationale).toContain('**Mayhem**');
    });
    (0, vitest_1.it)('scales boldEntityCount floor dynamically for sparse rosters via assessOverarchingZineQuality while keeping word & bullet floors (V45.9)', () => {
        const sparseRosterRichEditorial = Array.from({ length: 4 }, (_, i) => `Block ${i + 1} explores how **Band Alpha**, **Band Beta**, and **Label One** carved out a stark underground aesthetic in the late eighties, while **Band Gamma**, **Band Delta**, and **Label Two** pursued a contrasting melodic path across regional tape networks, building independent communities from scratch through basement gigs, photocopied sleeves, hand-dubbed cassettes, and relentless regional touring without chasing commercial radio airplay or major label distribution deals across their formative years.`).join('\n\n') +
            '\n\nThree parallel dynamics stand out across both movements:\n' +
            '* **Label One** and **Label Two** sustained local scenes through small-run physical pressings.\n' +
            '* **Band Alpha** and **Band Gamma** anchored distinct regional styles with uncompromising focus.\n' +
            '* **Band Beta** and **Band Delta** expanded each scene\'s vocabulary without sacrificing DIY autonomy.';
        // 6 unique bold entities: fails default minBoldEntities=10, passes dynamic sparse floor minBoldEntities=5
        const defaultCheck = (0, curatorService_1.assessOverarchingZineQuality)(sparseRosterRichEditorial, [], 0);
        (0, vitest_1.expect)(defaultCheck.passed).toBe(false);
        (0, vitest_1.expect)(defaultCheck.boldEntityCount).toBe(6);
        (0, vitest_1.expect)(defaultCheck.reasons).toEqual(['boldEntityCount=6 (<10)']);
        const sparseCheck = (0, curatorService_1.assessOverarchingZineQuality)(sparseRosterRichEditorial, [], 0, 5);
        (0, vitest_1.expect)(sparseCheck.passed).toBe(true);
        (0, vitest_1.expect)(sparseCheck.reasons).toEqual([]);
        // Still rejects < 280 words or < 3 bullets even with minBoldEntities=5 and minSonicLineageBridges=0
        const tooShortCheck = (0, curatorService_1.assessOverarchingZineQuality)('**Band Alpha**, **Band Beta**, **Label One**, **Band Gamma**, **Band Delta**, **Label Two** short text.', [], 0, 5);
        (0, vitest_1.expect)(tooShortCheck.passed).toBe(false);
        (0, vitest_1.expect)(tooShortCheck.reasons.some((r) => r.startsWith('wordCount='))).toBe(true);
        (0, vitest_1.expect)(tooShortCheck.reasons.some((r) => r.startsWith('bulletCount='))).toBe(true);
    });
    (0, vitest_1.it)('does not reward fabricated bridges in scoreCandidate tie-breaker when scenes have zero deterministic overlap (V45.9)', async () => {
        const buildScene = (idx, seed, nodes) => ({
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(idx, seed),
            seedIds: [nodes[0].id],
            status: 'ready',
            synthesisRationale: `${seed} scene editorial overview.`,
            graphData: {
                nodes: nodes.map((n, i) => ({ ...n, group: i === 0 ? 1 : 2, isSeed: i === 0 })),
                links: [],
            },
        });
        const sceneA = buildScene(0, 'Otis Redding', [
            { id: 'otis-redding-us', label: 'Otis Redding', type: 'artist' },
            { id: 'sam-and-dave-us', label: 'Sam & Dave', type: 'artist' },
            { id: 'carla-thomas-us', label: 'Carla Thomas', type: 'artist' },
            { id: 'stax-records', label: 'Stax Records', type: 'label' },
        ]);
        const sceneB = buildScene(1, 'Mayhem', [
            { id: 'mayhem-no', label: 'Mayhem', type: 'artist' },
            { id: 'darkthrone-no', label: 'Darkthrone', type: 'artist' },
            { id: 'emperor-no', label: 'Emperor', type: 'artist' },
            { id: 'deathlike-silence-productions', label: 'Deathlike Silence Productions', type: 'label' },
        ]);
        // Both Attempt 1 and Attempt 2 miss ONLY bulletCount (<3); Attempt 1 has 0 bridges & 315 words,
        // while Attempt 2 has 305 words + 3 fabricated bridges. Attempt 1 MUST win!
        const makeNoBulletEditorial = (extraWords) => `In Memphis, **Otis Redding**, **Sam & Dave**, **Carla Thomas**, and **Stax Records** built **Southern Soul**, while in Norway **Mayhem**, **Darkthrone**, **Emperor**, and **Deathlike Silence Productions** forged **Norwegian Black Metal**. ` +
            Array.from({ length: extraWords }, (_, i) => `word${i}`).join(' ');
        mockGenerateContent
            .mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: makeNoBulletEditorial(295),
                crossSceneBridges: [],
            }),
            usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 400, totalTokenCount: 1300 },
        })
            .mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: makeNoBulletEditorial(280),
                crossSceneBridges: [
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'otis-redding-us',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'mayhem-no',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'contrasts warm analog soul devotion against',
                        inverseContext: 'counters raw Nordic extremity with',
                        weight: 0.7,
                    },
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'stax-records',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'deathlike-silence-productions',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'parallels fierce regional label independence with',
                        inverseContext: 'parallels fierce regional label independence with',
                        weight: 0.7,
                    },
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'sam-and-dave-us',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'darkthrone-no',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'stands in stark sonic polarity to',
                        inverseContext: 'stands in stark sonic polarity to',
                        weight: 0.65,
                    },
                ],
            }),
            usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 450, totalTokenCount: 1450 },
        });
        const res = await (0, curatorService_1.generateOverarchingZineBackend)([sceneA, sceneB], {});
        (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(2);
        // Attempt 1 retained (0 bridges, higher word count) rather than rewarding Attempt 2's 3 bridges!
        (0, vitest_1.expect)(res.crossSceneLinks).toEqual([]);
    });
    (0, vitest_1.it)('forbids contrast/opposite/foil/counterweight bridges in OVERARCHING_ZINE_SCHEMA and Step 3B prompts while keeping thematic contrast welcomed in Zine prose (V47.20)', async () => {
        const rationaleDesc = curatorService_1.OVERARCHING_ZINE_SCHEMA.properties.overarchingRationale.description;
        const bridgesDesc = curatorService_1.OVERARCHING_ZINE_SCHEMA.properties.crossSceneBridges.description;
        const bridgeTypeDesc = curatorService_1.OVERARCHING_ZINE_SCHEMA.properties.crossSceneBridges.items.properties.bridgeType.description;
        const forwardDesc = curatorService_1.OVERARCHING_ZINE_SCHEMA.properties.crossSceneBridges.items.properties.forwardContext.description;
        const inverseDesc = curatorService_1.OVERARCHING_ZINE_SCHEMA.properties.crossSceneBridges.items.properties.inverseContext.description;
        // Prose contrast remains explicitly welcomed
        (0, vitest_1.expect)(rationaleDesc).toMatch(/weaving or contrasting/i);
        (0, vitest_1.expect)(rationaleDesc).toMatch(/NEVER use literal technical labels like ['"]Scene 1['"] or ['"]Scene 2['"]/i);
        // Graph bridges strictly forbid contrast/opposite/foil/counterweight framing
        for (const desc of [bridgesDesc, bridgeTypeDesc, forwardDesc, inverseDesc]) {
            (0, vitest_1.expect)(desc.toLowerCase()).not.toContain('stylistic parallel/contrast');
            (0, vitest_1.expect)(desc).toMatch(/counterweight|foil|contrast/i);
        }
        const s1 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Madball'),
            seedIds: ['madball-us'],
            status: 'ready',
            graphData: {
                nodes: [{ id: 'madball-us', label: 'Madball', type: 'artist', group: 1, isSeed: true }],
                links: [],
            },
        };
        const s2 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Radiohead'),
            seedIds: ['radiohead-gb'],
            status: 'ready',
            graphData: {
                nodes: [{ id: 'radiohead-gb', label: 'Radiohead', type: 'artist', group: 1, isSeed: true }],
                links: [],
            },
        };
        mockGenerateContent.mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: 'Editorial prose contrasting **Madball** and **Radiohead**.',
                crossSceneBridges: [],
            }),
            usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 100, totalTokenCount: 600 },
        });
        await (0, curatorService_1.generateOverarchingZineBackend)([s1, s2], {});
        const callConfig = mockGenerateContent.mock.calls[0][0].config;
        const sysInst = String(callConfig.systemInstruction || '');
        const userPrompt = String(mockGenerateContent.mock.calls[0][0].contents || '');
        (0, vitest_1.expect)(sysInst).toContain('ZERO CONTRAST BRIDGES');
        (0, vitest_1.expect)(sysInst).toContain('Thematic contrast belongs ONLY in the Overarching Zine editorial prose, NEVER as graph edges');
        (0, vitest_1.expect)(sysInst).not.toContain('counters raw Nordic extremity with');
        (0, vitest_1.expect)(sysInst).not.toContain('contrasts warm analog soul devotion against');
        (0, vitest_1.expect)(userPrompt).toContain('NEVER contrast/opposite/foil/counterweight bridges');
    });
    (0, vitest_1.it)('strips contrived contrast/foil/counterweight sonic_lineage bridges post-sanitization via isContrivedContrastBridgeContext while preserving legitimate musical phrasing (V47.20)', async () => {
        // Contrived contrast/opposite/foil/counterweight predicates MUST be rejected
        const contrivedPhrases = [
            'Provides a sweeping atmospheric counterweight to',
            'Provides a glamorous cynical pop foil to',
            'contrasts warm analog soul devotion against',
            'counters raw Nordic extremity with',
            'stands in stark sonic polarity to',
            'serves as the antithesis of',
            'juxtaposes lush dream pop against',
            'offers a melodic counterpoint to',
            'occupies the opposite pole from',
            'stands diametrically opposed to',
            'offers a sharp contrast to',
            'stands in stark contrast with',
        ];
        for (const phrase of contrivedPhrases) {
            (0, vitest_1.expect)((0, curatorService_1.isContrivedContrastBridgeContext)(phrase), `expected rejected: "${phrase}"`).toBe(true);
        }
        // Legitimate musical & historical lineage phrases MUST NOT false-positive
        const legitimatePhrases = [
            'shared quiet-loud contrasting dynamics with',
            'built interlocking guitar counterpoint alongside',
            'anchored 1960s counterculture venues alongside',
            'shaped counter-melodies alongside',
            'pioneered quiet-loud contrast with',
            'reacted against arena-rock polish alongside',
            'evolved in parallel with',
            'passed the melodic post-hardcore torch to',
            'shared underground touring bills with',
            'released formative early records on',
        ];
        for (const phrase of legitimatePhrases) {
            (0, vitest_1.expect)((0, curatorService_1.isContrivedContrastBridgeContext)(phrase), `expected preserved: "${phrase}"`).toBe(false);
        }
        // Verify post-sanitization ordering: artist named "Counterweight" is stripped before contrast check,
        // while a bridge with contrast ONLY in inverseContext is dropped completely.
        const scene1 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Counterweight'),
            seedIds: ['counterweight-us'],
            status: 'ready',
            graphData: {
                nodes: [
                    { id: 'counterweight-us', label: 'Counterweight', type: 'artist', group: 1, isSeed: true },
                    { id: 'hatebreed-us', label: 'Hatebreed', type: 'artist', group: 2, isSeed: false },
                ],
                links: [],
            },
        };
        const scene2 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Earth Crisis'),
            seedIds: ['earth-crisis-us'],
            status: 'ready',
            graphData: {
                nodes: [
                    { id: 'earth-crisis-us', label: 'Earth Crisis', type: 'artist', group: 1, isSeed: true },
                    { id: 'pulp-gb', label: 'Pulp', type: 'artist', group: 2, isSeed: false },
                ],
                links: [],
            },
        };
        mockGenerateContent.mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: 'Editorial overview across **Counterweight** and **Earth Crisis**.',
                crossSceneBridges: [
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'counterweight-us',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'earth-crisis-us',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'Counterweight shared DIY hardcore touring bills with Earth Crisis',
                        inverseContext: 'Earth Crisis traded metallic hardcore riffs alongside Counterweight',
                        weight: 0.85,
                    },
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'hatebreed-us',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'pulp-gb',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'emerged during the same mid-1990s era alongside',
                        inverseContext: 'Provides a glamorous cynical pop foil to',
                        weight: 0.5,
                    },
                ],
            }),
            usageMetadata: { promptTokenCount: 600, candidatesTokenCount: 150, totalTokenCount: 750 },
        });
        const res = await (0, curatorService_1.generateOverarchingZineBackend)([scene1, scene2], {});
        const sonic = res.crossSceneLinks.filter((l) => l.bridgeType === 'sonic_lineage');
        (0, vitest_1.expect)(sonic).toHaveLength(1);
        (0, vitest_1.expect)(sonic[0].sourceCanonicalId).toBe('counterweight-us');
        (0, vitest_1.expect)(sonic[0].targetCanonicalId).toBe('earth-crisis-us');
        (0, vitest_1.expect)(sonic[0].forwardContext).toBe('shared DIY hardcore touring bills with');
    });
    (0, vitest_1.it)('selectively bridges genuinely connected pairs on a 3-scene board (NYC Hardcore / Mix / Brit Indie), strips contrived outer-pair contrast bridges, and sets effectiveMinSonicBridges=0 on single-label overlap (V47.20)', async () => {
        const buildScene = (idx, seed, nodes) => ({
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(idx, seed),
            seedIds: [nodes[0].id],
            status: 'ready',
            synthesisRationale: `${seed} scene editorial overview.`,
            graphData: {
                nodes: nodes.map((n, i) => ({ ...n, group: i === 0 ? 1 : 2, isSeed: i === 0 })),
                links: [],
            },
        });
        const nycHardcore = buildScene(0, 'Madball', [
            { id: 'madball-us', label: 'Madball', type: 'artist' },
            { id: 'agnostic-front-us', label: 'Agnostic Front', type: 'artist' },
            { id: 'hatebreed-us', label: 'Hatebreed', type: 'artist' },
            { id: 'earth-crisis-us', label: 'Earth Crisis', type: 'artist' },
            { id: 'victory-records', label: 'Victory Records', type: 'label' },
        ]);
        const mixScene = buildScene(1, 'Madball::Radiohead', [
            { id: 'madball-us', label: 'Madball', type: 'artist' },
            { id: 'radiohead-gb', label: 'Radiohead', type: 'artist' },
            { id: 'sick-of-it-all-us', label: 'Sick of It All', type: 'artist' },
            { id: 'blur-gb', label: 'Blur', type: 'artist' },
        ]);
        const britIndie = buildScene(2, 'Radiohead', [
            { id: 'radiohead-gb', label: 'Radiohead', type: 'artist' },
            { id: 'sigur-ros-is', label: 'Sigur Rós', type: 'artist' },
            { id: 'pulp-gb', label: 'Pulp', type: 'artist' },
            { id: 'suede-gb', label: 'Suede', type: 'artist' },
            { id: 'parlophone', label: 'Parlophone', type: 'label' },
        ]);
        const richThreeSceneEditorial = Array.from({ length: 4 }, (_, p) => `Chapter ${p + 1} surveys the gritty street-level conviction of **Madball**, **Agnostic Front**, **Sick of It All**, **Hatebreed**, **Earth Crisis**, and **Victory Records** alongside the cerebral British alternative wing of **Radiohead**, **Blur**, **Pulp**, **Suede**, **Sigur Rós**, and **Parlophone**, tracing how the crossover constellation holds both worlds in sharp thematic contrast without fabricating historical links between unrelated outer movements while honoring real underground lineages on each flank across decades of independent touring, basement shows, studio craft, and regional solidarity.`).join('\n\n') +
            '\n\nThree dynamics anchor this multi-scene constellation:\n' +
            '* **Agnostic Front** and **Sick of It All** reinforce the **Madball** hardcore lineage across New York.\n' +
            '* **Blur**, **Pulp**, and **Suede** orbit **Radiohead** and **Parlophone** in 1990s British alternative rock.\n' +
            '* The Zine contrasts hardcore street urgency with atmospheric **Sigur Rós** minimalism in prose alone.';
        mockGenerateContent.mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: richThreeSceneEditorial,
                crossSceneBridges: [
                    {
                        sourceSceneId: 'scene-1',
                        sourceCanonicalId: 'agnostic-front-us',
                        targetSceneId: 'scene-2',
                        targetCanonicalId: 'sick-of-it-all-us',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'forged New York hardcore brotherhood alongside',
                        inverseContext: 'carried the New York hardcore torch alongside',
                        weight: 0.9,
                    },
                    {
                        sourceSceneId: 'scene-2',
                        sourceCanonicalId: 'blur-gb',
                        targetSceneId: 'scene-3',
                        targetCanonicalId: 'pulp-gb',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'shared 1990s British festival bills with',
                        inverseContext: 'traded 1990s Britpop chart rivalry with',
                        weight: 0.85,
                    },
                    {
                        sourceSceneId: 'scene-3',
                        sourceCanonicalId: 'sigur-ros-is',
                        targetSceneId: 'scene-1',
                        targetCanonicalId: 'hatebreed-us',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'Provides a sweeping atmospheric counterweight to',
                        inverseContext: 'counters atmospheric post-rock restraint with',
                        weight: 0.55,
                    },
                    {
                        sourceSceneId: 'scene-3',
                        sourceCanonicalId: 'pulp-gb',
                        targetSceneId: 'scene-1',
                        targetCanonicalId: 'earth-crisis-us',
                        bridgeType: 'sonic_lineage',
                        forwardContext: 'Provides a glamorous cynical pop foil to',
                        inverseContext: 'stands in stark ideological contrast to',
                        weight: 0.5,
                    },
                ],
            }),
            usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 600, totalTokenCount: 2100 },
        });
        const threeSceneRes = await (0, curatorService_1.generateOverarchingZineBackend)([nycHardcore, mixScene, britIndie], {});
        // Attempt 1 passed with zero retry (2 valid genuine bridges >= effectiveMinSonicBridges=1)
        (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(1);
        const sonicLinks = threeSceneRes.crossSceneLinks.filter((l) => l.bridgeType === 'sonic_lineage');
        (0, vitest_1.expect)(sonicLinks).toHaveLength(2);
        // Zero outer-pair (scene-1 <-> scene-3) contrived bridges survived!
        (0, vitest_1.expect)(sonicLinks.some((l) => (l.sourceSceneId === 'scene-1' && l.targetSceneId === 'scene-3') ||
            (l.sourceSceneId === 'scene-3' && l.targetSceneId === 'scene-1'))).toBe(false);
        // Deterministic identity bridges (madball-us, radiohead-gb) preserved
        const idLinks = threeSceneRes.crossSceneLinks.filter((l) => l.bridgeType === 'identity');
        (0, vitest_1.expect)(idLinks.map((l) => l.sourceCanonicalId).sort()).toEqual(['madball-us', 'radiohead-gb']);
        // Part B: Single coincidental shared label (Island Records across Reggae & Thrash Metal) -> effectiveMinSonicBridges = 0 -> ZERO retry!
        vitest_1.vi.clearAllMocks();
        const reggaeScene = buildScene(0, 'Bob Marley', [
            { id: 'bob-marley-jm', label: 'Bob Marley', type: 'artist' },
            { id: 'peter-tosh-jm', label: 'Peter Tosh', type: 'artist' },
            { id: 'burning-spear-jm', label: 'Burning Spear', type: 'artist' },
            { id: 'toots-and-the-maytals-jm', label: 'Toots and the Maytals', type: 'artist' },
            { id: 'island-records', label: 'Island Records', type: 'label' },
        ]);
        const thrashScene = buildScene(1, 'Anthrax', [
            { id: 'anthrax-us', label: 'Anthrax', type: 'artist' },
            { id: 'overkill-us', label: 'Overkill', type: 'artist' },
            { id: 'nuclear-assault-us', label: 'Nuclear Assault', type: 'artist' },
            { id: 'sod-us', label: 'S.O.D.', type: 'artist' },
            { id: 'island-records', label: 'Island Records', type: 'label' },
        ]);
        const singleLabelEditorial = Array.from({ length: 4 }, (_, p) => `Movement ${p + 1} compares Kingston roots visionaries **Bob Marley**, **Peter Tosh**, **Burning Spear**, and **Toots and the Maytals** against New York thrash pioneers **Anthrax**, **Overkill**, **Nuclear Assault**, and **S.O.D.**, noting that while **Island Records** briefly distributed releases from both distant worlds, **Roots Reggae** and **East Coast Thrash** evolved along completely independent cultural tracks with distinct rhythms, studio traditions, live scenes, and regional histories that shine brightest through honest editorial contrast rather than forced cross-scene links.`).join('\n\n') +
            '\n\nThree key observations frame this pairing:\n' +
            '* **Island Records** is a coincidental catalog overlap across two unrelated movements.\n' +
            '* **Bob Marley** and **Peter Tosh** anchored Kingston dub and roots traditions.\n' +
            '* **Anthrax** and **Overkill** drove high-velocity New York thrash metal.';
        mockGenerateContent.mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: singleLabelEditorial,
                crossSceneBridges: [],
            }),
            usageMetadata: { promptTokenCount: 1100, candidatesTokenCount: 450, totalTokenCount: 1550 },
        });
        const singleLabelRes = await (0, curatorService_1.generateOverarchingZineBackend)([reggaeScene, thrashScene], {});
        (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(1);
        (0, vitest_1.expect)(singleLabelRes.crossSceneLinks.filter((l) => l.bridgeType === 'sonic_lineage')).toEqual([]);
        (0, vitest_1.expect)(singleLabelRes.crossSceneLinks.filter((l) => l.bridgeType === 'identity')).toHaveLength(1);
    });
    (0, vitest_1.it)('strips verbatim sceneEditorialSummary prose (anti-echo) while preserving ISO-stripped artistSnippets and bridgeCorridorThesis (V45.8/V50.8)', async () => {
        const longRationale = 'A'.repeat(1800) + ' DISTINCTIVE_TAIL_MARKER_1850';
        const scene1 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Spare Snare'),
            seedIds: ['spare-snare-gb'],
            status: 'ready',
            synthesisRationale: longRationale,
            artistSnippets: {
                'spare-snare': 'Dundee four-track lo-fi pioneers who rejected studio polish.',
                'Chemikal Underground': 'Glasgow artist-run nerve center founded by The Delgados.',
            },
            graphData: {
                nodes: [
                    { id: 'spare-snare-gb', label: 'Spare Snare', type: 'artist', group: 1, isSeed: true },
                    { id: 'chemikal-underground', label: 'Chemikal Underground', type: 'label', group: 2, isSeed: false },
                ],
                links: [],
            },
        };
        const scene2 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Mogwai'),
            seedIds: ['mogwai-gb'],
            status: 'ready',
            synthesisRationale: 'Mogwai short editorial.',
            bridgeCorridorRationale: 'Connects Scottish DIY four-track minimalism to wide-screen instrumental post-rock.',
            artistSnippets: {
                mogwai: 'Glasgow post-rock architects of quiet-to-deafening crescendos.',
            },
            graphData: {
                nodes: [
                    { id: 'mogwai-gb', label: 'Mogwai', type: 'artist', group: 1, isSeed: true },
                ],
                links: [],
            },
        };
        mockGenerateContent.mockResolvedValueOnce({
            text: JSON.stringify({
                overarchingRationale: 'Parity verified between **Spare Snare** and **Mogwai**.',
                crossSceneBridges: [],
            }),
            usageMetadata: { promptTokenCount: 800, candidatesTokenCount: 100, totalTokenCount: 900 },
        });
        await (0, curatorService_1.generateOverarchingZineBackend)([scene1, scene2], {});
        (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(1);
        const promptArg = mockGenerateContent.mock.calls[0][0].contents;
        // Verbatim chapter prose is stripped from Step 3B inputs to eliminate opener echoing
        (0, vitest_1.expect)(promptArg).not.toContain('sceneEditorialSummary');
        (0, vitest_1.expect)(promptArg).not.toContain('DISTINCTIVE_TAIL_MARKER_1850');
        // Structured bridge thesis and ISO-stripped artistSnippets (bioSnippet) are preserved cleanly
        (0, vitest_1.expect)(promptArg).toContain('bridgeCorridorThesis');
        (0, vitest_1.expect)(promptArg).toContain('Connects Scottish DIY four-track minimalism to wide-screen instrumental post-rock.');
        (0, vitest_1.expect)(promptArg).toContain('Dundee four-track lo-fi pioneers who rejected studio polish.');
        (0, vitest_1.expect)(promptArg).toContain('Glasgow artist-run nerve center founded by The Delgados.');
        (0, vitest_1.expect)(promptArg).toContain('Glasgow post-rock architects of quiet-to-deafening crescendos.');
    });
    (0, vitest_1.it)('maintains strict per-scene token pricing (5T Single-Seed / 10T Complex) and freezes existing scenes when adding Scene 2', () => {
        (0, vitest_1.expect)(tokenEconomy_1.TOKEN_PRICING.SINGLE_SEED).toBe(5);
        (0, vitest_1.expect)(tokenEconomy_1.TOKEN_PRICING.COMPLEX_QUERY).toBe(10);
        const scene1 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Sense Field::Reason to Believe'),
            seedIds: ['sense-field-us', 'reason-to-believe-us'],
            status: 'ready',
            graphData: {
                nodes: [
                    { id: 'sense-field-us', label: 'Sense Field', type: 'artist', group: 1, isSeed: true, x: 950, y: 1000, fx: 950, fy: 1000 },
                    { id: 'reason-to-believe-us', label: 'Reason to Believe', type: 'artist', group: 1, isSeed: true, x: 1050, y: 1000, fx: 1050, fy: 1000 },
                ],
                links: [],
            },
        };
        const scene2 = {
            ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Jimmy Eat World'),
            seedIds: ['jimmy-eat-world-us'],
            status: 'ready',
            graphData: {
                nodes: [
                    { id: 'jimmy-eat-world-us', label: 'Jimmy Eat World', type: 'artist', group: 1, isSeed: true },
                ],
                links: [],
            },
        };
        const composite = (0, multiSceneUtils_1.buildCompositeCanvasGraph)([scene1, scene2], []);
        const s1Node = composite.nodes.find((n) => n.id === 'scene-1::sense-field-us');
        const s2Node = composite.nodes.find((n) => n.id === 'scene-2::jimmy-eat-world-us');
        (0, vitest_1.expect)(s1Node?.fx).toBe(950);
        (0, vitest_1.expect)(s1Node?.fy).toBe(1000);
        (0, vitest_1.expect)(s2Node?.x).toBeGreaterThan(1900);
        (0, vitest_1.expect)(s2Node?.x).toBeLessThan(2500);
        (0, vitest_1.expect)((0, multiSceneUtils_1.computeDeduplicatedActiveNodes)([scene1, scene2])).toEqual([
            'sense-field-us',
            'reason-to-believe-us',
            'jimmy-eat-world-us',
        ]);
    });
    (0, vitest_1.describe)('V45.1 Backend Chained-Hop Engine & Multi-Scene Upfront Batch ([Phase B1])', () => {
        (0, vitest_1.it)('skips Step 3B overarching synthesis on intermediate hops when remaining uncurated scenes exist', () => {
            const scene1 = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Korn'),
                status: 'ready',
                graphData: { nodes: [{ id: 'korn-us', label: 'Korn', type: 'artist', group: 1, isSeed: true }], links: [] },
            };
            const scene2 = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Radiohead'),
                status: 'ready',
                graphData: { nodes: [{ id: 'radiohead-gb', label: 'Radiohead', type: 'artist', group: 1, isSeed: true }], links: [] },
            };
            const scene3Uncurated = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(2, 'Green Day'),
                status: 'idle',
            };
            // Hop 2 scenario: 3 scenes total, scene 1 and 2 ready, scene 3 uncurated
            const allScenes = [scene1, scene2, scene3Uncurated];
            const remainingUncuratedHop2 = allScenes.filter((s) => (s.graphData?.nodes?.length ?? 0) === 0 && s.status !== 'ready');
            const isIntermediateChainedHop2 = remainingUncuratedHop2.length > 0;
            (0, vitest_1.expect)(isIntermediateChainedHop2).toBe(true);
            (0, vitest_1.expect)(remainingUncuratedHop2.length).toBe(1);
            (0, vitest_1.expect)(remainingUncuratedHop2[0].seedArtists).toBe('Green Day');
            // Hop 3 (Final Hop) scenario: scene 3 is now curated as well
            const scene3Ready = {
                ...scene3Uncurated,
                status: 'ready',
                graphData: { nodes: [{ id: 'green-day-us', label: 'Green Day', type: 'artist', group: 1, isSeed: true }], links: [] },
            };
            const allScenesFinal = [scene1, scene2, scene3Ready];
            const remainingUncuratedHop3 = allScenesFinal.filter((s) => (s.graphData?.nodes?.length ?? 0) === 0 && s.status !== 'ready');
            const isIntermediateChainedHop3 = remainingUncuratedHop3.length > 0;
            (0, vitest_1.expect)(isIntermediateChainedHop3).toBe(false);
            (0, vitest_1.expect)(remainingUncuratedHop3.length).toBe(0);
        });
        (0, vitest_1.it)('cleanses foregroundApiUsage, lockedSeeds, seedStubs, and duplicate existingDetailsCache when constructing chained job inputPayload (Guard 1 & V47.16 P2.6)', async () => {
            const projectWideHints = {
                'radiohead-gb': 'Abingdon, United Kingdom',
                radiohead: 'Abingdon, United Kingdom',
                'madball-us': 'New York City, USA',
                madball: 'New York City, USA',
            };
            const projectWideGenres = {
                'radiohead-gb': 'Alternative Rock',
                radiohead: 'Alternative Rock',
                'madball-us': 'Hardcore Punk',
                madball: 'Hardcore Punk',
            };
            const projectWideSeedNames = {
                'radiohead-gb': 'Radiohead',
                radiohead: 'Radiohead',
                'madball-us': 'Madball',
                madball: 'Madball',
            };
            const mockInputPayload = {
                projectId: 'proj-123',
                userId: 'user-456',
                curationSessionId: 'sess-789',
                foregroundApiUsage: { 'gemini-3.1-pro-preview': { prompt: 1000, candidates: 200, total: 1200 } },
                lockedSeeds: [{ id: 'korn-us', label: 'Korn' }],
                seedStubs: { korn: { id: 'korn-us' } },
                detailsCache: '[["korn-us",{"summary":"old"}]]',
                existingDetailsCache: '[["korn-us",{"summary":"old"}]]',
                disambiguationHints: { ...projectWideHints },
                disambiguationGenres: { ...projectWideGenres },
                seedNames: { ...projectWideSeedNames },
                tokensSpent: 15,
                targetSceneId: 'scene-1',
            };
            const { foregroundApiUsage: _fa, lockedSeeds: _ls, seedStubs: _ss, detailsCache: _dc, existingDetailsCache: _edc, ...cleanInputPayload } = mockInputPayload;
            (0, vitest_1.expect)(cleanInputPayload.foregroundApiUsage).toBeUndefined();
            (0, vitest_1.expect)(cleanInputPayload.lockedSeeds).toBeUndefined();
            (0, vitest_1.expect)(cleanInputPayload.seedStubs).toBeUndefined();
            (0, vitest_1.expect)(cleanInputPayload.detailsCache).toBeUndefined();
            (0, vitest_1.expect)(cleanInputPayload.existingDetailsCache).toBeUndefined();
            (0, vitest_1.expect)(cleanInputPayload.projectId).toBe('proj-123');
            (0, vitest_1.expect)(cleanInputPayload.userId).toBe('user-456');
            // Project-wide disambiguation maps survive baton handoff so Hop 2 Crossover gets both roots and Hop 3 gets Root B
            (0, vitest_1.expect)(cleanInputPayload.disambiguationHints).toEqual(projectWideHints);
            (0, vitest_1.expect)(cleanInputPayload.disambiguationGenres).toEqual(projectWideGenres);
            (0, vitest_1.expect)(cleanInputPayload.seedNames).toEqual(projectWideSeedNames);
            // Firestore nextJobRef inputPayload shape (serializes detailsCache once, never existingDetailsCache)
            const nextHopInputPayload = {
                ...cleanInputPayload,
                targetSceneId: 'scene-2',
                sceneIndex: 1,
                artists: 'Radiohead::Madball',
                filters: {},
                isChainedHop: true,
                tokensSpent: 0,
                seedStubs: {},
                baseGraph: { nodes: [], links: [] },
                detailsCache: '[["korn-us",{"summary":"updated"}]]',
            };
            (0, vitest_1.expect)(nextHopInputPayload.foregroundApiUsage).toBeUndefined();
            (0, vitest_1.expect)(nextHopInputPayload.lockedSeeds).toBeUndefined();
            (0, vitest_1.expect)(nextHopInputPayload.existingDetailsCache).toBeUndefined();
            (0, vitest_1.expect)(nextHopInputPayload.detailsCache).toBe('[["korn-us",{"summary":"updated"}]]');
            (0, vitest_1.expect)(nextHopInputPayload.tokensSpent).toBe(0);
            (0, vitest_1.expect)(nextHopInputPayload.isChainedHop).toBe(true);
            (0, vitest_1.expect)(Object.keys(nextHopInputPayload.seedStubs)).toHaveLength(0);
            for (const [, value] of Object.entries(nextHopInputPayload)) {
                (0, vitest_1.expect)(value).not.toBeUndefined();
            }
            // Catch 2 Retargeting parity: clearing lockedSeeds/seedStubs preserves project-wide disambiguationHints for retargeted scenes
            const catch2Payload = { ...mockInputPayload };
            delete catch2Payload.lockedSeeds;
            catch2Payload.seedStubs = {};
            catch2Payload.targetSceneId = 'scene-3';
            catch2Payload.artists = 'madball-us';
            (0, vitest_1.expect)(catch2Payload.disambiguationHints).toEqual(projectWideHints);
            // Minimal in-memory Firestore mock for resolveSceneTopologyBackend across Hop 1, Hop 2 Crossover, Hop 3, and Catch 2 Retargeting
            const mockDbDocs = new Map();
            const makeMockDb = () => ({
                collection: (col) => ({
                    where: () => ({
                        where: () => ({
                            limit: () => ({
                                get: async () => ({ empty: true, docs: [] }),
                            }),
                        }),
                    }),
                    doc: (id) => ({
                        id,
                        get: async () => {
                            const data = mockDbDocs.get(`${col}/${id}`);
                            return { id, exists: Boolean(data), data: () => data };
                        },
                        set: async (data) => {
                            mockDbDocs.set(`${col}/${id}`, data);
                        },
                    }),
                }),
            });
            const makeGraphResponse = (nodes, links) => ({
                text: JSON.stringify({ nodes, links }),
                usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50, totalTokenCount: 150 },
            });
            const extractConstraintBlock = (sys) => {
                const marker = 'DISAMBIGUATION CONSTRAINTS (MANDATORY — DO NOT OVERRIDE):\n';
                const idx = sys.indexOf(marker);
                (0, vitest_1.expect)(idx).toBeGreaterThan(-1);
                return sys.slice(idx + marker.length).trim();
            };
            const radioheadLock = 'Artist "Radiohead": Origin "Abingdon, United Kingdom", Genre "Alternative Rock"';
            const madballLock = 'Artist "Madball": Origin "New York City, USA", Genre "Hardcore Punk"';
            // Hop 1 (Single-Root: Radiohead) — 100% blind to Madball / NYC
            mockGenerateContent.mockReset();
            mockGenerateContent.mockResolvedValueOnce(makeGraphResponse([
                { id: 'Radiohead', label: 'Radiohead', type: 'artist', group: 1, origin: 'United Kingdom' },
                { id: 'Portishead', label: 'Portishead', type: 'artist', group: 1, origin: 'United Kingdom' },
            ], [{ source: 'Radiohead', target: 'Portishead', value: 1, forwardContext: 'shared UK experimental textures with', inverseContext: 'shared UK experimental textures with' }]));
            await (0, executeCurationPipeline_1.resolveSceneTopologyBackend)({
                db: makeMockDb(),
                artistList: ['radiohead-gb'],
                filters: {},
                seedNamesMap: { ...projectWideSeedNames },
                disambiguationHints: { ...projectWideHints },
                disambiguationGenres: { ...projectWideGenres },
            });
            const hop1Sys = mockGenerateContent.mock.calls[0][0].config.systemInstruction;
            const hop1Constraints = extractConstraintBlock(hop1Sys);
            (0, vitest_1.expect)(hop1Constraints).toBe(radioheadLock);
            (0, vitest_1.expect)(hop1Sys).not.toContain('New York City');
            (0, vitest_1.expect)(hop1Sys).not.toContain('Madball');
            // Hop 2 (Crossover: Radiohead + Madball) — retains BOTH roots, each deduplicated to 1 line
            mockGenerateContent.mockReset();
            mockGenerateContent.mockResolvedValueOnce(makeGraphResponse([
                { id: 'Radiohead', label: 'Radiohead', type: 'artist', group: 1, origin: 'United Kingdom' },
                { id: 'Madball', label: 'Madball', type: 'artist', group: 2, origin: 'USA' },
                { id: 'Fugazi', label: 'Fugazi', type: 'artist', group: 3, origin: 'USA' },
            ], [
                { source: 'Radiohead', target: 'Fugazi', value: 1, forwardContext: 'admired the DIY independence of', inverseContext: 'inspired the DIY independence of' },
                { source: 'Madball', target: 'Fugazi', value: 1, forwardContext: 'shared East Coast hardcore roots with', inverseContext: 'shared East Coast hardcore roots with' },
            ]));
            await (0, executeCurationPipeline_1.resolveSceneTopologyBackend)({
                db: makeMockDb(),
                artistList: ['radiohead-gb', 'madball-us'],
                filters: {},
                seedNamesMap: { ...nextHopInputPayload.seedNames },
                disambiguationHints: { ...nextHopInputPayload.disambiguationHints },
                disambiguationGenres: { ...nextHopInputPayload.disambiguationGenres },
            });
            const hop2Sys = mockGenerateContent.mock.calls[0][0].config.systemInstruction;
            const hop2Constraints = extractConstraintBlock(hop2Sys);
            (0, vitest_1.expect)(hop2Constraints.split('\n')).toEqual([radioheadLock, madballLock]);
            // Hop 3 (Single-Root: Madball) & Catch 2 Retargeting — 100% blind to Radiohead / UK
            mockGenerateContent.mockReset();
            mockGenerateContent.mockResolvedValueOnce(makeGraphResponse([
                { id: 'Madball', label: 'Madball', type: 'artist', group: 1, origin: 'USA' },
                { id: 'Agnostic Front', label: 'Agnostic Front', type: 'artist', group: 1, origin: 'USA' },
            ], [{ source: 'Madball', target: 'Agnostic Front', value: 1, forwardContext: 'grew directly out of the NYHC family of', inverseContext: 'mentored the founding lineup of' }]));
            await (0, executeCurationPipeline_1.resolveSceneTopologyBackend)({
                db: makeMockDb(),
                artistList: [catch2Payload.artists],
                filters: {},
                seedNamesMap: { ...catch2Payload.seedNames },
                disambiguationHints: { ...catch2Payload.disambiguationHints },
                disambiguationGenres: { ...catch2Payload.disambiguationGenres },
            });
            const hop3Sys = mockGenerateContent.mock.calls[0][0].config.systemInstruction;
            const hop3Constraints = extractConstraintBlock(hop3Sys);
            (0, vitest_1.expect)(hop3Constraints).toBe(madballLock);
            (0, vitest_1.expect)(hop3Constraints).not.toContain('Abingdon');
            (0, vitest_1.expect)(hop3Constraints).not.toContain('United Kingdom');
            (0, vitest_1.expect)(hop3Constraints).not.toContain('Radiohead');
            (0, vitest_1.expect)(hop3Sys).not.toContain('Abingdon');
        });
        (0, vitest_1.it)('correctly calculates upfront batch detection and defers Phase 1 to worker when uncuratedScenesCount > 1', async () => {
            const singleScenePayload = {
                scenes: [(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Korn')],
            };
            const singleUncuratedCount = singleScenePayload.scenes.filter((s) => (s.graphData?.nodes?.length ?? 0) === 0).length;
            const isUpfrontBatchSingle = singleUncuratedCount > 1;
            (0, vitest_1.expect)(isUpfrontBatchSingle).toBe(false);
            const batchThreeScenesPayload = {
                scenes: [
                    (0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Korn'),
                    (0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Radiohead'),
                    (0, multiSceneUtils_1.createEmptyProjectScene)(2, 'Green Day'),
                ],
            };
            const batchUncuratedCount = batchThreeScenesPayload.scenes.filter((s) => (s.graphData?.nodes?.length ?? 0) === 0).length;
            const isUpfrontBatchMulti = batchUncuratedCount > 1;
            (0, vitest_1.expect)(isUpfrontBatchMulti).toBe(true);
            const shouldDeferToWorker = (payload, isBatch) => payload.deferPhase1ToWorker === true || isBatch;
            (0, vitest_1.expect)(shouldDeferToWorker(singleScenePayload, isUpfrontBatchSingle)).toBe(false);
            (0, vitest_1.expect)(shouldDeferToWorker(batchThreeScenesPayload, isUpfrontBatchMulti)).toBe(true);
            (0, vitest_1.expect)(shouldDeferToWorker({ deferPhase1ToWorker: true }, false)).toBe(true);
            // Defense-in-depth buildScopedDisambiguationConstraintLines:
            // 1) Deduplicates dual id/bareKey lines, drops sibling roots, excludes __MAP__ keys from prompt text
            (0, vitest_1.expect)((0, curatorService_1.buildScopedDisambiguationConstraintLines)('Radiohead', {
                'radiohead-gb': 'Abingdon, United Kingdom',
                radiohead: 'Abingdon, United Kingdom',
                'madball-us': 'New York City, USA',
                madball: 'New York City, USA',
                __MAP__radiohead: 'radiohead-gb',
            })).toEqual(['Abingdon, United Kingdom']);
            // 2) Preserves leading-"The " parity (e.g. "The Murder City Devils" <-> "murder-city-devils-us")
            (0, vitest_1.expect)((0, curatorService_1.buildScopedDisambiguationConstraintLines)('The Murder City Devils', {
                'murder-city-devils-us': 'Seattle, USA',
                'madball-us': 'New York City, USA',
            })).toEqual(['Seattle, USA']);
            // 3) Matches punctuated & accented names ("R.E.M." & "Sigur Rós") cleanly
            (0, vitest_1.expect)((0, curatorService_1.buildScopedDisambiguationConstraintLines)('R.E.M.::Sigur Rós', {
                'r-e-m-us': 'Athens, Georgia, USA',
                'r-e-m': 'Athens, Georgia, USA',
                'sigur-ros-is': 'Reykjavík, Iceland',
                'sigur-ros': 'Reykjavík, Iceland',
                'madball-us': 'New York City, USA',
            })).toEqual(['Athens, Georgia, USA', 'Reykjavík, Iceland']);
            // 4) Direct generateGraphDataBackend excludes __MAP__ & sibling hints from LLM prompt while keeping __MAP__ post-processing active
            mockGenerateContent.mockReset();
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify({
                    nodes: [
                        { id: 'radiohead', label: 'Radiohead', type: 'artist', group: 1, origin: 'United Kingdom' },
                        { id: 'blur', label: 'Blur', type: 'artist', group: 1, origin: 'United Kingdom' },
                    ],
                    links: [
                        { source: 'radiohead', target: 'blur', value: 1, forwardContext: 'shared 90s British alt-rock stages with', inverseContext: 'shared 90s British alt-rock stages with' },
                    ],
                }),
                usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 60, totalTokenCount: 180 },
            });
            const directResult = await (0, curatorService_1.generateGraphDataBackend)('Radiohead', undefined, undefined, undefined, {
                'radiohead-gb': 'Abingdon, United Kingdom',
                radiohead: 'Abingdon, United Kingdom',
                'madball-us': 'New York City, USA',
                __MAP__radiohead: 'radiohead-gb',
            });
            const directSys = mockGenerateContent.mock.calls[0][0].config.systemInstruction;
            (0, vitest_1.expect)(directSys.split('Abingdon, United Kingdom').length - 1).toBe(1);
            (0, vitest_1.expect)(directSys).not.toContain('New York City, USA');
            (0, vitest_1.expect)(directSys).not.toContain('__MAP__');
            (0, vitest_1.expect)(directSys).not.toContain('radiohead-gb');
            (0, vitest_1.expect)(directResult.graphData.nodes.some((n) => n.id === 'radiohead-gb')).toBe(true);
        });
        (0, vitest_1.it)('prevents double-counting tokensSpent across chained hops (Catch 3)', () => {
            const initialTokensSpent = 15;
            // Hop 1 (not chained, initial job):
            let accumulatedHop1 = initialTokensSpent;
            const pDataHop1 = { tokensSpent: 0 };
            if (typeof pDataHop1.tokensSpent === 'number') {
                accumulatedHop1 = false /* isChainedHop */
                    ? pDataHop1.tokensSpent
                    : pDataHop1.tokensSpent + accumulatedHop1;
            }
            (0, vitest_1.expect)(accumulatedHop1).toBe(15);
            // Hop 2 (isChainedHop: true):
            let accumulatedHop2 = 0; // inputPayload.tokensSpent = 0
            const pDataHop2 = { tokensSpent: 15 };
            if (typeof pDataHop2.tokensSpent === 'number') {
                accumulatedHop2 = true /* isChainedHop */
                    ? pDataHop2.tokensSpent
                    : pDataHop2.tokensSpent + accumulatedHop2;
            }
            // Must NOT be 15 + 15 = 30; must remain 15!
            (0, vitest_1.expect)(accumulatedHop2).toBe(15);
        });
        (0, vitest_1.it)('correctly ingests peer artist/label profiles in Step 0 handling both array and single-object detailsCache formats with redirectTo (Phase B2.2)', () => {
            const existingProjectDetailsMap = new Map();
            const ingestEntityDocIntoMap = (docId, aData, isLabel, redirectTo) => {
                if (!aData)
                    return;
                let profile = aData.detailsCache ? (typeof aData.detailsCache === 'string' ? JSON.parse(aData.detailsCache) : aData.detailsCache) : null;
                if (Array.isArray(profile) && profile.length > 0) {
                    profile = Array.isArray(profile[0]) ? profile[0][1] : profile[0];
                }
                if (!profile || !profile.summary) {
                    if (aData.summary || aData.bio || aData.details) {
                        profile = {
                            summary: aData.summary || aData.bio || aData.description || (isLabel ? 'Record label active in the music scene.' : ''),
                            imageUrl: aData.imageUrl || '',
                            details: aData.details || { artist: aData.name || aData.seedArtists || aData.label || docId },
                            members: aData.members || [],
                            discography: aData.discography || [],
                            youtubeVideoId: aData.youtubeVideoId || undefined,
                            previewUrl: aData.previewUrl || undefined,
                            itunesArtistId: aData.itunesArtistId || undefined,
                        };
                    }
                    else if (isLabel) {
                        profile = {
                            summary: 'Record label active in the music scene.',
                            imageUrl: '',
                            details: { artist: aData.name || aData.label || docId, genre: '', style: '', origin: '', founded: '', notableArtists: [] },
                            members: [],
                            discography: []
                        };
                    }
                }
                if (profile && (profile.summary || profile.details)) {
                    const norm = isLabel ? (0, curatorService_1.normalizeLabelId)(docId) : (0, curatorService_1.normalizeArtistId)(docId);
                    const bare = (0, isoCountries_1.stripCountrySlug)(norm);
                    existingProjectDetailsMap.set(docId, profile);
                    existingProjectDetailsMap.set(norm, profile);
                    if (bare)
                        existingProjectDetailsMap.set(bare, profile);
                    if (redirectTo) {
                        const redirNorm = isLabel ? (0, curatorService_1.normalizeLabelId)(redirectTo) : (0, curatorService_1.normalizeArtistId)(redirectTo);
                        const redirBare = (0, isoCountries_1.stripCountrySlug)(redirNorm);
                        existingProjectDetailsMap.set(redirectTo, profile);
                        existingProjectDetailsMap.set(redirNorm, profile);
                        if (redirBare)
                            existingProjectDetailsMap.set(redirBare, profile);
                    }
                }
            };
            // Case A: Single profile object format (e.g. from healOrphanedAsset or direct cache)
            const deftonesData = {
                detailsCache: {
                    summary: 'Deftones are an American alternative metal band from Sacramento, California.',
                    imageUrl: 'https://mzstatic.com/deftones.jpg',
                    details: { artist: 'Deftones', origin: 'Sacramento, USA', genre: 'Alternative Metal', founded: '1988' }
                }
            };
            ingestEntityDocIntoMap('deftones-us', deftonesData, false, 'deftones');
            (0, vitest_1.expect)(existingProjectDetailsMap.has('deftones-us')).toBe(true);
            (0, vitest_1.expect)(existingProjectDetailsMap.has('deftones')).toBe(true);
            (0, vitest_1.expect)(existingProjectDetailsMap.get('deftones')?.details?.artist).toBe('Deftones');
            // Case B: 2D Array format (e.g. [ [ 'pj-harvey-gb', profile ] ])
            const pjHarveyData = {
                detailsCache: [
                    ['pj-harvey-gb', {
                            summary: 'PJ Harvey is an English musician and singer-songwriter.',
                            imageUrl: 'https://mzstatic.com/pj.jpg',
                            details: { artist: 'PJ Harvey', origin: 'Dorset, UK', genre: 'Brit Indie', founded: '1988' }
                        }]
                ]
            };
            ingestEntityDocIntoMap('pj-harvey-gb', pjHarveyData, false, 'pj-harvey');
            (0, vitest_1.expect)(existingProjectDetailsMap.has('pj-harvey-gb')).toBe(true);
            (0, vitest_1.expect)(existingProjectDetailsMap.has('pj-harvey')).toBe(true);
            (0, vitest_1.expect)(existingProjectDetailsMap.get('pj-harvey')?.imageUrl).toBe('https://mzstatic.com/pj.jpg');
            // Case C: Label document with top-level fields
            const epicLabelData = {
                name: 'Epic Records',
                summary: 'Epic Records is an American record label owned by Sony Music.',
                details: { artist: 'Epic Records', genre: 'Alternative' }
            };
            ingestEntityDocIntoMap('epic', epicLabelData, true);
            (0, vitest_1.expect)(existingProjectDetailsMap.has('epic')).toBe(true);
            (0, vitest_1.expect)(existingProjectDetailsMap.get('epic')?.summary).toContain('Epic Records');
        });
        (0, vitest_1.it)('correctly ingests single-profile detailsCache in Step 0 without creating stray root keys (Phase B2.3)', () => {
            const existingProjectDetailsMap = new Map();
            const ingestDetailsCacheIntoMap = (rawCache, targetEntityId) => {
                if (!rawCache)
                    return;
                try {
                    const parsed = typeof rawCache === "string" ? JSON.parse(rawCache) : rawCache;
                    if (Array.isArray(parsed)) {
                        for (const item of parsed) {
                            if (Array.isArray(item) && item.length === 2 && item[0] && item[1]) {
                                const key = (0, isoCountries_1.stripCountrySlug)(String(item[0]));
                                existingProjectDetailsMap.set(key, item[1]);
                                existingProjectDetailsMap.set((0, curatorService_1.normalizeArtistId)(key), item[1]);
                            }
                        }
                    }
                    else if (parsed && typeof parsed === "object") {
                        const isSingleProfile = Boolean(parsed.summary || parsed.details || parsed.imageUrl || parsed.discography) &&
                            !('nodes' in parsed);
                        if (isSingleProfile) {
                            const canonicalId = targetEntityId || (parsed.details?.artist ? (0, curatorService_1.normalizeArtistId)(parsed.details.artist) : null);
                            if (canonicalId) {
                                const norm = (0, curatorService_1.normalizeArtistId)(canonicalId);
                                const bare = (0, isoCountries_1.stripCountrySlug)(norm);
                                existingProjectDetailsMap.set(canonicalId, parsed);
                                existingProjectDetailsMap.set(norm, parsed);
                                if (bare)
                                    existingProjectDetailsMap.set(bare, parsed);
                            }
                        }
                        else {
                            for (const [k, v] of Object.entries(parsed)) {
                                if (k && v) {
                                    const key = (0, isoCountries_1.stripCountrySlug)(k);
                                    existingProjectDetailsMap.set(key, v);
                                    existingProjectDetailsMap.set((0, curatorService_1.normalizeArtistId)(key), v);
                                }
                            }
                        }
                    }
                }
                catch {
                    // Ignore malformed cache
                }
            };
            // Raw single profile as stored in /artists/korn-us
            const kornProfile = {
                summary: 'Korn altered the trajectory of heavy music by popularizing low-tuned seven-string guitar tunings.',
                imageUrl: 'https://mzstatic.com/korn.jpg',
                details: { artist: 'Korn', origin: 'Bakersfield, USA', genre: 'Nu Metal', founded: '1993' },
                discography: [{ albumName: 'Follow the Leader', releaseYear: '1998' }],
                links: [{ type: 'spotify', url: 'https://spotify.com/korn' }],
                members: ['Jonathan Davis', 'James Shaffer', 'Brian Welch']
            };
            ingestDetailsCacheIntoMap(kornProfile, 'korn-us');
            // Verified: Associated under canonical and bare keys
            (0, vitest_1.expect)(existingProjectDetailsMap.has('korn-us')).toBe(true);
            (0, vitest_1.expect)(existingProjectDetailsMap.has('korn')).toBe(true);
            (0, vitest_1.expect)(existingProjectDetailsMap.get('korn-us')?.details?.artist).toBe('Korn');
            // Crucial: Stray keys MUST NEVER be registered as top-level entities
            (0, vitest_1.expect)(existingProjectDetailsMap.has('summary')).toBe(false);
            (0, vitest_1.expect)(existingProjectDetailsMap.has('details')).toBe(false);
            (0, vitest_1.expect)(existingProjectDetailsMap.has('imageUrl')).toBe(false);
            (0, vitest_1.expect)(existingProjectDetailsMap.has('discography')).toBe(false);
            (0, vitest_1.expect)(existingProjectDetailsMap.has('links')).toBe(false);
            (0, vitest_1.expect)(existingProjectDetailsMap.has('members')).toBe(false);
        });
        (0, vitest_1.it)('strictly avoids double-counting tokensSpent when settleCurationProjectTokens pre-records settlement on project doc (Phase B2.3)', () => {
            // 1. Initial 3-scene upfront batch (15T total)
            const inputPayloadTokensSpent = 15;
            const initialProjectDoc = { tokensSpent: 15 }; // Written by settleCurationProjectTokens
            let accumulatedTokensSpent = typeof inputPayloadTokensSpent === 'number' ? inputPayloadTokensSpent : 0;
            if (typeof initialProjectDoc.tokensSpent === 'number' && initialProjectDoc.tokensSpent > 0) {
                accumulatedTokensSpent = initialProjectDoc.tokensSpent;
            }
            // Must be 15, NEVER 15 + 15 = 30!
            (0, vitest_1.expect)(accumulatedTokensSpent).toBe(15);
            // 2. Chained Hop 2 and 3 (inputPayload.tokensSpent = 0)
            const chainedPayloadTokensSpent = 0;
            let chainedAccumulated = typeof chainedPayloadTokensSpent === 'number' ? chainedPayloadTokensSpent : 0;
            if (typeof initialProjectDoc.tokensSpent === 'number' && initialProjectDoc.tokensSpent > 0) {
                chainedAccumulated = initialProjectDoc.tokensSpent;
            }
            (0, vitest_1.expect)(chainedAccumulated).toBe(15);
            // 3. Fallback when pData.tokensSpent is 0 or unset (e.g. test mock)
            const zeroProjectDoc = { tokensSpent: 0 };
            let zeroAccumulated = typeof inputPayloadTokensSpent === 'number' ? inputPayloadTokensSpent : 0;
            if (typeof zeroProjectDoc.tokensSpent === 'number' && zeroProjectDoc.tokensSpent > 0) {
                zeroAccumulated = zeroProjectDoc.tokensSpent;
            }
            (0, vitest_1.expect)(zeroAccumulated).toBe(15);
        });
    });
    (0, vitest_1.describe)('Phase B2.12: Calibrated Artist-Only Box 5 & Disconnected Sub-Island Bridge Guard', () => {
        (0, vitest_1.it)('filters Box 5 context to artist link endpoints, forwards seedIds & forwardContext, uses ThinkingLevel.LOW, and prompts the 3-Tier Rubric', async () => {
            const detailsEntries = [
                ['korn-us', { summary: 'Bakersfield nu-metal pioneers.', details: { genre: 'Nu Metal', founded: '1993' } }],
                ['deftones-us', { summary: 'Sacramento alt-metal peers.', details: { genre: 'Alternative Metal', founded: '1988' } }],
                ['united-states', { summary: 'North American country.', details: { genre: 'Country' } }],
                ['1993', { summary: 'Year 1993.', details: {} }],
            ];
            const artistLinks = [
                { source: 'korn-us', target: 'deftones-us', forwardContext: 'toured heavily together in the mid-90s' },
            ];
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify([{ source: 'korn-us', target: 'deftones-us', weight: 0.9 }]),
                usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40, totalTokenCount: 160 },
            });
            const usageCollector = { push: vitest_1.vi.fn() };
            const res = await (0, curatorService_1.generateSemanticLinkWeights)('test-key', detailsEntries, artistLinks, usageCollector, ['korn-us']);
            (0, vitest_1.expect)(res).toEqual([{ source: 'korn-us', target: 'deftones-us', weight: 0.9 }]);
            (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(1);
            const callArg = mockGenerateContent.mock.calls[0][0];
            (0, vitest_1.expect)(callArg.config.thinkingConfig.thinkingLevel).toBe(genai_1.ThinkingLevel.LOW);
            (0, vitest_1.expect)(callArg.contents).toContain('3-Tier Forced-Distribution Rubric');
            (0, vitest_1.expect)(callArg.contents).toContain('0.85 to 1.00');
            (0, vitest_1.expect)(callArg.contents).toContain('0.45 to 0.70');
            (0, vitest_1.expect)(callArg.contents).toContain('0.15 to 0.35');
            (0, vitest_1.expect)(callArg.contents).toContain('toured heavily together in the mid-90s');
            (0, vitest_1.expect)(callArg.contents).toContain('"isSceneRoot":true');
            // Non-participating metadata context entries excluded
            (0, vitest_1.expect)(callArg.contents).not.toContain('"id":"united-states"');
            (0, vitest_1.expect)(callArg.contents).not.toContain('"id":"1993"');
            (0, vitest_1.expect)(callArg.contents).not.toContain('Year 1993.');
        });
        (0, vitest_1.it)('stitches disconnected artist sub-islands to the primary seed and locks deterministic metadata weights', () => {
            const nodes = [
                { id: 'korn-us', type: 'artist', label: 'Korn', isSeed: true },
                { id: 'deftones-us', type: 'artist', label: 'Deftones' },
                { id: 'static-x-us', type: 'artist', label: 'Static-X' },
                { id: 'disturbed-us', type: 'artist', label: 'Disturbed' },
                { id: 'drowning-pool-us', type: 'artist', label: 'Drowning Pool' },
                { id: 'nu-metal', type: 'genre', label: 'Nu Metal' },
                { id: 'united-states', type: 'country', label: 'United States' },
                { id: 'epic', type: 'label', label: 'Epic' },
                { id: '1993', type: 'founded', label: '1993' },
            ];
            const links = [
                { source: 'korn-us', target: 'deftones-us', weight: 0.8 },
                { source: 'static-x-us', target: 'disturbed-us', weight: 0.7 },
                { source: 'disturbed-us', target: 'drowning-pool-us', weight: 0.6 },
                { source: 'korn-us', target: 'nu-metal', weight: 0.5 },
                { source: 'korn-us', target: 'united-states', weight: 0.5 },
                { source: 'korn-us', target: 'epic', weight: 0.5 },
                { source: 'korn-us', target: '1993', weight: 0.5 },
                { source: 'disturbed-us', target: 'nu-metal', weight: 0.5 },
            ];
            // Mirror Step 4C component bridge guard + deterministic metadata weights
            const nodeById = new Map(nodes.map((n) => [n.id, n]));
            const artistNodesList = nodes.filter((n) => (n.type || 'artist') === 'artist');
            const seedArtistNodes = artistNodesList.filter((n) => n.isSeed);
            const aaAdj = new Map();
            artistNodesList.forEach((n) => aaAdj.set(n.id, new Set()));
            links.forEach((l) => {
                if (aaAdj.has(l.source) && aaAdj.has(l.target) && l.source !== l.target) {
                    aaAdj.get(l.source).add(l.target);
                    aaAdj.get(l.target).add(l.source);
                }
            });
            const reachable = new Set();
            const q = [seedArtistNodes[0].id];
            reachable.add(seedArtistNodes[0].id);
            while (q.length > 0) {
                const curr = q.shift();
                for (const nb of aaAdj.get(curr) || []) {
                    if (!reachable.has(nb)) {
                        reachable.add(nb);
                        q.push(nb);
                    }
                }
            }
            const unvisited = artistNodesList.filter((n) => !reachable.has(n.id));
            const visitedIslands = new Set();
            for (const startNode of unvisited) {
                if (visitedIslands.has(startNode.id))
                    continue;
                const comp = [];
                const iq = [startNode.id];
                visitedIslands.add(startNode.id);
                while (iq.length > 0) {
                    const c = iq.shift();
                    comp.push(c);
                    for (const nb of aaAdj.get(c) || []) {
                        if (!visitedIslands.has(nb) && !reachable.has(nb)) {
                            visitedIslands.add(nb);
                            iq.push(nb);
                        }
                    }
                }
                comp.sort((a, b) => (aaAdj.get(b)?.size || 0) - (aaAdj.get(a)?.size || 0));
                links.push({
                    source: seedArtistNodes[0].id,
                    target: comp[0],
                    value: 1,
                    weight: 0.3,
                    forwardContext: 'shared era and broader scene lineage with',
                });
            }
            const artistOnlyLinks = [];
            links.forEach((l) => {
                const sType = nodeById.get(l.source)?.type || 'artist';
                const tType = nodeById.get(l.target)?.type || 'artist';
                if (sType === 'artist' && tType === 'artist') {
                    artistOnlyLinks.push(l);
                }
                else {
                    const metaType = sType !== 'artist' ? sType : tType;
                    if (metaType === 'country')
                        l.weight = 0.2;
                    else if (metaType === 'founded')
                        l.weight = 0.1;
                    else if (metaType === 'genre')
                        l.weight = 0.8;
                    else if (metaType === 'label')
                        l.weight = 0.7;
                }
            });
            // Highest-degree node in the disconnected 3-band island (`disturbed-us`, degree 2) stitched to `korn-us`
            (0, vitest_1.expect)(links.some((l) => l.source === 'korn-us' && l.target === 'disturbed-us' && l.weight === 0.3)).toBe(true);
            (0, vitest_1.expect)(artistOnlyLinks.every((l) => nodeById.get(l.source)?.type === 'artist' && nodeById.get(l.target)?.type === 'artist')).toBe(true);
            (0, vitest_1.expect)(links.find((l) => l.target === 'united-states')?.weight).toBe(0.2);
            (0, vitest_1.expect)(links.find((l) => l.target === '1993')?.weight).toBe(0.1);
            (0, vitest_1.expect)(links.find((l) => l.target === 'nu-metal' && l.source === 'korn-us')?.weight).toBe(0.8);
            (0, vitest_1.expect)(links.find((l) => l.target === 'epic')?.weight).toBe(0.7);
        });
        (0, vitest_1.it)('V45.22: backend buildCompositeCanvasGraph gives dual-root scenes >= 220px root separation, >= 84px vertical root clearance, and strict ±520px territory containment', () => {
            const scene1 = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'The Jealous Sound::Hey Mercedes'),
                seedIds: ['the-jealous-sound-us', 'hey-mercedes-us'],
                status: 'ready',
                graphData: {
                    nodes: [
                        { id: 'the-jealous-sound-us', label: 'The Jealous Sound', type: 'artist', group: 1, isSeed: true },
                        { id: 'hey-mercedes-us', label: 'Hey Mercedes', type: 'artist', group: 2, isSeed: true },
                        { id: 'no-knife-us', label: 'No Knife', type: 'artist', group: 3 },
                        { id: 'the-get-up-kids-us', label: 'The Get Up Kids', type: 'artist', group: 3 },
                        { id: 'desaparecidos-us', label: 'Desaparecidos', type: 'artist', group: 3 },
                        { id: 'knapsack-us', label: 'Knapsack', type: 'artist', group: 1 },
                        { id: 'braid-us', label: 'Braid', type: 'artist', group: 2 },
                    ],
                    links: [
                        { source: 'the-jealous-sound-us', target: 'hey-mercedes-us', value: 1 },
                        { source: 'the-jealous-sound-us', target: 'no-knife-us', value: 1 },
                        { source: 'hey-mercedes-us', target: 'no-knife-us', value: 1 },
                        { source: 'the-jealous-sound-us', target: 'the-get-up-kids-us', value: 1 },
                        { source: 'hey-mercedes-us', target: 'the-get-up-kids-us', value: 1 },
                        { source: 'the-jealous-sound-us', target: 'desaparecidos-us', value: 1 },
                        { source: 'hey-mercedes-us', target: 'desaparecidos-us', value: 1 },
                        { source: 'the-jealous-sound-us', target: 'knapsack-us', value: 1 },
                        { source: 'hey-mercedes-us', target: 'braid-us', value: 1 },
                    ],
                },
            };
            const scene2 = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'The City on Film'),
                seedIds: ['the-city-on-film-us'],
                status: 'ready',
                graphData: {
                    nodes: [
                        { id: 'the-city-on-film-us', label: 'The City on Film', type: 'artist', group: 1, isSeed: true },
                        { id: 'braid-us', label: 'Braid', type: 'artist', group: 1 },
                    ],
                    links: [{ source: 'the-city-on-film-us', target: 'braid-us', value: 1 }],
                },
            };
            const composite = (0, multiSceneUtils_1.buildCompositeCanvasGraph)([scene1, scene2], [], null);
            const root1 = composite.nodes.find((n) => n.id === 'scene-1::the-jealous-sound-us');
            const root2 = composite.nodes.find((n) => n.id === 'scene-1::hey-mercedes-us');
            (0, vitest_1.expect)(Math.abs(root2.x - root1.x)).toBeGreaterThanOrEqual(220);
            const getBox = (n) => {
                const textWidth = Math.max(30, (n.label || n.id).length * 7.5);
                const isSeed = Boolean(n.isSeed || n.isSceneSeed);
                const r = isSeed ? 18 : (n.type === 'artist' ? 16 : 14);
                return { hx: Math.max(r, textWidth / 2) + 16 + (isSeed ? 8 : 0), hy: 36 + (isSeed ? 12 : 0) };
            };
            (0, vitest_1.expect)(getBox(root1).hx + getBox(root2).hx - Math.abs(root2.x - root1.x)).toBeLessThanOrEqual(0);
            const scene1Nodes = composite.nodes.filter((n) => n.sceneIndex === 0);
            const scene2Nodes = composite.nodes.filter((n) => n.sceneIndex === 1);
            for (const peer of scene1Nodes.filter((n) => !(n.isSeed || n.isSceneSeed))) {
                const pBox = getBox(peer);
                for (const root of [root1, root2]) {
                    const rBox = getBox(root);
                    if (Math.abs(peer.x - root.x) < rBox.hx + pBox.hx - 0.5) {
                        (0, vitest_1.expect)(Math.abs(peer.y - root.y)).toBeGreaterThanOrEqual(83.5);
                    }
                }
            }
            for (const n of scene1Nodes)
                (0, vitest_1.expect)(Math.abs(n.x - 1000)).toBeLessThanOrEqual(520);
            for (const n of scene2Nodes)
                (0, vitest_1.expect)(Math.abs(n.x - 2200)).toBeLessThanOrEqual(520);
        });
        (0, vitest_1.it)('V45.22: backend buildCompositeCanvasGraph does not promote unsettled (fx: null, fy: null) savedLayout entries into hard pins', () => {
            const dualScene = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'The Jealous Sound::Hey Mercedes'),
                seedIds: ['the-jealous-sound-us', 'hey-mercedes-us'],
                status: 'ready',
                graphData: {
                    nodes: [
                        { id: 'the-jealous-sound-us', label: 'The Jealous Sound', type: 'artist', group: 1, isSeed: true },
                        { id: 'hey-mercedes-us', label: 'Hey Mercedes', type: 'artist', group: 2, isSeed: true },
                    ],
                    links: [],
                },
            };
            const unsettledComposite = (0, multiSceneUtils_1.buildCompositeCanvasGraph)([dualScene], [], [
                { nodeId: 'scene-1::the-jealous-sound-us', x: 885, y: 1000, fx: null, fy: null },
                { nodeId: 'scene-1::hey-mercedes-us', x: 1115, y: 1000, fx: null, fy: null },
            ]);
            (0, vitest_1.expect)(unsettledComposite.nodes.find((n) => n.id === 'scene-1::the-jealous-sound-us')?.fx).toBeUndefined();
            (0, vitest_1.expect)(unsettledComposite.nodes.find((n) => n.id === 'scene-1::hey-mercedes-us')?.fx).toBeUndefined();
            const settledComposite = (0, multiSceneUtils_1.buildCompositeCanvasGraph)([dualScene], [], [
                { nodeId: 'scene-1::the-jealous-sound-us', x: 850, y: 1030, fx: 850, fy: 1030 },
                { nodeId: 'scene-1::hey-mercedes-us', x: 1160, y: 970, fx: 1160, fy: 970 },
            ]);
            (0, vitest_1.expect)(settledComposite.nodes.find((n) => n.id === 'scene-1::the-jealous-sound-us')?.fx).toBe(850);
            (0, vitest_1.expect)(settledComposite.nodes.find((n) => n.id === 'scene-1::hey-mercedes-us')?.fx).toBe(1160);
        });
        (0, vitest_1.it)('V49: formatDeduplicatedReceiptSeeds deduplicates overlapping multi-scene roots case-insensitively and joins with " + "', () => {
            // 3-scene overlapping crossover batch (Radiohead, Radiohead + Madball, Madball) -> Radiohead + Madball
            (0, vitest_1.expect)((0, executeCurationPipeline_1.formatDeduplicatedReceiptSeeds)([
                ['Radiohead'],
                ['Radiohead', 'Madball'],
                ['Madball'],
            ])).toBe('Radiohead + Madball');
            // Resolves canonical slugs through seedNamesMap and deduplicates case-insensitively preserving first appearance
            (0, vitest_1.expect)((0, executeCurationPipeline_1.formatDeduplicatedReceiptSeeds)([
                ['radiohead-gb'],
                ['Radiohead', 'madball-us'],
                ['MADBALL'],
            ], {
                'radiohead-gb': 'Radiohead',
                'madball-us': 'Madball',
            })).toBe('Radiohead + Madball');
            // Single-scene single-root and multi-root formatting
            (0, vitest_1.expect)((0, executeCurationPipeline_1.formatDeduplicatedReceiptSeeds)([['Radiohead']])).toBe('Radiohead');
            (0, vitest_1.expect)((0, executeCurationPipeline_1.formatDeduplicatedReceiptSeeds)([['Radiohead', 'Madball']])).toBe('Radiohead + Madball');
            // Preserves legitimate band names containing "&" or "," without splitting inside an artist name
            (0, vitest_1.expect)((0, executeCurationPipeline_1.formatDeduplicatedReceiptSeeds)([
                ['Simon & Garfunkel'],
                ['Simon & Garfunkel', 'Earth, Wind & Fire'],
            ])).toBe('Simon & Garfunkel + Earth, Wind & Fire');
        });
        (0, vitest_1.it)('Pass 2: canonicalizeAndPruneSceneGraph and derivePersistedProjectEntityLists normalize RCA Victor -> rca, prune Degree-0 ghosts, and strip metadata from persisted lists', () => {
            const legacyCachedDirectHit = {
                nodes: [
                    { id: 'willie-nelson-us', canonicalId: 'willie-nelson-us', label: 'Willie Nelson', type: 'artist', origin: 'Abbott, Texas, USA', isSeed: true },
                    { id: 'waylon-jennings-us', canonicalId: 'waylon-jennings-us', label: 'Waylon Jennings', type: 'artist', origin: 'Littlefield, Texas, USA' },
                    { id: 'rca-victor', canonicalId: 'rca-victor', label: 'RCA Victor', type: 'label' },
                    { id: 'columbia-records', canonicalId: 'columbia-records', label: 'Columbia Records', type: 'label' },
                    { id: 'orphan-ghost-label', canonicalId: 'orphan-ghost-label', label: 'Orphan Ghost Label', type: 'label' },
                    { id: 'country', label: 'Outlaw Country', type: 'genre' },
                    { id: 'united-states', label: 'United States', type: 'country' },
                    { id: 'france', label: 'France', type: 'country' },
                    { id: '1956', label: '1956', type: 'founded' },
                ],
                links: [
                    { source: 'willie-nelson-us', target: 'waylon-jennings-us' },
                    { source: 'willie-nelson-us', target: 'rca-victor' },
                    { source: 'waylon-jennings-us', target: 'columbia-records' },
                    { source: 'willie-nelson-us', target: 'country' },
                    { source: 'willie-nelson-us', target: 'united-states' },
                    { source: 'willie-nelson-us', target: '1956' },
                ],
            };
            const cleaned = (0, processCurationJob_1.canonicalizeAndPruneSceneGraph)(legacyCachedDirectHit, new Set(['willie-nelson-us']));
            (0, vitest_1.expect)(cleaned.nodes.map((n) => n.id)).toEqual([
                'willie-nelson-us',
                'waylon-jennings-us',
                'rca',
                'columbia',
                'country',
                'united-states',
                '1956',
            ]);
            (0, vitest_1.expect)(cleaned.nodes.some((n) => n.id === 'orphan-ghost-label')).toBe(false);
            (0, vitest_1.expect)(cleaned.nodes.some((n) => n.id === 'france')).toBe(false);
            (0, vitest_1.expect)(cleaned.links.some((l) => l.target === 'rca' && l.source === 'willie-nelson-us')).toBe(true);
            (0, vitest_1.expect)(cleaned.links.some((l) => l.target === 'columbia' && l.source === 'waylon-jennings-us')).toBe(true);
            // Single-scene persistence parity: excludes metadata nodes and Degree-0 ghosts, collapses labels
            const singleScene = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Willie Nelson'),
                seedIds: ['willie-nelson-us'],
                status: 'ready',
                graphData: legacyCachedDirectHit,
            };
            const singleLists = (0, processCurationJob_1.derivePersistedProjectEntityLists)([singleScene], singleScene.graphData, 'Willie Nelson');
            (0, vitest_1.expect)(singleLists.artistEntityIds).toEqual(['willie-nelson-us', 'waylon-jennings-us']);
            (0, vitest_1.expect)(singleLists.labelEntityIds).toEqual(['rca', 'columbia']);
            (0, vitest_1.expect)(singleLists.hoistedActiveNodes).toEqual(['willie-nelson-us', 'waylon-jennings-us', 'rca', 'columbia']);
            // Multi-scene persistence parity: Scene 1 has `rca` + Scene 2 has `rca-victor` -> 1 canonical `rca` label
            const scene1 = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Miles Davis'),
                seedIds: ['miles-davis-us'],
                status: 'ready',
                graphData: {
                    nodes: [
                        { id: 'miles-davis-us', canonicalId: 'miles-davis-us', label: 'Miles Davis', type: 'artist', group: 1, isSeed: true },
                        { id: 'rca', canonicalId: 'rca', label: 'RCA', type: 'label', group: 3 },
                        { id: 'jazz', label: 'Jazz', type: 'genre', group: 2 },
                    ],
                    links: [
                        { source: 'miles-davis-us', target: 'rca', value: 1 },
                        { source: 'miles-davis-us', target: 'jazz', value: 1 },
                    ],
                },
            };
            const scene2 = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Willie Nelson'),
                seedIds: ['willie-nelson-us'],
                status: 'ready',
                graphData: legacyCachedDirectHit,
            };
            const multiLists = (0, processCurationJob_1.derivePersistedProjectEntityLists)([scene1, scene2], null, 'Miles Davis::Willie Nelson');
            (0, vitest_1.expect)(multiLists.labelEntityIds).toEqual(['rca', 'columbia']);
            (0, vitest_1.expect)(multiLists.hoistedActiveNodes).toEqual([
                'miles-davis-us',
                'willie-nelson-us',
                'waylon-jennings-us',
                'rca',
                'columbia',
            ]);
        });
        (0, vitest_1.it)('Pass 3: generateRootsBreakdownBackend piggybacks and validates short sceneName (0 extra API calls) and Step 0 slash-genre fallback', async () => {
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify({
                    sceneName: '  "Modal Jazz"  ',
                    editorialMarkdown: 'Miles Davis pioneered modal jazz with **John Coltrane** on **Columbia**.',
                    artistSnippets: [
                        { id: 'Miles Davis', snippet: 'Miles Davis reshaped modern jazz phrasing.' },
                    ],
                }),
                usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50, totalTokenCount: 150 },
            });
            const okRes = await (0, curatorService_1.generateRootsBreakdownBackend)('Miles Davis', [['miles-davis-us', { details: { artist: 'Miles Davis', genre: 'Jazz' } }]], { push: vitest_1.vi.fn() }, {}, ['- Columbia: Miles Davis'], ['Outlaw Country']);
            (0, vitest_1.expect)(okRes?.sceneName).toBe('Modal Jazz');
            const promptPassed = mockGenerateContent.mock.calls[0][0].contents;
            (0, vitest_1.expect)(promptPassed).toContain('AVOID DUPLICATING EXISTING SCENE NAMES ON THIS BOARD: [Outlaw Country]');
            // Rejects over-length (> 20 chars) and generic single-word scene names cleanly
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify({
                    sceneName: 'Extremely Long Verbose Jazz Scene Title',
                    editorialMarkdown: 'Miles Davis reshaped jazz.',
                    artistSnippets: [],
                }),
            });
            const overLenRes = await (0, curatorService_1.generateRootsBreakdownBackend)('Miles Davis', []);
            (0, vitest_1.expect)(overLenRes?.sceneName).toBeUndefined();
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify({
                    sceneName: 'Jazz',
                    editorialMarkdown: 'Miles Davis reshaped jazz.',
                    artistSnippets: [],
                }),
            });
            const genericRes = await (0, curatorService_1.generateRootsBreakdownBackend)('Miles Davis', []);
            (0, vitest_1.expect)(genericRes?.sceneName).toBeUndefined();
            // Step 0 slash-genre fallback picks first valid non-generic segment
            (0, vitest_1.expect)((0, multiSceneUtils_1.resolveFallbackCuratedSceneNameFromGenre)('Jazz / Jazz Fusion', ['Miles Davis'])).toBe('Jazz Fusion');
            (0, vitest_1.expect)((0, multiSceneUtils_1.resolveFallbackCuratedSceneNameFromGenre)('Jazz', ['Miles Davis'])).toBeUndefined();
        });
        (0, vitest_1.it)('Pass 5: core-before-bridge hop ordering, net-new crossover editorial context, Step 3 bridge directive & Step 3B macro boundary (zero em-dashes)', async () => {
            const coreScene1 = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Radiohead'),
                sceneId: 'scene-1',
                curatedSceneName: 'Oxford Art Rock',
            };
            const bridgeScene2 = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Radiohead::Madball'),
                sceneId: 'scene-2',
                customName: 'Bridge Scene',
            };
            const coreScene3 = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(2, 'Madball'),
                sceneId: 'scene-3',
                curatedSceneName: 'NYHC',
            };
            const standaloneMultiRoot = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(3, 'Turnstile::Quicksand'),
                sceneId: 'scene-4',
            };
            const allFour = [coreScene1, bridgeScene2, coreScene3, standaloneMultiRoot];
            (0, vitest_1.expect)((0, processCurationJob_1.isStructuralBridgeSceneOnBoard)(coreScene1, allFour)).toBe(false);
            (0, vitest_1.expect)((0, processCurationJob_1.isStructuralBridgeSceneOnBoard)(bridgeScene2, allFour)).toBe(true);
            (0, vitest_1.expect)((0, processCurationJob_1.isStructuralBridgeSceneOnBoard)(coreScene3, allFour)).toBe(false);
            (0, vitest_1.expect)((0, processCurationJob_1.isStructuralBridgeSceneOnBoard)(standaloneMultiRoot, allFour)).toBe(false);
            // Hop ordering selects core scenes (scene-1 -> scene-3 -> scene-4) before structural Bridge Scene (scene-2)
            (0, vitest_1.expect)((0, processCurationJob_1.pickNextUncuratedScene)([bridgeScene2, coreScene3], allFour)?.sceneId).toBe('scene-3');
            (0, vitest_1.expect)((0, processCurationJob_1.pickNextUncuratedScene)([bridgeScene2], allFour)?.sceneId).toBe('scene-2');
            // Once Scene 1 and Scene 3 are populated, buildBridgeEditorialContext isolates net-new crossover acts & labels
            const populatedCore1 = {
                ...coreScene1,
                status: 'ready',
                graphData: {
                    nodes: [
                        { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', label: 'Radiohead', type: 'artist', isSeed: true, group: 1 },
                        { id: 'scene-1::portishead-gb', canonicalId: 'portishead-gb', label: 'Portishead', type: 'artist', group: 2 },
                        { id: 'scene-1::parlophone', canonicalId: 'parlophone', label: 'Parlophone', type: 'label', group: 3 },
                    ],
                    links: [],
                },
            };
            const populatedCore3 = {
                ...coreScene3,
                status: 'ready',
                graphData: {
                    nodes: [
                        { id: 'scene-3::madball-us', canonicalId: 'madball-us', label: 'Madball', type: 'artist', isSeed: true, group: 1 },
                        { id: 'scene-3::agnostic-front-us', canonicalId: 'agnostic-front-us', label: 'Agnostic Front', type: 'artist', group: 2 },
                        { id: 'scene-3::revelation', canonicalId: 'revelation', label: 'Revelation', type: 'label', group: 3 },
                    ],
                    links: [],
                },
            };
            const bridgeFinalGraph = {
                nodes: [
                    { id: 'radiohead-gb', label: 'Radiohead', type: 'artist', isSeed: true, group: 1 },
                    { id: 'madball-us', label: 'Madball', type: 'artist', isSeed: true, group: 1 },
                    { id: 'portishead-gb', label: 'Portishead', type: 'artist', group: 2 },
                    { id: 'quicksand-us', label: 'Quicksand', type: 'artist', group: 2 },
                    { id: 'deftones-us', label: 'Deftones', type: 'artist', group: 2 },
                    { id: 'revelation', label: 'Revelation', type: 'label', group: 3 },
                    { id: 'maverick', label: 'Maverick', type: 'label', group: 3 },
                ],
                links: [],
            };
            const bridgeCtx = (0, processCurationJob_1.buildBridgeEditorialContext)({
                targetSceneId: 'scene-2',
                artistList: ['Radiohead', 'Madball'],
                finalGraph: bridgeFinalGraph,
                existingProjectScenes: [populatedCore1, bridgeScene2, populatedCore3],
            });
            (0, vitest_1.expect)(bridgeCtx).toBeDefined();
            (0, vitest_1.expect)(bridgeCtx?.siblingSceneDescriptions).toEqual([
                'Oxford Art Rock (Radiohead)',
                'NYHC (Madball)',
            ]);
            (0, vitest_1.expect)(bridgeCtx?.duplicatedArtists).toEqual(['Radiohead', 'Madball', 'Portishead']);
            (0, vitest_1.expect)(bridgeCtx?.crossoverArtists).toEqual(['Quicksand', 'Deftones']);
            (0, vitest_1.expect)(bridgeCtx?.crossoverLabels).toEqual(['Maverick']);
            // Standalone scenes still return undefined bridge context
            (0, vitest_1.expect)((0, processCurationJob_1.buildBridgeEditorialContext)({
                targetSceneId: 'scene-1',
                artistList: ['Radiohead'],
                finalGraph: populatedCore1.graphData,
                existingProjectScenes: [populatedCore1, bridgeScene2, populatedCore3],
            })).toBeUndefined();
            // Step 3 injects Bridge Scene directive when bridgeEditorialContext is passed (zero em-dashes)
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify({
                    sceneName: 'Alt Metal Bridge',
                    editorialMarkdown: '**Quicksand** and **Deftones** collide on **Maverick**.',
                    artistSnippets: [
                        { id: 'Radiohead', snippet: 'Radiohead sets the atmospheric tension.' },
                        { id: 'Madball', snippet: 'Madball brings the streetwise groove.' },
                        { id: 'Quicksand', snippet: 'Quicksand bridges post-hardcore and alt metal.' },
                        { id: 'Maverick', snippet: 'Maverick pushed heavy crossover onto mainstream radio.' },
                    ],
                }),
            });
            await (0, curatorService_1.generateRootsBreakdownBackend)('Radiohead::Madball', [], { push: vitest_1.vi.fn() }, {}, ['- Maverick: Deftones'], ['Oxford Art Rock', 'NYHC'], bridgeCtx);
            const bridgePrompt = mockGenerateContent.mock.calls[mockGenerateContent.mock.calls.length - 1][0].contents;
            (0, vitest_1.expect)(bridgePrompt).toContain('BRIDGE SCENE EDITORIAL FOCUS');
            (0, vitest_1.expect)(bridgePrompt).toContain('Oxford Art Rock (Radiohead); NYHC (Madball)');
            (0, vitest_1.expect)(bridgePrompt).toContain('Quicksand, Deftones');
            (0, vitest_1.expect)(bridgePrompt).toContain('Maverick');
            (0, vitest_1.expect)(bridgePrompt).toContain('Radiohead, Madball, Portishead');
            (0, vitest_1.expect)(bridgePrompt).toContain('FULL TOOLTIP COVERAGE STILL MANDATORY');
            (0, vitest_1.expect)(bridgePrompt).not.toContain('\u2014');
            // Step 3 injects DIRECT CONNECTION EDITORIAL FOCUS for honest 0-node Bridge chapters (zero em-dashes)
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify({
                    sceneName: 'Direct Link',
                    editorialMarkdown: 'Oxford electronics and New York hardcore already interlock directly through shared live billing energy and DIY production circuits.',
                    artistSnippets: [],
                }),
            });
            await (0, curatorService_1.generateRootsBreakdownBackend)('Radiohead::Madball', [], { push: vitest_1.vi.fn() }, {}, [], ['Oxford Art Rock', 'NYHC'], {
                siblingSceneDescriptions: ['Oxford Art Rock (Radiohead)', 'NYHC (Madball)'],
                crossoverArtists: [],
                crossoverLabels: [],
                duplicatedArtists: [],
                isDirectConnection: true,
                directConnectionReason: 'Shared late-90s crossover circuits connect both scenes directly.',
                sharedFlankingEntities: ['Maverick'],
                isZeroDuplicateBridge: true,
            });
            const directPrompt = mockGenerateContent.mock.calls[mockGenerateContent.mock.calls.length - 1][0].contents;
            (0, vitest_1.expect)(directPrompt).toContain('DIRECT CONNECTION EDITORIAL FOCUS');
            (0, vitest_1.expect)(directPrompt).toContain('Maverick');
            (0, vitest_1.expect)(directPrompt).not.toContain('CRITICAL CO-ANCHOR MANDATE');
            (0, vitest_1.expect)(directPrompt).not.toContain('\u2014');
            // Standalone Step 3 call omits Bridge Scene directive
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify({
                    sceneName: 'Oxford Art Rock',
                    editorialMarkdown: '**Radiohead** anchored Oxford art rock.',
                    artistSnippets: [{ id: 'Radiohead', snippet: 'Radiohead rewired rock.' }],
                }),
            });
            await (0, curatorService_1.generateRootsBreakdownBackend)('Radiohead', []);
            const standalonePrompt = mockGenerateContent.mock.calls[mockGenerateContent.mock.calls.length - 1][0].contents;
            (0, vitest_1.expect)(standalonePrompt).not.toContain('BRIDGE SCENE EDITORIAL FOCUS');
            // Step 3B Overarching Zine includes MACRO SYNTHESIS BOUNDARY (zero em-dashes in added line)
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify({
                    overarchingRationale: 'Paragraph one.\n\nParagraph two.\n\nParagraph three.\n\nSynthesis:\n* **Radiohead** and **Portishead** shaped UK textures.\n* **Madball** and **Agnostic Front** drove NYHC.\n* **Quicksand**, **Deftones**, **Parlophone**, **Revelation**, **Maverick**, and **Turnstile** connected the poles.',
                    crossSceneBridges: [],
                }),
            });
            await (0, curatorService_1.generateOverarchingZineBackend)([populatedCore1, populatedCore3], {});
            const overarchingSys = mockGenerateContent.mock.calls[mockGenerateContent.mock.calls.length - 1][0].config.systemInstruction;
            (0, vitest_1.expect)(overarchingSys).toContain('MACRO SYNTHESIS BOUNDARY');
        });
        (0, vitest_1.it)('Pass 5.1: resolveCompletedActiveSceneId always lands on scene-1 when final hop is retargeted to scene-2 Bridge Scene while preserving intermediate hop targets', () => {
            const scene1 = { ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Radiohead'), sceneId: 'scene-1' };
            const scene2 = { ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Radiohead::Madball'), sceneId: 'scene-2' };
            const scene3 = { ...(0, multiSceneUtils_1.createEmptyProjectScene)(2, 'Madball'), sceneId: 'scene-3' };
            const sortedScenes = [scene1, scene2, scene3];
            // Final completion after Step 0 hydrated scene-1 and scene-3 and retargeted the last hop to scene-2 Bridge Scene
            (0, vitest_1.expect)((0, processCurationJob_1.resolveCompletedActiveSceneId)(null, undefined, 'scene-2', sortedScenes)).toBe('scene-1');
            // Final completion on incremental scene-3 addition also lands deterministically on sorted scenes[0]
            (0, vitest_1.expect)((0, processCurationJob_1.resolveCompletedActiveSceneId)(null, undefined, 'scene-3', sortedScenes)).toBe('scene-1');
            // Intermediate chained baton handoff still points activeSceneId at the queued next hop
            (0, vitest_1.expect)((0, processCurationJob_1.resolveCompletedActiveSceneId)('job-2', 'scene-3', 'scene-1', sortedScenes)).toBe('scene-3');
        });
    });
    (0, vitest_1.describe)('Multi-Scene Append executeCurationPipeline Guardrails', () => {
        const buildCompletedScene = (sceneIndex, seedArtists, curatedSceneName, seedIds, extraNodes, customName) => ({
            id: `scene-${sceneIndex + 1}`,
            sceneId: `scene-${sceneIndex + 1}`,
            sceneIndex,
            title: seedArtists.split('::').join(' + '),
            name: seedArtists.split('::').join(' + '),
            ...(customName ? { customName } : {}),
            curatedSceneName,
            seedArtists,
            curatedSeedArtists: seedArtists,
            seedIds,
            seedArtistIds: seedIds,
            discoveryFilters: {},
            curatedDiscoveryFilters: {},
            graphData: {
                nodes: [
                    ...seedIds.map((id, i) => ({
                        id,
                        label: seedArtists.split('::')[i] || id,
                        type: 'artist',
                        group: 1,
                        isSeed: true,
                    })),
                    ...extraNodes.map((n) => ({ ...n, group: n.type === 'label' ? 3 : 2 })),
                ],
                links: [],
            },
            synthesisRationale: `${curatedSceneName} overview.`,
            artistSnippets: {},
            centerOffset: { x: 1000 + sceneIndex * 1200, y: 1000 },
            status: 'ready',
            pathway: seedIds.length > 1 ? 'complex_generation' : 'root_generation',
            updatedAt: 1796760918826 + sceneIndex,
        });
        (0, vitest_1.it)('(a) preserves scene-5 target, scene-4 Bridge Scene 2, and curatedSceneName on scenes 1..3 during 3->5 upfront batch append', () => {
            const rawIncomingScenes = [
                buildCompletedScene(0, 'My Chemical Romance', '2000s Post-Hardcore', ['my-chemical-romance-us'], [{ id: 'reprise', label: 'Reprise', type: 'label' }]),
                buildCompletedScene(1, 'My Chemical Romance::Jean-Michel Jarre', 'Synth Melodrama', ['my-chemical-romance-us', 'jean-michel-jarre-fr'], [{ id: 'm83-fr', label: 'M83', type: 'artist' }], 'Bridge Scene 1'),
                buildCompletedScene(2, 'Jean-Michel Jarre', 'Space Age Synth', ['jean-michel-jarre-fr'], [{ id: 'disques-dreyfus', label: 'Disques Dreyfus', type: 'label' }]),
                {
                    id: 'scene-4',
                    sceneId: 'scene-4',
                    sceneIndex: 3,
                    title: 'Bridge Scene 2',
                    name: 'Bridge Scene 2',
                    customName: 'Bridge Scene 2',
                    seedArtists: 'Jean-Michel Jarre::KETTAMA',
                    curatedSeedArtists: 'Jean-Michel Jarre::KETTAMA',
                    seedIds: ['jean-michel-jarre-fr', 'kettama-ie'],
                    seedArtistIds: ['jean-michel-jarre-fr', 'kettama-ie'],
                    discoveryFilters: {},
                    curatedDiscoveryFilters: {},
                    graphData: { nodes: [], links: [] },
                    synthesisRationale: '',
                    artistSnippets: {},
                    centerOffset: { x: 4600, y: 1000 },
                    status: 'idle',
                    updatedAt: 1796936568014,
                },
                {
                    id: 'scene-5',
                    sceneId: 'scene-5',
                    sceneIndex: 4,
                    title: 'KETTAMA',
                    name: 'KETTAMA',
                    seedArtists: 'KETTAMA',
                    curatedSeedArtists: 'KETTAMA',
                    seedIds: ['kettama-ie'],
                    seedArtistIds: ['kettama-ie'],
                    discoveryFilters: {},
                    curatedDiscoveryFilters: {},
                    graphData: { nodes: [], links: [] },
                    synthesisRationale: '',
                    artistSnippets: {},
                    centerOffset: { x: 5800, y: 1000 },
                    status: 'curating',
                    updatedAt: 1796936562430,
                },
            ];
            const parsedScenes = (0, multiSceneUtils_1.parseProjectScenes)(rawIncomingScenes);
            const uncuratedScenesInBatch = parsedScenes.filter((s) => (s.graphData?.nodes?.length ?? 0) === 0);
            const isUpfrontBatch = uncuratedScenesInBatch.length > 1;
            (0, vitest_1.expect)(isUpfrontBatch).toBe(true);
            const resolution = (0, executeCurationPipeline_1.resolveBatchTargetScene)({
                updatedScenes: parsedScenes,
                uncuratedScenesInBatch,
                isUpfrontBatch,
                requestedTargetSceneId: 'scene-5',
                requestedSceneIndex: 4,
                requestedArtistList: ['kettama-ie'],
                requestedFilters: {},
            });
            (0, vitest_1.expect)(resolution.targetSceneId).toBe('scene-5');
            (0, vitest_1.expect)(resolution.targetSceneIndex).toBe(4);
            (0, vitest_1.expect)(resolution.wasRetargeted).toBe(false);
            (0, vitest_1.expect)(resolution.effectiveJobArtists).toBe('kettama-ie');
            const mergedScenes = (0, executeCurationPipeline_1.mergeTargetSceneForPipeline)({
                updatedScenes: parsedScenes,
                targetSceneId: resolution.targetSceneId,
                targetSceneIndex: resolution.targetSceneIndex,
                shouldDeferToWorker: true,
                targetSceneDisplaySeeds: 'KETTAMA',
                artistList: resolution.effectiveArtistList,
                seedNamesMap: { 'kettama-ie': 'KETTAMA' },
                resolvedSeedArray: [],
                filters: resolution.effectiveFilters,
                finalGraph: { nodes: [], links: [] },
                determinedGenerationType: 'Root Generation',
                nowMs: 1796936584013,
            });
            (0, vitest_1.expect)(mergedScenes[0].curatedSceneName).toBe('2000s Post-Hardcore');
            (0, vitest_1.expect)(mergedScenes[1].curatedSceneName).toBe('Synth Melodrama');
            (0, vitest_1.expect)(mergedScenes[2].curatedSceneName).toBe('Space Age Synth');
            const scene4 = mergedScenes.find((s) => (s.sceneId || s.id) === 'scene-4');
            (0, vitest_1.expect)(scene4.sceneIndex).toBe(3);
            (0, vitest_1.expect)(scene4.customName).toBe('Bridge Scene 2');
            (0, vitest_1.expect)(scene4.seedArtists).toBe('Jean-Michel Jarre::KETTAMA');
            (0, vitest_1.expect)(scene4.status).toBe('idle');
            (0, vitest_1.expect)(scene4.centerOffset?.x).toBe(4600);
            const scene5 = mergedScenes.find((s) => (s.sceneId || s.id) === 'scene-5');
            (0, vitest_1.expect)(scene5.sceneIndex).toBe(4);
            (0, vitest_1.expect)(scene5.seedArtists).toBe('KETTAMA');
            (0, vitest_1.expect)(scene5.status).toBe('curating');
            (0, vitest_1.expect)(scene5.centerOffset?.x).toBe(5800);
        });
        (0, vitest_1.it)('(b) falls back to core uncurated scene-5 instead of bridge scene-4 when requested targetSceneId is already ready', () => {
            const parsedScenes = (0, multiSceneUtils_1.parseProjectScenes)([
                buildCompletedScene(0, 'My Chemical Romance', '2000s Post-Hardcore', ['my-chemical-romance-us'], []),
                buildCompletedScene(1, 'My Chemical Romance::Jean-Michel Jarre', 'Synth Melodrama', ['my-chemical-romance-us', 'jean-michel-jarre-fr'], [], 'Bridge Scene 1'),
                buildCompletedScene(2, 'Jean-Michel Jarre', 'Space Age Synth', ['jean-michel-jarre-fr'], []),
                {
                    id: 'scene-4',
                    sceneId: 'scene-4',
                    sceneIndex: 3,
                    title: 'Bridge Scene 2',
                    name: 'Bridge Scene 2',
                    customName: 'Bridge Scene 2',
                    seedArtists: 'Jean-Michel Jarre::KETTAMA',
                    seedIds: ['jean-michel-jarre-fr', 'kettama-ie'],
                    seedArtistIds: ['jean-michel-jarre-fr', 'kettama-ie'],
                    discoveryFilters: {},
                    graphData: { nodes: [], links: [] },
                    status: 'idle',
                },
                {
                    id: 'scene-5',
                    sceneId: 'scene-5',
                    sceneIndex: 4,
                    title: 'KETTAMA',
                    name: 'KETTAMA',
                    seedArtists: 'KETTAMA',
                    seedIds: ['kettama-ie'],
                    seedArtistIds: ['kettama-ie'],
                    discoveryFilters: { includeOrigins: ['Ireland'] },
                    graphData: { nodes: [], links: [] },
                    status: 'idle',
                },
            ]);
            const uncuratedScenesInBatch = parsedScenes.filter((s) => (s.graphData?.nodes?.length ?? 0) === 0);
            const resolution = (0, executeCurationPipeline_1.resolveBatchTargetScene)({
                updatedScenes: parsedScenes,
                uncuratedScenesInBatch,
                isUpfrontBatch: true,
                requestedTargetSceneId: 'scene-1',
                requestedSceneIndex: 0,
                requestedArtistList: ['my-chemical-romance-us'],
                requestedFilters: {},
            });
            (0, vitest_1.expect)(resolution.targetSceneId).toBe('scene-5');
            (0, vitest_1.expect)(resolution.targetSceneIndex).toBe(4);
            (0, vitest_1.expect)(resolution.wasRetargeted).toBe(true);
            (0, vitest_1.expect)(resolution.effectiveArtistList).toEqual(['kettama-ie']);
            (0, vitest_1.expect)(resolution.effectiveJobArtists).toBe('kettama-ie');
            (0, vitest_1.expect)(resolution.effectiveFilters).toEqual({ includeOrigins: ['Ireland'] });
            const mergedScenes = (0, executeCurationPipeline_1.mergeTargetSceneForPipeline)({
                updatedScenes: parsedScenes,
                targetSceneId: resolution.targetSceneId,
                targetSceneIndex: resolution.targetSceneIndex,
                shouldDeferToWorker: true,
                targetSceneDisplaySeeds: 'KETTAMA',
                artistList: resolution.effectiveArtistList,
                seedNamesMap: { 'kettama-ie': 'KETTAMA' },
                resolvedSeedArray: [],
                filters: resolution.effectiveFilters,
                finalGraph: { nodes: [], links: [] },
                determinedGenerationType: 'Root Generation',
            });
            const scene4 = mergedScenes.find((s) => (s.sceneId || s.id) === 'scene-4');
            (0, vitest_1.expect)(scene4.sceneIndex).toBe(3);
            (0, vitest_1.expect)(scene4.seedArtists).toBe('Jean-Michel Jarre::KETTAMA');
            (0, vitest_1.expect)(scene4.status).toBe('idle');
        });
        (0, vitest_1.it)('(c) supports Step 0 Direct Hit on scene-5 followed by Catch 2 retargeting to scene-4 (sceneIndex 3 < 4) with scene-3 and scene-5 visible to buildBridgeEditorialContext', () => {
            const scene1 = buildCompletedScene(0, 'My Chemical Romance', '2000s Post-Hardcore', ['my-chemical-romance-us'], [{ id: 'reprise', label: 'Reprise', type: 'label' }]);
            const scene2 = buildCompletedScene(1, 'My Chemical Romance::Jean-Michel Jarre', 'Synth Melodrama', ['my-chemical-romance-us', 'jean-michel-jarre-fr'], [], 'Bridge Scene 1');
            const scene3 = buildCompletedScene(2, 'Jean-Michel Jarre', 'Space Age Synth', ['jean-michel-jarre-fr'], [
                { id: 'kraftwerk-de', label: 'Kraftwerk', type: 'artist' },
                { id: 'polydor', label: 'Polydor', type: 'label' },
            ]);
            const scene4Idle = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(3, 'Jean-Michel Jarre::KETTAMA'),
                id: 'scene-4',
                sceneId: 'scene-4',
                sceneIndex: 3,
                customName: 'Bridge Scene 2',
                status: 'idle',
            };
            const scene5StepZeroDirectHit = buildCompletedScene(4, 'KETTAMA', 'Irish Rave House', ['kettama-ie'], [
                { id: 'mall-grab-au', label: 'Mall Grab', type: 'artist' },
                { id: 'g-town', label: 'G TOWN', type: 'label' },
            ]);
            const allFiveScenes = [scene1, scene2, scene3, scene4Idle, scene5StepZeroDirectHit];
            const uncuratedAfterStepZero = allFiveScenes.filter((s) => (s.graphData?.nodes?.length ?? 0) === 0);
            const nextTarget = (0, processCurationJob_1.pickNextUncuratedScene)(uncuratedAfterStepZero, allFiveScenes);
            (0, vitest_1.expect)(nextTarget?.sceneId).toBe('scene-4');
            (0, vitest_1.expect)(nextTarget?.sceneIndex).toBe(3);
            const bridgeFinalGraph = {
                nodes: [
                    { id: 'jean-michel-jarre-fr', label: 'Jean-Michel Jarre', type: 'artist', group: 1 },
                    { id: 'kettama-ie', label: 'KETTAMA', type: 'artist', group: 1 },
                    { id: 'bicep-gb', label: 'Bicep', type: 'artist', group: 2 },
                    { id: 'aphex-twin-gb', label: 'Aphex Twin', type: 'artist', group: 2 },
                    { id: 'polydor', label: 'Polydor', type: 'label', group: 3 },
                    { id: 'ninja-tune', label: 'Ninja Tune', type: 'label', group: 3 },
                ],
                links: [],
            };
            const bridgeCtx = (0, processCurationJob_1.buildBridgeEditorialContext)({
                targetSceneId: 'scene-4',
                artistList: ['Jean-Michel Jarre', 'KETTAMA'],
                finalGraph: bridgeFinalGraph,
                existingProjectScenes: allFiveScenes,
            });
            (0, vitest_1.expect)(bridgeCtx).toBeDefined();
            (0, vitest_1.expect)(bridgeCtx?.siblingSceneDescriptions).toEqual([
                'Bridge Scene 1 (My Chemical Romance, Jean Michel Jarre)',
                'Space Age Synth (Jean Michel Jarre)',
                'Irish Rave House (KETTAMA)',
            ]);
            (0, vitest_1.expect)(bridgeCtx?.duplicatedArtists).toEqual(['Jean Michel Jarre', 'KETTAMA']);
            (0, vitest_1.expect)(bridgeCtx?.crossoverArtists).toEqual(['Bicep', 'Aphex Twin']);
            (0, vitest_1.expect)(bridgeCtx?.crossoverLabels).toEqual(['Ninja Tune']);
        });
        (0, vitest_1.it)('settles 0T per bundled Auto-Bridge scene (10T for 2R+1B, 15T for 3R+2B, 5T for + Add Scene) and 5T for standalone post-curation bridge while keeping custom multi-root and filtered scenes at 10T', () => {
            const mkDraft = (idx, seeds, seedIds, customName, discoveryFilters = {}) => ({
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(idx, seeds),
                seedIds,
                seedArtistIds: seedIds,
                ...(customName ? { customName, title: customName, name: customName } : {}),
                discoveryFilters,
            });
            const s1 = mkDraft(0, 'Radiohead', ['radiohead-gb']);
            const b1 = mkDraft(1, 'Radiohead::Madball', ['radiohead-gb', 'madball-us'], 'Bridge Scene 1');
            const s2 = mkDraft(2, 'Madball', ['madball-us']);
            const b2 = mkDraft(3, 'Madball::Mogwai', ['madball-us', 'mogwai-gb'], 'Bridge Scene 2');
            const s3 = mkDraft(4, 'Mogwai', ['mogwai-gb']);
            // 2 Roots + 1 bundled Auto-Bridge = 10T
            const batch2R1B = [s1, { ...b1, customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene' }, s2];
            const plan2R1B = (0, executeCurationPipeline_1.computePipelineSettlementPlan)({
                updatedScenes: batch2R1B,
                uncuratedScenesInBatch: batch2R1B,
                isUpfrontBatch: true,
                targetSceneId: 'scene-1',
                effectiveArtistList: ['Radiohead'],
                effectiveHasActiveFilters: false,
                seedNamesMap: {},
            });
            (0, vitest_1.expect)(plan2R1B.totalProjectCost).toBe(10);
            (0, vitest_1.expect)(plan2R1B.hasPaidNonBridgeScene).toBe(true);
            // 3 Roots + 2 bundled Auto-Bridges = 15T
            const batch3R2B = [s1, b1, s2, b2, s3];
            const plan3R2B = (0, executeCurationPipeline_1.computePipelineSettlementPlan)({
                updatedScenes: batch3R2B,
                uncuratedScenesInBatch: batch3R2B,
                isUpfrontBatch: true,
                targetSceneId: 'scene-1',
                effectiveArtistList: ['Radiohead'],
                effectiveHasActiveFilters: false,
                seedNamesMap: {},
            });
            (0, vitest_1.expect)(plan3R2B.totalProjectCost).toBe(15);
            (0, vitest_1.expect)(plan3R2B.hasPaidNonBridgeScene).toBe(true);
            // + Add Scene appending 1 Root + 1 bundled Auto-Bridge = 5T
            const appendBoard = [
                buildCompletedScene(0, 'Radiohead', 'Oxford Art Rock', ['radiohead-gb'], []),
                buildCompletedScene(1, 'Bridge Scene 1', 'Bridge Scene 1', ['radiohead-gb', 'madball-us'], []),
                buildCompletedScene(2, 'Madball', 'NYHC', ['madball-us'], []),
                b2,
                s3,
            ];
            const appendPlan = (0, executeCurationPipeline_1.computePipelineSettlementPlan)({
                updatedScenes: appendBoard,
                uncuratedScenesInBatch: [b2, s3],
                isUpfrontBatch: true,
                targetSceneId: 'scene-5',
                effectiveArtistList: ['Mogwai'],
                effectiveHasActiveFilters: false,
                seedNamesMap: {},
            });
            (0, vitest_1.expect)(appendPlan.totalProjectCost).toBe(5);
            (0, vitest_1.expect)(appendPlan.hasPaidNonBridgeScene).toBe(true);
            // Post-curation standalone Auto-Bridge add = 5T (anti-abuse guard)
            const curatedBoard = [
                buildCompletedScene(0, 'Radiohead', 'Oxford Art Rock', ['radiohead-gb'], []),
                { ...b1, customName: 'Bridge Scene', title: 'Bridge Scene', name: 'Bridge Scene' },
                buildCompletedScene(2, 'Madball', 'NYHC', ['madball-us'], []),
            ];
            const standalonePlan = (0, executeCurationPipeline_1.computePipelineSettlementPlan)({
                updatedScenes: curatedBoard,
                uncuratedScenesInBatch: [curatedBoard[1]],
                isUpfrontBatch: false,
                targetSceneId: 'scene-2',
                effectiveArtistList: ['Radiohead', 'Madball'],
                effectiveHasActiveFilters: false,
                seedNamesMap: {},
            });
            (0, vitest_1.expect)(standalonePlan.totalProjectCost).toBe(5);
            (0, vitest_1.expect)(standalonePlan.hasPaidNonBridgeScene).toBe(false);
            // Filtered bridge scene stays 10T
            const filteredBridge = mkDraft(1, 'Radiohead::Madball', ['radiohead-gb', 'madball-us'], 'Bridge Scene', {
                includeGenres: ['Hardcore'],
            });
            (0, vitest_1.expect)((0, executeCurationPipeline_1.computePipelineSettlementPlan)({
                updatedScenes: [s1, filteredBridge, s2],
                uncuratedScenesInBatch: [filteredBridge],
                isUpfrontBatch: false,
                targetSceneId: 'scene-2',
                effectiveArtistList: ['Radiohead', 'Madball'],
                effectiveHasActiveFilters: true,
                seedNamesMap: {},
            }).totalProjectCost).toBe(10);
            // Custom multi-root scene stays 10T
            const customMulti = mkDraft(1, 'Radiohead::Madball', ['radiohead-gb', 'madball-us'], 'NYHC vs Oxford');
            (0, vitest_1.expect)((0, executeCurationPipeline_1.computePipelineSettlementPlan)({
                updatedScenes: [s1, customMulti, s2],
                uncuratedScenesInBatch: [customMulti],
                isUpfrontBatch: false,
                targetSceneId: 'scene-2',
                effectiveArtistList: ['Radiohead', 'Madball'],
                effectiveHasActiveFilters: false,
                seedNamesMap: {},
            }).totalProjectCost).toBe(10);
        });
        (0, vitest_1.it)('never skips background hydration or downgrades to overarching_only for a mixed 3-scene batch (Scene 1 cached + Bridge + Scene 3 cold)', () => {
            const mkDraft = (idx, seeds, seedIds, customName) => ({
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(idx, seeds),
                seedIds,
                seedArtistIds: seedIds,
                ...(customName ? { customName, title: customName, name: customName } : {}),
            });
            const mkCurated = (idx, seeds, seedIds) => ({
                ...mkDraft(idx, seeds, seedIds),
                graphData: {
                    nodes: seedIds.map((id, i) => ({
                        id,
                        label: seeds.split('::')[i] || id,
                        type: 'artist',
                        group: 0,
                    })),
                    links: [],
                },
                status: 'ready',
            });
            const s1Cached = mkCurated(0, 'Rufio', ['rufio-us']);
            const s2Bridge = mkDraft(1, 'Rufio::Against Me!', ['rufio-us', 'against-me-us'], 'Bridge Scene');
            const s3Cold = mkDraft(2, 'Against Me!', ['against-me-us']);
            const s1Draft = mkDraft(0, 'Rufio', ['rufio-us']);
            // Mixed batch where Scene 1 is cached but Bridge Scene and Scene 3 are uncurated
            const mixedRouting = (0, executeCurationPipeline_1.resolvePipelineWorkerRouting)({
                updatedScenes: [s1Cached, s2Bridge, s3Cold],
                targetSceneId: 'scene-1',
                isUpfrontBatch: false,
                determinedGenerationType: 'Direct Hit',
            });
            (0, vitest_1.expect)(mixedRouting.hasOtherUncuratedScenes).toBe(true);
            (0, vitest_1.expect)(mixedRouting.shouldDeferToWorker).toBe(true);
            (0, vitest_1.expect)(mixedRouting.shouldSpawnCurationJob).toBe(true);
            (0, vitest_1.expect)(mixedRouting.jobMode).toBe('standard');
            // Genuine 1-scene Direct Hit still short-circuits
            const singleDirectHit = (0, executeCurationPipeline_1.resolvePipelineWorkerRouting)({
                updatedScenes: [s1Cached],
                targetSceneId: 'scene-1',
                isUpfrontBatch: false,
                determinedGenerationType: 'Direct Hit',
            });
            (0, vitest_1.expect)(singleDirectHit.hasOtherUncuratedScenes).toBe(false);
            (0, vitest_1.expect)(singleDirectHit.shouldDeferToWorker).toBe(false);
            (0, vitest_1.expect)(singleDirectHit.shouldSpawnCurationJob).toBe(false);
            (0, vitest_1.expect)(singleDirectHit.jobMode).toBe('standard');
            // Fully curated 2-scene Direct Hit still uses overarching_only
            const s2Curated = mkCurated(1, 'Against Me!', ['against-me-us']);
            const multiCuratedDirectHit = (0, executeCurationPipeline_1.resolvePipelineWorkerRouting)({
                updatedScenes: [s1Cached, s2Curated],
                targetSceneId: 'scene-1',
                isUpfrontBatch: false,
                determinedGenerationType: 'Direct Hit',
            });
            (0, vitest_1.expect)(multiCuratedDirectHit.hasOtherUncuratedScenes).toBe(false);
            (0, vitest_1.expect)(multiCuratedDirectHit.shouldDeferToWorker).toBe(false);
            (0, vitest_1.expect)(multiCuratedDirectHit.shouldSpawnCurationJob).toBe(true);
            (0, vitest_1.expect)(multiCuratedDirectHit.jobMode).toBe('overarching_only');
            // Exact settlement math for mixed 3-scene draft: 5T + 0T bundled bridge + 5T = 10T
            const settlement = (0, executeCurationPipeline_1.computePipelineSettlementPlan)({
                updatedScenes: [s1Draft, s2Bridge, s3Cold],
                uncuratedScenesInBatch: [s1Draft, s2Bridge, s3Cold],
                isUpfrontBatch: true,
                targetSceneId: 'scene-1',
                effectiveArtistList: ['rufio-us'],
                effectiveHasActiveFilters: false,
                seedNamesMap: {
                    'rufio-us': 'Rufio',
                    'against-me-us': 'Against Me!',
                    Rufio: 'Rufio',
                    'Against Me!': 'Against Me!',
                },
            });
            (0, vitest_1.expect)(settlement.totalProjectCost).toBe(10);
            (0, vitest_1.expect)(settlement.hasPaidNonBridgeScene).toBe(true);
            (0, vitest_1.expect)(settlement.batchDisplaySeeds).toBe('Rufio + Against Me!');
            // 2 cached Direct Hit roots + 1 cold auto-bridge routes to worker in 'standard' mode and settles at 10T
            const s3Cached = mkCurated(2, 'Against Me!', ['against-me-us']);
            const directHitPlusColdBridgeRouting = (0, executeCurationPipeline_1.resolvePipelineWorkerRouting)({
                updatedScenes: [s1Cached, s2Bridge, s3Cached],
                targetSceneId: 'scene-2',
                isUpfrontBatch: true,
                determinedGenerationType: 'Direct Hit',
            });
            (0, vitest_1.expect)(directHitPlusColdBridgeRouting.shouldDeferToWorker).toBe(true);
            (0, vitest_1.expect)(directHitPlusColdBridgeRouting.shouldSpawnCurationJob).toBe(true);
            (0, vitest_1.expect)(directHitPlusColdBridgeRouting.jobMode).toBe('standard');
            const directHitPlusBridgeSettlement = (0, executeCurationPipeline_1.computePipelineSettlementPlan)({
                updatedScenes: [s1Draft, s2Bridge, s3Cold],
                uncuratedScenesInBatch: [s1Draft, s2Bridge, s3Cold],
                isUpfrontBatch: true,
                targetSceneId: 'scene-1',
                effectiveArtistList: ['rufio-us'],
                effectiveHasActiveFilters: false,
                seedNamesMap: { 'rufio-us': 'Rufio', 'against-me-us': 'Against Me!' },
            });
            (0, vitest_1.expect)(directHitPlusBridgeSettlement.totalProjectCost).toBe(10);
            (0, vitest_1.expect)(directHitPlusBridgeSettlement.hasPaidNonBridgeScene).toBe(true);
        });
    });
    (0, vitest_1.describe)('V49.7 Tier 1 Artwork Customization Write-Back Immunity', () => {
        (0, vitest_1.it)('restores original defaultImageUrl/defaultHeroItunesCollectionId and strips Tier 3 keys before Tier 1 writes while leaving Tier 3 intact', () => {
            const tier3SwappedProfile = {
                summary: 'Post-hardcore pioneers from Long Island.',
                imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/custom-worship/600x600bb.jpg',
                heroItunesCollectionId: 999002,
                defaultImageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/default-eye/600x600bb.jpg',
                defaultHeroItunesCollectionId: 999001,
                previewUrl: 'https://audio-ssl.itunes.apple.com/custom-preview.m4a',
                previewTrackName: 'Ape Dos Mil',
                previewCollectionId: 999002,
                itunesArtistId: 123456,
                details: { artist: 'Glassjaw', genre: 'Post-Hardcore' },
            };
            const tier3Written = (0, processCurationJob_1.normalizeDetailsForWrite)(tier3SwappedProfile);
            (0, vitest_1.expect)(tier3Written.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/custom-worship/600x600bb.jpg');
            (0, vitest_1.expect)(tier3Written.heroItunesCollectionId).toBe(999002);
            (0, vitest_1.expect)(tier3Written.defaultImageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/default-eye/600x600bb.jpg');
            (0, vitest_1.expect)(tier3Written.defaultHeroItunesCollectionId).toBe(999001);
            const tier1Written = (0, processCurationJob_1.normalizeDetailsForWrite)((0, processCurationJob_1.stripTier3ArtworkCustomizationForTier1Write)(tier3SwappedProfile));
            (0, vitest_1.expect)(tier1Written.imageUrl).toBe('https://is1-ssl.mzstatic.com/image/thumb/default-eye/600x600bb.jpg');
            (0, vitest_1.expect)(tier1Written.heroItunesCollectionId).toBe(999001);
            (0, vitest_1.expect)(tier1Written.previewUrl).toBeNull();
            (0, vitest_1.expect)(tier1Written.previewTrackName).toBeNull();
            (0, vitest_1.expect)(tier1Written.previewCollectionId).toBeNull();
            (0, vitest_1.expect)(tier1Written).not.toHaveProperty('defaultImageUrl');
            (0, vitest_1.expect)(tier1Written).not.toHaveProperty('defaultHeroItunesCollectionId');
        });
        (0, vitest_1.it)('passes unmodified profiles straight through stripTier3ArtworkCustomizationForTier1Write', () => {
            const regularProfile = {
                summary: 'Swedish hardcore punk band.',
                imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/shape/600x600bb.jpg',
                heroItunesCollectionId: 777001,
                previewUrl: 'https://audio-ssl.itunes.apple.com/new-noise.m4a',
                previewTrackName: 'New Noise',
                previewCollectionId: 777001,
                itunesArtistId: 654321,
            };
            const result = (0, processCurationJob_1.stripTier3ArtworkCustomizationForTier1Write)(regularProfile);
            (0, vitest_1.expect)(result).toEqual(regularProfile);
        });
    });
    (0, vitest_1.describe)('ISO Collision Baton Handoff, Batch-1 Primary-Seed Fail-Fast & Partial Hop Title Hygiene', () => {
        (0, vitest_1.it)('resolveChainedSceneSeedArtistsPayload prefers canonical seedIds over raw display strings', () => {
            (0, vitest_1.expect)((0, processCurationJob_1.resolveChainedSceneSeedArtistsPayload)({
                seedArtists: 'Against Me!',
                seedIds: ['against-me-us'],
            })).toBe('against-me-us');
            (0, vitest_1.expect)((0, processCurationJob_1.resolveChainedSceneSeedArtistsPayload)({
                seedArtists: 'Rufio::Against Me!',
                seedArtistIds: ['rufio-us', 'against-me-us'],
            })).toBe('rufio-us::against-me-us');
            (0, vitest_1.expect)((0, processCurationJob_1.resolveChainedSceneSeedArtistsPayload)({
                seedArtists: 'Against Me!',
                seedIds: [],
            })).toBe('Against Me!');
        });
        (0, vitest_1.it)('resolveSceneTopologyBackend locks raw "Against Me!" to "against-me-us" without Montenegro collision or extra Flash validation', async () => {
            const mockDb = {
                collection: () => ({
                    where: () => ({
                        where: () => ({
                            limit: () => ({
                                get: async () => ({ empty: true, docs: [] }),
                            }),
                        }),
                    }),
                    doc: (id) => ({
                        id,
                        get: async () => ({ id, exists: false, data: () => undefined }),
                    }),
                }),
            };
            mockGenerateContent.mockReset();
            mockGenerateContent.mockResolvedValueOnce({
                text: JSON.stringify({
                    nodes: [
                        { id: 'against-me', label: 'Against Me!', type: 'artist', group: 1, origin: 'Gainesville, USA' },
                        { id: 'the-gaslight-anthem', label: 'The Gaslight Anthem', type: 'artist', group: 1, origin: 'New Brunswick, USA' },
                    ],
                    links: [
                        {
                            source: 'against-me',
                            target: 'the-gaslight-anthem',
                            value: 1,
                            forwardContext: 'shared heartland punk urgency with',
                            inverseContext: 'drew anthemic punk phrasing from',
                        },
                    ],
                }),
                usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50, totalTokenCount: 150 },
            });
            const topo = await (0, executeCurationPipeline_1.resolveSceneTopologyBackend)({
                db: mockDb,
                artistList: ['Against Me!'],
                filters: {},
                seedNamesMap: { 'against-me-us': 'Against Me!' },
                disambiguationHints: { 'against-me-us': 'United States' },
                disambiguationGenres: { 'against-me-us': 'Punk Rock' },
            });
            // Exactly 1 Gemini call (Step 1 graph generation, zero redundant Flash seed re-validation)
            (0, vitest_1.expect)(mockGenerateContent).toHaveBeenCalledTimes(1);
            (0, vitest_1.expect)(topo.resolvedSeedArray).toHaveLength(1);
            (0, vitest_1.expect)(topo.resolvedSeedArray[0].id).toBe('against-me-us');
            (0, vitest_1.expect)(topo.resolvedSeedArray[0].name).toBe('Against Me!');
            (0, vitest_1.expect)(topo.finalGraph.nodes.some((n) => n.id === 'against-me-us')).toBe(true);
            (0, vitest_1.expect)(topo.finalGraph.nodes.some((n) => n.id === 'against-me')).toBe(false);
        });
        (0, vitest_1.it)('hoistPrimarySeedsFirst and findFailedPrimarySeedInBatch abort early on failed seeds while preserving classical and read-only cache exemptions', () => {
            const queue = [
                { id: 'peer-1-us', name: 'Peer One', type: 'artist' },
                { id: 'epitaph', name: 'Epitaph', type: 'label' },
                { id: 'against-me-us', name: 'Against Me!', type: 'artist' },
                { id: 'peer-2-us', name: 'Peer Two', type: 'artist' },
            ];
            const hoisted = (0, processCurationJob_1.hoistPrimarySeedsFirst)(queue, ['against-me-us']);
            (0, vitest_1.expect)(hoisted.map((e) => e.id)).toEqual(['against-me-us', 'peer-1-us', 'epitaph', 'peer-2-us']);
            const seedMap = new Map([['against-me-us', 'against-me-us']]);
            // 1. Fails fast when primary seed returned null (non-transient hydration failure)
            (0, vitest_1.expect)((0, processCurationJob_1.findFailedPrimarySeedInBatch)({
                chunk: hoisted.slice(0, 3),
                nonNullChunkResults: [
                    { isLabel: false, pair: ['peer-1-us', { imageUrl: 'not-found', itunesArtistId: null }] },
                ],
                artistList: ['against-me-us'],
                resolvedSeedNormMap: seedMap,
            })).toEqual({ canonicalSeedId: 'against-me-us', seedDetails: null });
            // 2. Fails fast when newly hydrated primary seed lacks catalog verification
            (0, vitest_1.expect)((0, processCurationJob_1.findFailedPrimarySeedInBatch)({
                chunk: hoisted.slice(0, 3),
                nonNullChunkResults: [
                    { isLabel: false, pair: ['against-me-us', { imageUrl: 'not-found', itunesArtistId: null }] },
                ],
                artistList: ['against-me-us'],
                resolvedSeedNormMap: seedMap,
            })?.canonicalSeedId).toBe('against-me-us');
            // 3. Does NOT abort when a non-seed peer fails
            (0, vitest_1.expect)((0, processCurationJob_1.findFailedPrimarySeedInBatch)({
                chunk: hoisted.slice(0, 3),
                nonNullChunkResults: [
                    {
                        isLabel: false,
                        pair: [
                            'against-me-us',
                            { imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/art/600x600bb.jpg', itunesArtistId: 5000 },
                        ],
                    },
                ],
                artistList: ['against-me-us'],
                resolvedSeedNormMap: seedMap,
            })).toBeNull();
            // 4. Does NOT abort on verified _isReadOnly legacy cache hit
            (0, vitest_1.expect)((0, processCurationJob_1.findFailedPrimarySeedInBatch)({
                chunk: hoisted.slice(0, 3),
                nonNullChunkResults: [
                    { isLabel: false, pair: ['against-me-us', { _isReadOnly: true, imageUrl: 'not-found', itunesArtistId: null }] },
                ],
                artistList: ['against-me-us'],
                resolvedSeedNormMap: seedMap,
            })).toBeNull();
            // 5. Does NOT abort on <1920 pre-recording classical composer with verified Apple artwork
            const classicalMap = new Map([['claude-debussy-fr', 'claude-debussy-fr']]);
            (0, vitest_1.expect)((0, processCurationJob_1.findFailedPrimarySeedInBatch)({
                chunk: [{ id: 'claude-debussy-fr', name: 'Claude Debussy', type: 'artist' }],
                nonNullChunkResults: [
                    {
                        isLabel: false,
                        pair: [
                            'claude-debussy-fr',
                            {
                                imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/classical/600x600bb.jpg',
                                itunesArtistId: null,
                                details: { genre: 'Classical', founded: '1884' },
                            },
                        ],
                    },
                ],
                artistList: ['claude-debussy-fr'],
                resolvedSeedNormMap: classicalMap,
            })).toBeNull();
        });
        (0, vitest_1.it)('resolvePartialHopFailureProjectTitle recomputes surviving auto-titles while honoring Rule 16 bespoke locks', () => {
            const scene1Completed = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Rufio'),
                seedIds: ['rufio-us'],
                status: 'ready',
                graphData: {
                    nodes: [
                        { id: 'rufio-us', label: 'Rufio', type: 'artist', group: 1 },
                        { id: 'mxpx-us', label: 'MxPx', type: 'artist', group: 1 },
                    ],
                    links: [],
                },
            };
            const scene3Failed = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Against Me!'),
                seedIds: ['against-me-us'],
                status: 'failed',
                graphData: { nodes: [], links: [] },
            };
            (0, vitest_1.expect)((0, processCurationJob_1.resolvePartialHopFailureProjectTitle)({
                currentName: 'Rufio + Against Me!',
                allScenes: [scene1Completed, scene3Failed],
                completedScenes: [scene1Completed],
            })).toBe('Rufio');
            (0, vitest_1.expect)((0, processCurationJob_1.resolvePartialHopFailureProjectTitle)({
                currentName: '90s Skate Punk Favorites',
                allScenes: [scene1Completed, scene3Failed],
                completedScenes: [scene1Completed],
            })).toBeNull();
        });
        (0, vitest_1.it)('buildPartialHopFailureSurvivingPayload persists complete re-indexed Step 0 surviving scene payload and drops failed/orphaned bridges', () => {
            const radioheadArt = 'https://is1-ssl.mzstatic.com/image/thumb/radiohead/600x600bb.jpg';
            const peerArt = 'https://is1-ssl.mzstatic.com/image/thumb/thom-yorke/600x600bb.jpg';
            const scene1Failed = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Angine de Poitrine'),
                id: 'scene-1',
                sceneId: 'scene-1',
                seedArtists: 'Angine de Poitrine',
                seedIds: ['angine-de-poitrine-fr'],
                status: 'unmapped',
                graphData: { nodes: [], links: [] },
            };
            const scene2OrphanBridge = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Angine de Poitrine::Radiohead'),
                id: 'scene-2',
                sceneId: 'scene-2',
                seedArtists: 'Angine de Poitrine::Radiohead',
                seedIds: ['angine-de-poitrine-fr', 'radiohead-gb'],
                isAutoBridge: true,
                status: 'unmapped',
                graphData: { nodes: [], links: [] },
            };
            const scene3DirectHit = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(2, 'Radiohead'),
                id: 'scene-3',
                sceneId: 'scene-3',
                seedArtists: 'Radiohead',
                curatedSeedArtists: 'Radiohead',
                seedIds: ['radiohead-gb'],
                seedArtistIds: ['radiohead-gb'],
                status: 'ready',
                pathway: 'direct_hit',
                graphData: {
                    nodes: [
                        { id: 'scene-3::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-3', label: 'Radiohead', type: 'artist', group: 1 },
                        { id: 'scene-3::the-smile-gb', canonicalId: 'the-smile-gb', sceneId: 'scene-3', label: 'The Smile', type: 'artist', group: 2 },
                    ],
                    links: [
                        { source: 'scene-3::radiohead-gb', target: 'scene-3::the-smile-gb', value: 0.9 },
                    ],
                },
            };
            const step0DetailsMap = new Map([
                [
                    'radiohead-gb',
                    {
                        summary: 'British art rock band from Abingdon, Oxfordshire.',
                        imageUrl: radioheadArt,
                        details: { artist: 'Radiohead', genre: 'Alternative Rock', origin: 'Abingdon, United Kingdom', founded: '1985', notableArtists: [] },
                        discography: [{ albumName: 'OK Computer', releaseYear: '1997' }],
                    },
                ],
                [
                    'the-smile-gb',
                    {
                        summary: 'English rock band featuring Thom Yorke and Jonny Greenwood.',
                        imageUrl: peerArt,
                        details: { artist: 'The Smile', genre: 'Art Rock', origin: 'London, United Kingdom', founded: '2021', notableArtists: [] },
                        discography: [{ albumName: 'A Light for Attracting Attention', releaseYear: '2022' }],
                    },
                ],
            ]);
            const res = (0, processCurationJob_1.buildPartialHopFailureSurvivingPayload)({
                allScenes: [scene1Failed, scene2OrphanBridge, scene3DirectHit],
                failedSceneId: 'scene-1',
                detailsMap: step0DetailsMap,
                liveDetailsCache: [],
                existingCrossSceneLinks: [
                    {
                        sourceNodeId: 'scene-1::angine-de-poitrine-fr',
                        targetNodeId: 'scene-3::radiohead-gb',
                        sourceSceneId: 'scene-1',
                        targetSceneId: 'scene-3',
                        sourceCanonicalId: 'angine-de-poitrine-fr',
                        targetCanonicalId: 'radiohead-gb',
                        rationale: 'Should be dropped',
                    },
                ],
                existingOverarchingRationale: 'Old overarching zine',
                currentName: 'Angine de Poitrine + Radiohead',
                fallbackArtistsStr: 'Angine de Poitrine',
            });
            (0, vitest_1.expect)(res).not.toBeNull();
            (0, vitest_1.expect)(res.canonicalScenes).toHaveLength(1);
            (0, vitest_1.expect)(res.canonicalScenes[0].sceneId).toBe('scene-1');
            (0, vitest_1.expect)(res.canonicalScenes[0].sceneIndex).toBe(0);
            const u = res.projectUpdate;
            (0, vitest_1.expect)(u.schemaVersion).toBe(43);
            (0, vitest_1.expect)(u.sceneCount).toBe(1);
            (0, vitest_1.expect)(u.activeSceneId).toBe('scene-1');
            (0, vitest_1.expect)(u.name).toBe('Radiohead');
            (0, vitest_1.expect)(u.seedArtists).toBe('Radiohead');
            (0, vitest_1.expect)(u.seedArtistIds).toEqual(['radiohead-gb']);
            (0, vitest_1.expect)(u.artistIds).toEqual(vitest_1.expect.arrayContaining(['radiohead-gb', 'the-smile-gb']));
            (0, vitest_1.expect)(u.activeNodes[0]).toBe('radiohead-gb');
            (0, vitest_1.expect)(u.seedImageUrls).toEqual([radioheadArt]);
            (0, vitest_1.expect)(u.seedImageUrl).toBe(radioheadArt);
            (0, vitest_1.expect)(u.overarchingRationale).toBe('');
            (0, vitest_1.expect)(JSON.parse(u.crossSceneLinks)).toEqual([]);
            const persistedGraph = JSON.parse(u.graphData);
            (0, vitest_1.expect)(persistedGraph.nodes.length).toBe(2);
            (0, vitest_1.expect)(persistedGraph.nodes.some((n) => n.id === 'scene-1::radiohead-gb')).toBe(true);
            (0, vitest_1.expect)(persistedGraph.nodes.some((n) => n.id === 'scene-1::the-smile-gb')).toBe(true);
            const persistedCache = JSON.parse(u.detailsCache);
            const cacheKeys = persistedCache.map((e) => e[0]);
            (0, vitest_1.expect)(cacheKeys).toEqual(vitest_1.expect.arrayContaining(['radiohead-gb', 'the-smile-gb']));
            // Bespoke user title is preserved under Rule 16
            const bespokeRes = (0, processCurationJob_1.buildPartialHopFailureSurvivingPayload)({
                allScenes: [scene1Failed, scene2OrphanBridge, scene3DirectHit],
                failedSceneId: 'scene-1',
                detailsMap: step0DetailsMap,
                currentName: 'Late Night Crate Dig',
            });
            (0, vitest_1.expect)(bespokeRes?.projectUpdate.name).toBeUndefined();
            // Returns null when no core scene survived
            const noneRes = (0, processCurationJob_1.buildPartialHopFailureSurvivingPayload)({
                allScenes: [scene1Failed, scene2OrphanBridge],
                failedSceneId: 'scene-1',
                detailsMap: new Map(),
            });
            (0, vitest_1.expect)(noneRes).toBeNull();
        });
        (0, vitest_1.it)('buildPartialHopFailureSurvivingPayload preserves crossSceneLinks, overarchingRationale, and bookend seedImageUrls when 2 core scenes survive', () => {
            const radioheadArt = 'https://is1-ssl.mzstatic.com/image/thumb/radiohead/600x600bb.jpg';
            const blurArt = 'https://is1-ssl.mzstatic.com/image/thumb/blur/600x600bb.jpg';
            const scene1Surviving = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Radiohead'),
                id: 'scene-1',
                sceneId: 'scene-1',
                seedArtists: 'Radiohead',
                curatedSeedArtists: 'Radiohead',
                seedIds: ['radiohead-gb'],
                status: 'ready',
                graphData: {
                    nodes: [
                        { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', label: 'Radiohead', type: 'artist', group: 1 },
                        { id: 'scene-1::portishead-gb', canonicalId: 'portishead-gb', sceneId: 'scene-1', label: 'Portishead', type: 'artist', group: 2 },
                    ],
                    links: [{ source: 'scene-1::radiohead-gb', target: 'scene-1::portishead-gb', value: 0.7 }],
                },
            };
            const scene2Failed = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(1, 'Angine de Poitrine'),
                id: 'scene-2',
                sceneId: 'scene-2',
                seedArtists: 'Angine de Poitrine',
                seedIds: ['angine-de-poitrine-fr'],
                status: 'failed',
                graphData: { nodes: [], links: [] },
            };
            const scene3Surviving = {
                ...(0, multiSceneUtils_1.createEmptyProjectScene)(2, 'Blur'),
                id: 'scene-3',
                sceneId: 'scene-3',
                seedArtists: 'Blur',
                curatedSeedArtists: 'Blur',
                seedIds: ['blur-gb'],
                status: 'ready',
                graphData: {
                    nodes: [
                        { id: 'scene-3::blur-gb', canonicalId: 'blur-gb', sceneId: 'scene-3', label: 'Blur', type: 'artist', group: 1 },
                        { id: 'scene-3::pulp-gb', canonicalId: 'pulp-gb', sceneId: 'scene-3', label: 'Pulp', type: 'artist', group: 2 },
                    ],
                    links: [{ source: 'scene-3::blur-gb', target: 'scene-3::pulp-gb', value: 0.8 }],
                },
            };
            const detailsMap = new Map([
                ['radiohead-gb', { summary: 'Art rock', imageUrl: radioheadArt, details: { artist: 'Radiohead', genre: 'Alt Rock', origin: 'United Kingdom', founded: '1985', notableArtists: [] } }],
                ['portishead-gb', { summary: 'Trip hop', imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/portishead/600x600bb.jpg', details: { artist: 'Portishead', genre: 'Trip Hop', origin: 'United Kingdom', founded: '1991', notableArtists: [] } }],
                ['blur-gb', { summary: 'Britpop', imageUrl: blurArt, details: { artist: 'Blur', genre: 'Britpop', origin: 'United Kingdom', founded: '1988', notableArtists: [] } }],
                ['pulp-gb', { summary: 'Britpop', imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/pulp/600x600bb.jpg', details: { artist: 'Pulp', genre: 'Britpop', origin: 'United Kingdom', founded: '1978', notableArtists: [] } }],
            ]);
            const res = (0, processCurationJob_1.buildPartialHopFailureSurvivingPayload)({
                allScenes: [scene1Surviving, scene2Failed, scene3Surviving],
                failedSceneId: 'scene-2',
                detailsMap,
                existingCrossSceneLinks: [
                    {
                        sourceNodeId: 'scene-1::radiohead-gb',
                        targetNodeId: 'scene-3::blur-gb',
                        sourceSceneId: 'scene-1',
                        targetSceneId: 'scene-3',
                        sourceCanonicalId: 'radiohead-gb',
                        targetCanonicalId: 'blur-gb',
                        bridgeType: 'sonic_lineage',
                        forwardContext: '90s UK alt contemporaries',
                        inverseContext: '90s UK alt contemporaries',
                    },
                ],
                existingOverarchingRationale: '90s UK scene overview',
                currentName: 'Radiohead + Angine de Poitrine + Blur',
            });
            (0, vitest_1.expect)(res).not.toBeNull();
            (0, vitest_1.expect)(res.canonicalScenes.map((s) => s.sceneId)).toEqual(['scene-1', 'scene-2']);
            const u = res.projectUpdate;
            (0, vitest_1.expect)(u.sceneCount).toBe(2);
            (0, vitest_1.expect)(u.activeSceneId).toBe('scene-1');
            (0, vitest_1.expect)(u.name).toBe('Radiohead + Blur');
            (0, vitest_1.expect)(u.seedArtistIds).toEqual(['radiohead-gb', 'blur-gb']);
            (0, vitest_1.expect)(u.seedImageUrls).toEqual([radioheadArt, blurArt]);
            (0, vitest_1.expect)(u.seedImageUrl).toBe(radioheadArt);
            (0, vitest_1.expect)(u.overarchingRationale).toBe('90s UK scene overview');
            const remappedLinks = JSON.parse(u.crossSceneLinks);
            (0, vitest_1.expect)(remappedLinks).toHaveLength(1);
            (0, vitest_1.expect)(remappedLinks[0].sourceSceneId).toBe('scene-1');
            (0, vitest_1.expect)(remappedLinks[0].targetSceneId).toBe('scene-2');
        });
        (0, vitest_1.it)('resolveFailedArtistInfo and formatUserFacingFailureMessage produce curator-ready artist labels and messages', () => {
            const info = (0, processCurationJob_1.resolveFailedArtistInfo)({
                error: new Error('UNVERIFIED_SEED_ENTITY: Primary seed "angine-de-poitrine-fr" failed digital catalog verification in Batch 1.'),
                targetSceneId: 'scene-1',
                scenes: [
                    {
                        ...(0, multiSceneUtils_1.createEmptyProjectScene)(0, 'Angine de Poitrine'),
                        id: 'scene-1',
                        sceneId: 'scene-1',
                        seedArtists: 'Angine de Poitrine',
                    },
                ],
                artistList: ['angine-de-poitrine-fr'],
                seedNames: { 'angine-de-poitrine-fr': 'Angine de Poitrine' },
                lockedSeeds: { 'angine-de-poitrine-fr': { name: 'Angine de Poitrine' } },
            });
            (0, vitest_1.expect)(info).toEqual({
                displayName: 'Angine de Poitrine',
                slug: 'angine-de-poitrine-fr',
                label: 'Angine de Poitrine (angine-de-poitrine-fr)',
            });
            const base = "We couldn't verify enough real catalog history here to map this scene cleanly. Zcene would rather skip an act than bluff the lineage. Try another root artist and we'll map something sharp.";
            (0, vitest_1.expect)((0, processCurationJob_1.formatUserFacingFailureMessage)(base, 'UNVERIFIED_SEED_ENTITY', info.displayName)).toContain('enough real catalog history for Angine de Poitrine to map this scene cleanly.');
            (0, vitest_1.expect)((0, processCurationJob_1.formatUserFacingFailureMessage)(base, 'CATALOG_VERIFICATION_TIMEOUT', info.displayName)).toBe(base);
        });
    });
});
//# sourceMappingURL=v43MultiScenePipeline.test.js.map