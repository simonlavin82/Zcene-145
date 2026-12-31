import React, { useEffect, useRef } from 'react';
import { View } from '../types';
import { User } from 'firebase/auth';
import Header from './Header';
import { LayoutSizes } from './ui/Primitives';
import { GlobalFooter } from './GlobalFooter';
import { SaveAsPdfButton, PrintMasthead, usePrintDocument } from './ui/PrintSystem';
import {
  ZCENE_SUPPORT_EMAIL,
  ZCENE_SUPPORT_MAILTO,
} from '../shared/tokenEconomy';

export interface TermsPageProps {
  onNavigate: (view: View) => void;
  onNavigateMenu?: (path: string) => void;
  isActive?: boolean;
  user?: User | null;
  onLogoClick?: () => void;
  isSmallScreen?: boolean;
  stackCount?: number;
  isStackNew?: boolean;
  onOpenStack?: () => void;
  onLogin?: () => void;
  onLogout?: () => void;
  onDeleteAccount?: () => void;
  isAdmin?: boolean;
  isProfileOpen?: boolean;
  setIsProfileOpen?: (open: boolean) => void;
  isDeleteAccountModalOpen?: boolean;
  setIsDeleteAccountModalOpen?: (open: boolean) => void;
  isMenuOpen?: boolean;
  setIsMenuOpen?: (open: boolean) => void;
  onRestartWalkthrough?: () => void;
  onClose?: () => void;
  tokenBalance?: number;
}

