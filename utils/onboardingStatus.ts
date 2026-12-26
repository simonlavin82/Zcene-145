export type OnboardingStepKey = 'step1' | 'step2' | 'step3' | 'step5' | 'step6';

export interface OnboardingStepDefinition {
  key: OnboardingStepKey;
  number: string;
  label: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStepDefinition[] = [
  { key: 'step1', number: '01', label: 'Add Roots' },
  { key: 'step2', number: '02', label: 'Build or Blend' },
  { key: 'step3', number: '03', label: 'Explore Map' },
  { key: 'step5', number: '04', label: 'Deep Cuts' },
  { key: 'step6', number: '05', label: 'Read the Zine' },
] as const;

export interface OnboardingProgress {
  step1?: boolean;
  step2?: boolean;
  step3?: boolean;
  step4?: boolean;
  step5?: boolean;
  step6?: boolean;
  everCompleted?: boolean;
  [key: string]: boolean | undefined;
}

export interface OnboardingStatus {
  completedCount: number;
  totalSteps: 5;
  isComplete: boolean;
  isLegacyComplete: boolean;
  everCompleted: boolean;
  isReplaying: boolean;
  nextStepLabel: string | null;
}

export function evaluateOnboardingStatus(
  progress?: OnboardingProgress | null
): OnboardingStatus {
  const p = progress && typeof progress === 'object' ? progress : {};

  const isLegacyComplete =
    p.step1 === true &&
    p.step2 === true &&
    p.step3 === true &&
    p.step5 === true &&
    p.step6 === undefined;

  let rawCount = 0;
  for (const step of ONBOARDING_STEPS) {
    if (p[step.key] === true) {
      rawCount += 1;
    }
  }

  const isComplete = rawCount === ONBOARDING_STEPS.length || isLegacyComplete;
  const completedCount = isComplete ? ONBOARDING_STEPS.length : rawCount;
  const everCompleted = p.everCompleted === true || isComplete;
  const isReplaying = everCompleted && !isComplete;
  const nextStepLabel = isComplete
    ? null
    : (ONBOARDING_STEPS.find((step) => p[step.key] !== true)?.label ?? null);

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

export function buildRestartOnboardingProgress(
  current?: OnboardingProgress | null
): OnboardingProgress {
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
