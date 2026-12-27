"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ONBOARDING_STEPS = void 0;
exports.evaluateOnboardingStatus = evaluateOnboardingStatus;
exports.buildRestartOnboardingProgress = buildRestartOnboardingProgress;
exports.ONBOARDING_STEPS = [
    { key: 'step1', number: '01', label: 'Add Roots' },
    { key: 'step2', number: '02', label: 'Build or Blend' },
    { key: 'step3', number: '03', label: 'Explore Map' },
    { key: 'step5', number: '04', label: 'Deep Cuts' },
    { key: 'step6', number: '05', label: 'Read the Zine' },
];
function evaluateOnboardingStatus(progress) {
    const p = progress && typeof progress === 'object' ? progress : {};
    const isLegacyComplete = p.step1 === true &&
        p.step2 === true &&
        p.step3 === true &&
        p.step5 === true &&
        p.step6 === undefined;
    let rawCount = 0;
    for (const step of exports.ONBOARDING_STEPS) {
        if (p[step.key] === true) {
            rawCount += 1;
        }
    }
    const isComplete = rawCount === exports.ONBOARDING_STEPS.length || isLegacyComplete;
    const completedCount = isComplete ? exports.ONBOARDING_STEPS.length : rawCount;
    const everCompleted = p.everCompleted === true || isComplete;
    const isReplaying = everCompleted && !isComplete;
    const nextStepLabel = isComplete
        ? null
        : (exports.ONBOARDING_STEPS.find((step) => p[step.key] !== true)?.label ?? null);
    return {
        completedCount,
        totalSteps: 5,
        isComplete,
        isLegacyComplete,
        everCompleted,
        isReplaying,
        nextStepLabel,
    };
}
function buildRestartOnboardingProgress(current) {
    const hadCompleted = evaluateOnboardingStatus(current).everCompleted;
    return {
        step1: false,
        step2: false,
        step3: false,
        step5: false,
        step6: false,
        ...(hadCompleted ? { everCompleted: true } : {}),
    };
}
//# sourceMappingURL=onboardingStatus.js.map