export const TermsPage: React.FC<TermsPageProps> = ({
  onNavigate,
  onNavigateMenu,
  isActive = true,
  user = null,
  onLogoClick,
  isSmallScreen = false,
  stackCount = 0,
  isStackNew = false,
  onOpenStack = () => {},
  onLogin,
  onLogout = () => {},
  onDeleteAccount = () => {},
  isAdmin = false,
  isProfileOpen = false,
  setIsProfileOpen = () => {},
  isDeleteAccountModalOpen = false,
  setIsDeleteAccountModalOpen = () => {},
  isMenuOpen = false,
  setIsMenuOpen = () => {},
  onRestartWalkthrough,
  onClose,
  tokenBalance = 0,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const { handlePrint } = usePrintDocument({
    title: 'Terms of Service',
    fallbackTitle: 'Terms of Service',
  });

  useEffect(() => {
    if (isActive && containerRef.current && typeof containerRef.current.scrollTo === 'function') {
      containerRef.current.scrollTo(0, 0);
    }
  }, [isActive]);

  return (
    <div
      data-testid="terms-page"
      className="h-full w-full overflow-hidden bg-background-dark text-zinc-200 font-sans flex flex-col relative zcene-print-unlock"
    >
      <div className="shrink-0 relative z-[100] bg-background-dark border-b border-zinc-800/70 print:hidden">
        <Header
          user={user}
          onLogoClick={onLogoClick || (() => onNavigate(View.Home))}
          onBack={onClose || onLogoClick || (() => onNavigate(user ? View.Dashboard : View.Home))}
          view="subpage"
          subpageTitle="Terms of Service"
          isSmallScreen={isSmallScreen}
          isMagazineViewOpen={false}
          stackCount={stackCount}
          isStackNew={isStackNew}
          onOpenStack={onOpenStack}
          onNavigate={onNavigateMenu || ((p) => onNavigate(p as View))}
          onLogin={onLogin}
          onLogout={onLogout}
          onDeleteAccount={onDeleteAccount}
          isAdmin={isAdmin}
          isProfileOpen={isProfileOpen}
          setIsProfileOpen={setIsProfileOpen}
          isDeleteAccountModalOpen={isDeleteAccountModalOpen}
          setIsDeleteAccountModalOpen={setIsDeleteAccountModalOpen}
          isMenuOpen={isMenuOpen}
          setIsMenuOpen={setIsMenuOpen}
          onRestartWalkthrough={onRestartWalkthrough}
          tokenBalance={tokenBalance}
        />
      </div>

      <div
        ref={containerRef}
        className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden relative flex flex-col zcene-print-unlock"
      >
        <main className={`${LayoutSizes.subpageContainer} py-10 flex-grow zcene-print-root print:py-0 print:px-0 print:max-w-none`}>
        <div className="max-w-3xl mx-auto space-y-10 print:max-w-none">
          <PrintMasthead documentTitle="TERMS OF SERVICE" testId="terms-print-masthead" />
          <header className="border-b border-zinc-800 pb-6 space-y-2 print-keep-semantic">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-primary font-semibold block">
                  Legal & Digital Goods Policy
                </span>
                <h1 className="text-3xl sm:text-4xl font-medium text-white tracking-tight">
                  Terms of Service &amp; Privacy
                </h1>
              </div>
              <SaveAsPdfButton
                onClick={handlePrint}
                testId="terms-save-pdf-btn"
                title="Save Terms of Service as PDF"
                className="mt-1"
              />
            </div>
            <p className="text-xs font-mono text-zinc-500">
              Last updated: January 2027 · Contact: {ZCENE_SUPPORT_EMAIL}
            </p>
          </header>

          <section className="space-y-3" data-testid="terms-digital-waiver-section">
            <h2 className="text-xl font-medium text-white">
              1. Pay-As-You-Go Digital Tokens &amp; UK/EU Immediate Delivery Waiver
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Zcene operates on a pay-as-you-go prepaid token model with no recurring subscriptions. Purchased digital tokens are credited immediately to your authenticated Zcene wallet upon checkout confirmation.
            </p>
            <p className="text-sm text-zinc-400 leading-relaxed">
              In accordance with the UK Consumer Contracts (Information, Cancellation and Additional Charges) Regulations 2013 and EU Consumer Rights Directive (Article 16(m)), by ticking the checkout waiver checkbox you expressly request immediate digital delivery of tokens and acknowledge that you waive your 14-day statutory right of withdrawal once the tokens are credited to your account. Tokens that have been spent on completed curations, artist lookups, or Deep Web Q&amp;A sessions are non-refundable.
            </p>
          </section>

          <section className="space-y-3" data-testid="terms-refund-guarantee-section">
            <h2 className="text-xl font-medium text-white">
              2. Automated System-Error Refund Guarantee
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              If a curation pipeline fails due to a technical generation error, backend timeout, or system failure before delivering a completed Zcene, spent settlement tokens are refunded automatically back to your wallet balance and recorded in your immutable Discovery Ledger. Automatic refunds apply strictly to technical curation failures and do not apply to subjective AI categorizations or minor metadata inaccuracies (see Section 3). If you believe a technical failure was not refunded automatically, email{' '}
              <a href={ZCENE_SUPPORT_MAILTO} className="text-primary hover:underline font-mono">
                {ZCENE_SUPPORT_EMAIL}
              </a>{' '}
              with your account email and project title for manual review.
            </p>
          </section>

          <section className="space-y-3" data-testid="terms-ai-accuracy-section">
            <h2 className="text-xl font-medium text-white">
              3. AI Curation &amp; Accuracy
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Zcene is an AI-assisted music discovery tool built for creative exploration and editorial inspiration. While we combine automated curation with catalog verification and continuously strive for accuracy, AI-generated artist connections, sonic profiles, editorial commentary, and metadata (such as genres, record labels, origins, lineups, or album details) may occasionally contain subjective categorizations or minor factual errors.
            </p>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Because Zcene is designed for creative discovery rather than as a definitive reference encyclopedia, subjective connections or minor factual inaccuracies in a delivered Zcene or Deep Web Q&amp;A response do not qualify for token refunds. Automatic refunds apply strictly to technical curation failures as described in Section 2.
            </p>
          </section>

          <section className="space-y-3" data-testid="terms-discontinuation-section">
            <h2 className="text-xl font-medium text-white">
              4. 30-Day Service Discontinuation &amp; GDPR Wind-Down Clause
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Zcene is an independent music discovery service. Should we ever decide to permanently discontinue the service, we commit to providing at least <strong className="text-zinc-200">30 days&apos; prior written notice</strong> via your registered Google Sign-In email address and a prominent in-app banner.
            </p>
            <p className="text-sm text-zinc-400 leading-relaxed">
              During the 30-day wind-down period, you may continue spending any remaining tokens, request a pro-rata refund of unused purchased tokens by emailing{' '}
              <a href={ZCENE_SUPPORT_MAILTO} className="text-primary hover:underline font-mono">
                {ZCENE_SUPPORT_EMAIL}
              </a>
              , or delete your account directly. Upon completion of the 30-day wind-down window, all personal account data (including email addresses, saved workspaces, and session records) will be permanently erased in full compliance with UK GDPR and EU GDPR Article 17 (Right to Erasure), save for minimal anonymised financial records required by statutory tax law.
            </p>
          </section>

          <section className="space-y-3" data-testid="terms-privacy-section">
            <h2 className="text-xl font-medium text-white">
              5. Account Data, Privacy &amp; Self-Service Deletion
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              We collect only the Google Sign-In email address and profile display name necessary to authenticate your account, persist your private Zcene workspaces, and maintain your immutable token wallet ledger. We do not sell personal data or display third-party advertising. You may decline optional Google Analytics telemetry via Cookie Settings (in Account or the footer) and may permanently delete your account at any time from Account (recent Google re-authentication is verified for your security).
            </p>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Voluntary self-service account deletion permanently erases your Google login link, profile, Zcenes, Zines, saved Stack, Markers, shared links, and personal query records in accordance with UK GDPR and EU GDPR Article 17. Any remaining unused token balance or active Deep Web Q&amp;A pass is permanently forfeited and non-refundable upon voluntary deletion. Minimal anonymised aggregate billing totals (containing zero personal data) are retained exclusively for statutory tax and accounting compliance.
            </p>
            <p className="text-sm text-zinc-400 leading-relaxed">
              For privacy inquiries, GDPR data requests, or billing support, contact{' '}
              <a href={ZCENE_SUPPORT_MAILTO} className="text-primary hover:underline font-mono">
                {ZCENE_SUPPORT_EMAIL}
              </a>.
            </p>
          </section>
        </div>
        </main>

        <GlobalFooter onNavigate={onNavigate} isAdmin={isAdmin} currentView={View.Terms} />
      </div>
    </div>
  );
};

export default TermsPage;
