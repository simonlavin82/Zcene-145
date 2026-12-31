import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { analyticsService, AnalyticsConsentState } from '../services/analyticsService';
import { Button, Pill } from './ui/Primitives';

export const OPEN_COOKIE_SETTINGS_EVENT = 'zcene:open-cookie-settings';

export const CookieConsent: React.FC = () => {
  const [showBanner, setShowBanner] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [consentState, setConsentState] = useState<AnalyticsConsentState>(() =>
    analyticsService.getConsentState()
  );

  useEffect(() => {
    const status = analyticsService.getConsentState();
    setConsentState(status);
    if (status === 'unset') {
      // Small delay for a clean entry animation
      const timer = setTimeout(() => setShowBanner(true), 1500);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    const handleOpenSettings = () => {
      setConsentState(analyticsService.getConsentState());
      setIsManualOpen(true);
      setShowBanner(true);
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpenSettings);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpenSettings);
  }, []);

  const handleChoice = (granted: boolean) => {
    analyticsService.updateConsent(granted);
    setConsentState(granted ? 'granted' : 'denied');
    setShowBanner(false);
    setIsManualOpen(false);

    if (granted) {
      analyticsService.track('Cookie Consent Accepted');
    }
  };

  const handleClose = () => {
    setShowBanner(false);
    setIsManualOpen(false);
  };

  const statusLabel =
    consentState === 'granted'
      ? 'Enabled'
      : consentState === 'denied'
        ? 'Declined'
        : 'Pending';

  const statusTone =
    consentState === 'granted'
      ? 'success'
      : consentState === 'denied'
        ? 'neutral'
        : 'warning';

  return (
    <AnimatePresence>
      {showBanner && (
        <motion.div
          role="dialog"
          aria-label="Cookie Settings"
          data-testid="cookie-consent-banner"
          initial={{ opacity: 0, y: 50, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 30, scale: 0.95 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-[380px] z-[9999] bg-zinc-950/95 backdrop-blur-md border border-zinc-800 p-4 shadow-2xl flex flex-col gap-4 font-sans rounded-2xl print:hidden"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-primary font-mono text-[10px] uppercase tracking-widest">
                <span className="material-symbols-outlined !text-[14px]">security</span>
                <span>Cookie Settings</span>
              </div>
              <div className="flex items-center gap-2">
                <Pill tone={statusTone} className="text-[10px]" data-testid="cookie-consent-status">
                  {statusLabel}
                </Pill>
                {isManualOpen && (
                  <button
                    type="button"
                    onClick={handleClose}
                    aria-label="Close Cookie Settings"
                    data-testid="cookie-consent-close"
                    className="w-6 h-6 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined !text-[16px]">close</span>
                  </button>
                )}
              </div>
            </div>
            <p className="font-poppins text-xs text-zinc-300 leading-relaxed font-normal">
              Zcene uses strictly necessary storage for sign-in and optional privacy-friendly Google Analytics to understand how discovery maps are used. Ad tracking is always off. You can change or withdraw your choice at any time via Cookie Settings in the footer or menu.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="cookie-consent-decline"
              onClick={() => handleChoice(false)}
              className="!px-3 font-poppins"
            >
              Decline
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              data-testid="cookie-consent-accept"
              onClick={() => handleChoice(true)}
              className="font-poppins"
            >
              Accept Analytics
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default CookieConsent;
