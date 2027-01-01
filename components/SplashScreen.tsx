import React from 'react';
import { Lottie } from 'lottie-react';
import { motion, useReducedMotion } from 'motion/react';
import zceneAnimation from '../src/assets/animations/zcene-full-v5.json';
import { HairlineRow } from './ui/HairlineRow';

export const SPLASH_MANTRA_TERMS = ['SCENE', 'ZINE', 'ZCENE'] as const;

export const SPLASH_SURFACE_STYLE: React.CSSProperties = {
  backgroundColor: '#111113',
  backgroundImage:
    'radial-gradient(circle at center, rgba(30, 30, 35, 0.7) 0%, rgba(17, 17, 19, 1) 80%)',
};

export interface ZceneSplashLockupProps {
  animateMantra?: boolean;
  className?: string;
}

/**
 * Shared Splash / Loading Lockup rendered by SplashScreen and the /design
 * Logo specimen so live auth loading and documentation stay 1:1 in sync.
 */
export const ZceneSplashLockup: React.FC<ZceneSplashLockupProps> = ({
  animateMantra = true,
  className = '',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const shouldAnimateMantra = animateMantra && !prefersReducedMotion;

  return (
    <div
      data-testid="zcene-splash-lockup"
      className={`flex flex-col items-center justify-center select-none ${className}`.trim()}
    >
      <div className="relative w-[240px] sm:w-[304px] max-w-[70vw] aspect-[335/170] flex items-center justify-center">
        <Lottie
          src={zceneAnimation}
          loop={true}
          autoplay={true}
          style={{ width: '100%', height: '100%' }}
          rendererSettings={{
            preserveAspectRatio: 'xMidYMid meet',
          }}
        />
      </div>
      <motion.div
        data-testid="zcene-splash-mantra"
        data-reduced-motion={prefersReducedMotion ? 'true' : 'false'}
        initial={shouldAnimateMantra ? { opacity: 0 } : { opacity: 1 }}
        animate={{ opacity: 1 }}
        transition={
          shouldAnimateMantra
            ? { duration: 0.3, ease: [0.22, 1, 0.36, 1] }
            : { duration: 0 }
        }
        className="-mt-1.5 sm:-mt-2"
      >
        <HairlineRow
          dividerClassName="border-zinc-700/80"
          gapClassName="gap-3"
          className="font-mono text-[11px] font-medium uppercase tracking-[0.28em] text-zinc-500 leading-none"
          items={SPLASH_MANTRA_TERMS.map((term) => (
            <span key={term} className="-mr-[0.28em]">
              {term}
            </span>
          ))}
        />
      </motion.div>
    </div>
  );
};

interface SplashScreenProps {
  className?: string;
}

/**
 * Premium Fullscreen Lottie Splash Screen
 * Masks Firebase Auth resolution and Firestore project synchronization.
 * Loops the 60fps Figma vector equalizer animation, fading out smoothly
 * when the application state is fully populated.
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({ className = '' }) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      key="zcene-splash-screen"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { duration: 0.5, ease: [0.22, 1, 0.36, 1] }
      }
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center select-none overflow-hidden print:hidden ${className}`}
      style={SPLASH_SURFACE_STYLE}
      aria-label="Loading Zcene..."
      role="status"
    >
      <ZceneSplashLockup animateMantra={true} />
    </motion.div>
  );
};

export default SplashScreen;
