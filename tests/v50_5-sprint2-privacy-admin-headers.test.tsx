import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SECURITY_HEADERS, CONTENT_SECURITY_POLICY } from '../shared/serverSecurity.js';
import { analyticsService } from '../services/analyticsService';
import { CookieConsent, OPEN_COOKIE_SETTINGS_EVENT } from '../components/CookieConsent';
import { GlobalFooter } from '../components/GlobalFooter';
import { View } from '../types';
import EnginePage from '../components/EnginePage';
import { buildPublicSharedZcenePayload } from '../App';

const ROOT = process.cwd();
const readRepoFile = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('V50.5 Sprint 2: Privacy, Admin Gating, Security Headers & Living Checklist', () => {
  beforeEach(() => {
    localStorage.clear();
    document.querySelectorAll('script[data-zcene-gtag="true"]').forEach((el) => el.remove());
    delete (window as any).__zceneGtagScriptLoaded;
    delete (window as any).__zceneLoadGtag;
    delete (window as any).gtag;
  });

  describe('1. AdSense removal & archived DesignSystem spec', () => {
    it('removes live AdSense script, ads.txt, AdSenseUnit.tsx, and HomePage AdSenseUnit usage', () => {
      const indexHtml = readRepoFile('index.html');
      const homeSrc = readRepoFile('components/HomePage.tsx');
      const designSrc = readRepoFile('components/DesignSystem.tsx');

      expect(indexHtml).not.toContain('pagead2.googlesyndication.com');
      expect(indexHtml).not.toContain('ca-pub-');
      expect(fs.existsSync(path.join(ROOT, 'ads.txt'))).toBe(false);
      expect(fs.existsSync(path.join(ROOT, 'components/AdSenseUnit.tsx'))).toBe(false);
      expect(homeSrc).not.toContain('AdSenseUnit');
      expect(homeSrc).not.toContain('ca-pub-');
      expect(homeSrc).toContain('Zcene%20App%20Mobile%20(slim).png');
      expect(homeSrc).toContain('Zcene%20App%20Desktop.png');
      // Archived reference spec stays intact in /design
      expect(designSrc).toContain('AdSenseUnit');
    });
  });

  describe('2. Consent Mode v2 & Cookie Settings', () => {
    it('configures full Consent Mode v2 defaults and idempotent gtag loader in index.html', () => {
      const indexHtml = readRepoFile('index.html');

      expect(indexHtml).not.toContain('type="importmap"');
      expect(indexHtml).toContain("hostname === 'zcene.online' || hostname === 'www.zcene.online'");
      expect(indexHtml).toContain("window.gtag('config', measurementId, { send_page_view: false })");
      expect(indexHtml).toContain("'ad_storage': 'denied'");
      expect(indexHtml).toContain("'ad_user_data': 'denied'");
      expect(indexHtml).toContain("'ad_personalization': 'denied'");
      expect(indexHtml).toContain("'analytics_storage': analyticsConsent");
      expect(indexHtml).toContain('window.__zceneLoadGtag');
      expect(indexHtml).toContain('window.__zceneGtagScriptLoaded');
      expect(indexHtml).toContain('data-zcene-gtag="true"');

      const consentIdx = indexHtml.indexOf("window.gtag('consent', 'default'");
      const scriptAppendIdx = indexHtml.indexOf('document.head.appendChild(script)');
      expect(consentIdx).toBeGreaterThan(-1);
      expect(scriptAppendIdx).toBeGreaterThan(consentIdx);
    });

    it('keeps ad_* flags denied on updateConsent and triggers __zceneLoadGtag only when granted', () => {
      const gtagSpy = vi.fn();
      const loadSpy = vi.fn();
      window.gtag = gtagSpy;
      window.__zceneLoadGtag = loadSpy;

      analyticsService.updateConsent(false);
      expect(localStorage.getItem('zcene_cookie_consent')).toBe('denied');
      expect(loadSpy).not.toHaveBeenCalled();
      expect(gtagSpy).toHaveBeenCalledWith('consent', 'update', {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'denied',
      });

      analyticsService.updateConsent(true);
      expect(localStorage.getItem('zcene_cookie_consent')).toBe('granted');
      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(gtagSpy).toHaveBeenCalledWith('consent', 'update', {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'granted',
      });
    });

    it('reopens CookieConsent from GlobalFooter Cookie Settings button and allows withdrawal', async () => {
      localStorage.setItem('zcene_cookie_consent', 'granted');
      const gtagSpy = vi.fn();
      window.gtag = gtagSpy;
      const openSpy = vi.fn();
      window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, openSpy);

      render(
        <>
          <GlobalFooter onNavigate={vi.fn()} currentView={View.Home} />
          <CookieConsent />
        </>
      );

      expect(screen.queryByTestId('cookie-consent-banner')).toBeNull();
      fireEvent.click(screen.getByTestId('footer-cookie-settings-btn'));
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('cookie-consent-banner')).toBeInTheDocument();
      expect(screen.getByTestId('cookie-consent-status')).toHaveTextContent('Enabled');

      fireEvent.click(screen.getByTestId('cookie-consent-decline'));
      expect(localStorage.getItem('zcene_cookie_consent')).toBe('denied');
      await waitFor(() => {
        expect(screen.queryByTestId('cookie-consent-banner')).toBeNull();
      });

      window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, openSpy);
    });

    it('updates HelpPage copy to reference Cookie Settings in the footer', () => {
      const helpSrc = readRepoFile('components/HelpPage.tsx');
      expect(helpSrc).toContain('Cookie Settings');
      expect(helpSrc).not.toContain('via the cookie banner');
    });
  });

  describe('3. Admin route lockdown, email verification & hygiene', () => {
    it('closes /source bypass, gates admin views in JSX, and requires emailVerified', () => {
      const appSrc = readRepoFile('App.tsx');
      const rulesSrc = readRepoFile('firestore.rules');
      const tokenWalletSrc = readRepoFile('functions/src/tokenWallet.ts');

      expect(appSrc).not.toContain("pathname === '/source'");
      expect(appSrc).toContain('currentView === View.Engine && isAdmin &&');
      expect(appSrc).toContain('currentView === View.StyleGuide && isAdmin &&');
      expect(appSrc).toContain('user.emailVerified !== true');
      expect(rulesSrc).toContain('isSignedIn() && isEmailVerified() &&');
      expect(rulesSrc).toContain('match /adminLedger/goLiveChecklist');
      expect(tokenWalletSrc).toContain('request.auth.token?.email_verified === true && isAdminUser(uid, email)');
    });

    it('renders null from EnginePage when isAdmin is false', () => {
      const { container } = render(
        <EnginePage
          onNavigate={vi.fn()}
          isActive={true}
          profile={null}
          onUpdateProfile={vi.fn()}
          user={null}
          onLogoClick={vi.fn()}
          isSmallScreen={false}
          stackCount={0}
          isStackNew={false}
          onOpenStack={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isAdmin={false}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
        />
      );
      expect(container.firstChild).toBeNull();
    });

    it('removes GEMINI_API_KEY define, dead 503 fallback, and unused SafeYoutubePlayer', () => {
      const viteSrc = readRepoFile('vite.config.ts');
      const geminiSrc = readRepoFile('services/geminiService.ts');
      const detailsSrc = readRepoFile('components/DetailsPanel.tsx');

      expect(viteSrc).not.toContain('process.env.GEMINI_API_KEY');
      expect(viteSrc).not.toContain('process.env.API_KEY');
      expect(geminiSrc).not.toContain('generativelanguage.googleapis.com/v1beta/models/');
      expect(geminiSrc).not.toContain('VITE_GEMINI_API_KEY');
      expect(detailsSrc).not.toContain('SafeYoutubePlayer');
    });

    it('allowlists only public fields in buildPublicSharedZcenePayload', () => {
      const dirty = {
        id: 'local-proj-1',
        updatedAt: '2026-12-27',
        name: 'Test Scene',
        seedArtists: 'Fugazi',
        activeNodes: ['fugazi-us'],
        graphData: '{}',
        status: 'completed',
        chatHistories: '{"secret":"private-note"}',
        tokensSpent: 15,
        apiUsage: { totalCostUsd: 0.42 },
        deepWebApiUsage: { calls: 3 },
        anchorResolution: 'secret-internal',
        generationType: 'Live',
        activeJobId: 'job-99',
        errorMessage: 'internal-err',
        partialError: 'internal',
        partialErrorRefundedTokens: 5,
        trashedAt: '2026-01-01',
        purgeAt: '2026-02-01',
        deletedAt: '2026-02-01',
        lastViewedStackCount: 4,
      };

      const cleaned = buildPublicSharedZcenePayload(dirty, 'uid-abc');
      expect(cleaned.authorId).toBe('uid-abc');
      expect(cleaned.name).toBe('Test Scene');
      expect(cleaned.seedArtists).toBe('Fugazi');
      expect(cleaned.activeNodes).toEqual(['fugazi-us']);
      expect(cleaned.graphData).toBe('{}');
      expect(cleaned.chatHistories).toBeUndefined();
      expect(cleaned.tokensSpent).toBeUndefined();
      expect(cleaned.apiUsage).toBeUndefined();
      expect(cleaned.deepWebApiUsage).toBeUndefined();
      expect(cleaned.anchorResolution).toBeUndefined();
      expect(cleaned.generationType).toBeUndefined();
      expect(cleaned.activeJobId).toBeUndefined();
      expect(cleaned.errorMessage).toBeUndefined();
      expect(cleaned.id).toBeUndefined();
      expect(cleaned.updatedAt).toBeUndefined();
    });
  });

  describe('4. Security headers & CSP parity', () => {
    it('keeps firebase.json headers in parity with shared/serverSecurity.js and server.js', () => {
      const firebaseJson = JSON.parse(readRepoFile('firebase.json'));
      const serverSrc = readRepoFile('server.js');
      const catchAll = firebaseJson.hosting.headers[0];
      const headerMap = new Map<string, string>(
        catchAll.headers.map((h: { key: string; value: string }) => [h.key, h.value])
      );

      expect(catchAll.source).toBe('/**');
      expect(catchAll.headers[0].key).toBe('Cache-Control');
      expect(catchAll.headers[0].value).toContain('no-store');

      for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
        expect(headerMap.get(key)).toBe(value);
      }

      expect(CONTENT_SECURITY_POLICY).toContain('https://*.run.app');
      expect(CONTENT_SECURITY_POLICY).toContain('https://www.gstatic.com');
      expect(CONTENT_SECURITY_POLICY).toContain("worker-src 'self' blob: https://www.google.com https://www.gstatic.com https://www.recaptcha.net");
      expect(CONTENT_SECURITY_POLICY).toContain('https://storage.googleapis.com');
      expect(serverSrc).toContain('SECURITY_HEADERS');
    });
  });

  describe('5. Living Go-Live checklist bundle hygiene', () => {
    it('keeps operational checklist items out of EnginePage source and in seed script only', () => {
      const engineSrc = readRepoFile('components/EnginePage.tsx');
      const seedSrc = readRepoFile('scripts/seed_go_live_checklist.cjs');

      expect(engineSrc).toContain('5. Go-Live Security');
      expect(engineSrc).toContain("'adminLedger', 'goLiveChecklist'");
      expect(engineSrc).not.toContain('gcp-billing-budget');
      expect(engineSrc).not.toContain('firebase-app-check-enforce');
      expect(engineSrc).not.toContain('stripe-live-webhooks');
      expect(engineSrc).not.toContain('uk-eu-terms-merchant');
      expect(engineSrc).not.toContain('drop-global-wall');

      expect(seedSrc).toContain('gcp-billing-budget');
      expect(seedSrc).toContain('firebase-app-check-enforce');
      expect(seedSrc).toContain('stripe-live-webhooks');
      expect(seedSrc).toContain('uk-eu-terms-merchant');
      expect(seedSrc).toContain('drop-global-wall');
    });
  });
});
