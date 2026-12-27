
import React, { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { View } from '../types';
import { User } from '../services/firebase';
import { ZceneLogo, InstagramIcon } from './Icons';
import ExampleMusicGraph from './ExampleMusicGraph';
import HeroBackgroundGraph from './HeroBackgroundGraph';
import CollectionIntelligenceVisual from './CollectionIntelligenceVisual';
import ArtistFeatureVisual from './ArtistFeatureVisual';
import { GlobalFooter } from './GlobalFooter';
import { Button, Pill, LayoutSizes } from './ui/Primitives';
import { analyticsService } from '../services/analyticsService';
import {
  ZCENE_SUPPORT_EMAIL,
  ZCENE_SUPPORT_MAILTO,
  ZCENE_TSHIRT_MAILTO,
  ZCENE_INSTAGRAM_URL,
  ZCENE_BUYMEACOFFEE_URL,
} from '../shared/tokenEconomy';

interface HomePageProps {
  onNavigate: (view: View) => void;
  hasExistingGraph?: boolean;
  isActive: boolean;
  user: User | null;
  isAuthInitialized: boolean;
  onLogin: (onSuccess?: () => void) => void;
  onLogout: () => void;
  isAdmin?: boolean;
  onRestartWalkthrough?: () => void;
}

const HomePage: React.FC<HomePageProps> = ({ onNavigate, hasExistingGraph = false, isActive, user, isAuthInitialized, onLogin, onLogout, isAdmin, onRestartWalkthrough }) => {
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastInteractionRef = useRef<{ count: number; time: number }>({ count: 0, time: 0 });

  const scrollToNearestCTA = () => {
    const ctas = document.querySelectorAll('.cta-button');
    if (ctas.length === 0) return;

    let nearest: Element | null = null;
    let minDistance = Infinity;

    ctas.forEach(cta => {
      const rect = cta.getBoundingClientRect();
      const distance = Math.abs(rect.top + rect.height / 2 - window.innerHeight / 2);
      if (distance < minDistance) {
        minDistance = distance;
        nearest = cta;
      }
    });

    if (nearest) {
      (nearest as Element).scrollIntoView({ behavior: 'smooth', block: 'center' });
      const el = nearest as HTMLElement;
      el.classList.add('ring-4', 'ring-primary', 'ring-offset-4', 'ring-offset-background-dark');
      setTimeout(() => {
        el.classList.remove('ring-4', 'ring-primary', 'ring-offset-4', 'ring-offset-background-dark');
      }, 2000);
    }
  };

  const handleVisualInteraction = () => {
    const now = Date.now();
    const { count, time } = lastInteractionRef.current;
    
    if (now - time > 2000) {
      lastInteractionRef.current = { count: 1, time: now };
    } else {
      const newCount = count + 1;
      lastInteractionRef.current = { count: newCount, time: now };
      
      if (newCount >= 3) {
        scrollToNearestCTA();
        lastInteractionRef.current = { count: 0, time: 0 };
      }
    }
  };

  useEffect(() => {
    const handleHashScroll = () => {
      const isMerch = window.location.pathname === '/merch' || 
                      window.location.hash === '#/merch' || 
                      window.location.hash === '#merch';
      if (isActive && containerRef.current && isMerch) {
        const supportEl = document.getElementById('support');
        if (supportEl) {
          const topPos = supportEl.offsetTop;
          containerRef.current.scrollTo({ top: topPos, behavior: 'smooth' });
        }
      }
    };

    if (isActive && containerRef.current) {
      const isMerch = window.location.pathname === '/merch' || 
                      window.location.hash === '#/merch' || 
                      window.location.hash === '#merch';
      if (isMerch) {
        handleHashScroll();
      } else {
        containerRef.current.scrollTo(0, 0);
      }
    }

    window.addEventListener('hashchange', handleHashScroll);
    window.addEventListener('popstate', handleHashScroll);
    return () => {
      window.removeEventListener('hashchange', handleHashScroll);
      window.removeEventListener('popstate', handleHashScroll);
    };
  }, [isActive]);

  const scrollToTop = () => {
    containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  
  const scrollToSupport = () => {
    const supportEl = document.getElementById('support');
    if (supportEl && containerRef.current) {
      const topPos = supportEl.offsetTop;
      containerRef.current.scrollTo({ top: topPos, behavior: 'smooth' });
    }
  };

  return (
    <div ref={containerRef} className="h-full w-full bg-background-dark text-zinc-200 font-display relative overflow-y-auto">
      {/* Hero Visual Container: Image + Fade constrained to 100vh */}
      <div className="absolute top-0 left-0 w-full h-screen z-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 opacity-60">
            <HeroBackgroundGraph />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-background-dark/20 via-background-dark/80 to-background-dark"></div>
      </div>

      {/* Header */}
      <header className={`absolute top-0 left-0 right-0 ${LayoutSizes.shellRailX} z-20`}>
        <div className={`flex items-center justify-between ${LayoutSizes.topHeader}`}>
          <div onClick={scrollToTop} className="cursor-pointer">
            <ZceneLogo className="h-8 w-auto text-primary" />
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={scrollToSupport}
              className="!h-9"
            >
              Merch & Support
            </Button>
            <div className="relative">
              <button 
                onClick={() => setIsProfileOpen(!isProfileOpen)}
                className="group relative flex items-center justify-center transition-all hover:opacity-90 rounded-full before:absolute before:inset-[-4px] before:content-['']"
                aria-label="Open profile menu"
              >
                {user ? (
                  user.photoURL ? (
                    <img 
                      src={user.photoURL} 
                      alt={user.displayName || 'User'} 
                      className="w-9 h-9 rounded-full border border-primary/50 hover:scale-110 transition-transform"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-zinc-800 border border-primary/50 flex items-center justify-center text-[10px] font-bold text-primary hover:scale-110 transition-transform">
                      {user.displayName?.charAt(0) || user.email?.charAt(0) || 'U'}
                    </div>
                  )
                ) : (
                  <div className="w-9 h-9 rounded-full bg-zinc-800 border border-zinc-700 hover:border-primary/50 flex items-center justify-center text-zinc-400 hover:text-primary hover:scale-110 transition-all">
                    <span className="material-symbols-outlined !text-[18px]">account_circle</span>
                  </div>
                )}
                {user && (
                  <div className="absolute -bottom-1 -right-1 bg-green-500 w-2.5 h-2.5 rounded-full border-2 border-background-dark"></div>
                )}
              </button>

              <AnimatePresence>
                {isProfileOpen && (
                  <>
                    <div 
                      className="fixed inset-0 z-10" 
                      onClick={() => setIsProfileOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      data-testid="homepage-profile-dropdown"
                      className="absolute right-0 mt-2 w-60 z-20 overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5 shadow-black text-left font-display antialiased"
                    >
                      {user ? (
                        <div className="px-3.5 py-2.5 border-b border-white/5">
                          <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500 font-bold mb-1">Authenticated Account</p>
                          <p className="text-sm font-medium text-zinc-200 truncate">{user.email}</p>
                        </div>
                      ) : (
                        <div className="px-3.5 py-2.5 border-b border-white/5">
                          <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500 font-bold mb-1">Guest Account</p>
                          <p className="text-sm font-medium text-zinc-400 truncate">Not Signed In</p>
                        </div>
                      )}

                      {!user && onLogin && (
                        <div className="p-1 border-b border-white/5">
                          <button
                            onClick={() => {
                              setIsProfileOpen(false);
                              onLogin(() => {
                                onNavigate(hasExistingGraph ? View.Dashboard : View.Graph);
                              });
                            }}
                            className="w-full bg-white text-brand-black rounded-xl px-4 py-2.5 flex items-center justify-center gap-2 transition-all hover:opacity-90 active:scale-95 text-sm font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <span className="material-symbols-outlined !text-[16px] text-black font-bold shrink-0">login</span>
                            Sign In with Google
                          </button>
                        </div>
                      )}

                      {/* Group 1: Wallet & Workspace */}
                      {user && (
                        <>
                          <div className="p-0.5 space-y-0.5">
                            <button
                              onClick={() => { setIsProfileOpen(false); onNavigate(View.Analytics); }}
                              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                            >
                              <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">monitoring</span>
                              Discovery Ledger
                            </button>
                          </div>
                          <div className="border-t border-zinc-800/80 my-1" />
                        </>
                      )}

                      {/* Group 2: Preferences */}
                      {user && (
                        <>
                          <div className="p-0.5 space-y-0.5">
                            <button
                              onClick={() => {
                                setIsProfileOpen(false);
                                if (onRestartWalkthrough) {
                                  onRestartWalkthrough();
                                } else {
                                  try {
                                    localStorage.removeItem('zcene_onboarding_progress');
                                  } catch (e) {
                                    console.error(e);
                                  }
                                }
                              }}
                              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                            >
                              <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">restart_alt</span>
                              Restart Walkthrough
                            </button>
                          </div>
                          <div className="border-t border-zinc-800/80 my-1" />
                        </>
                      )}

                      {/* Group 3: Resources & Legal */}
                      <div className="p-0.5 space-y-0.5">
                        <button
                          onClick={() => { setIsProfileOpen(false); onNavigate(View.Help); }}
                          className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                        >
                          <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">help</span>
                          Help
                        </button>

                        <button
                          data-testid="homepage-profile-terms-btn"
                          onClick={() => { setIsProfileOpen(false); onNavigate(View.Terms); }}
                          className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                        >
                          <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">policy</span>
                          Terms &amp; Privacy
                        </button>

                        {isAdmin && (
                          <>
                            <button
                              onClick={() => { setIsProfileOpen(false); onNavigate(View.Engine); }}
                              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                            >
                              <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">settings_input_component</span>
                              Engine
                            </button>
                            <button
                              onClick={() => { setIsProfileOpen(false); onNavigate(View.StyleGuide); }}
                              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                            >
                              <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">grid_view</span>
                              Design System
                            </button>
                          </>
                        )}

                        <button
                          onClick={() => {
                            setIsProfileOpen(false);
                            window.open(ZCENE_INSTAGRAM_URL, '_blank');
                          }}
                          className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                        >
                          <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">camera_alt</span>
                          Instagram
                          <span className="material-symbols-outlined !text-[12px] ml-auto opacity-40 shrink-0">open_in_new</span>
                        </button>
                      </div>

                      {/* Group 4: Session & Account */}
                      {user && (
                        <>
                          <div className="border-t border-zinc-800/80 my-1" />
                          <div className="p-0.5 space-y-0.5">
                            <button
                              onClick={() => { setIsProfileOpen(false); onLogout(); }}
                              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                            >
                              <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">logout</span>
                              Sign Out
                            </button>
                          </div>
                        </>
                      )}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="z-10 relative">
        {/* Hero Section */}
        <section className="flex items-center justify-center min-h-screen text-center relative">
            <div className="container mx-auto px-4 py-32 sm:px-6 lg:px-8">
                <div className="w-full max-w-4xl mx-auto space-y-8">
                    <h1 className="text-4xl sm:text-5xl md:text-7xl font-medium tracking-tighter text-white">
                        <span className="whitespace-nowrap">Be the Author of Your</span><br />
                        <span className="text-primary whitespace-nowrap">Own Music Discovery</span>
                    </h1>
                    <h2 className="text-xl md:text-2xl text-zinc-400 max-w-3xl mx-auto">
                        Zcene lets you explore music through an interactive <span className="text-white">visual connections map</span>, revealing deep relationships across genres, labels, scenes and eras.
                    </h2>
                    <div className="flex flex-col items-center gap-4">
                        <button
                          onClick={() => {
                            if (!user) {
                              onLogin(() => {
                                onNavigate(hasExistingGraph ? View.Dashboard : View.Graph);
                              });
                            } else {
                              onNavigate(hasExistingGraph ? View.Dashboard : View.Graph);
                            }
                          }}
                          className="cta-button rounded-xl bg-white px-8 py-4 text-base sm:text-lg font-medium text-brand-black transition-all hover:scale-105 hover:opacity-90 shadow-white/20 active:scale-95"
                        >
                          {hasExistingGraph ? 'Resume Your Zcene' : 'Create Your Zcene'}
                        </button>
                        <p className="text-base text-zinc-400">Independent, ad-free music discovery. Pay-as-you-go token curation & 0T shared viewing.</p>
                        {!user && <p className="text-xs text-zinc-600 font-normal mt-1">We collect your email address via Google Sign-In to manage your account.</p>}
                    </div>
                </div>
            </div>

            {/* Scroll Indicator */}
            <motion.div 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ 
                    duration: 1.5, 
                    repeat: Infinity, 
                    repeatType: "reverse",
                    ease: "easeInOut"
                }}
                className="absolute bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 text-zinc-400 opacity-70"
            >
                <span className="text-[9px] font-bold uppercase tracking-[0.3em] ml-[0.3em]">Scroll</span>
                <span className="material-symbols-outlined !text-[20px]">expand_more</span>
            </motion.div>
        </section>

        {/* Feature: Roots (Zinc 900) */}
        <section id="roots" className="py-24 sm:py-32 bg-zinc-900/50 border-y border-zinc-800/50">
            <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="max-w-3xl mx-auto text-center space-y-8">
                    <h2 className="text-4xl sm:text-6xl font-medium text-white tracking-tighter uppercase">Roots</h2>
                    <h3 className="text-zinc-400 text-lg max-w-2xl mx-auto leading-relaxed">
                        Define the genesis of your taste. Start with your <span className="text-white font-medium">favorite root artists</span>, select from your personal library, or build <span className="text-white font-medium">Multi-Scene boards (up to 5 scenes)</span> to anchor the exploration engine.
                    </h3>
                </div>
                <div 
                    onClick={handleVisualInteraction}
                    className="mt-16 w-full max-w-4xl mx-auto flex flex-col items-center cursor-default pointer-events-auto"
                >
                    <ArtistFeatureVisual />
                </div>
            </div>
        </section>

        {/* Feature: Connections (Background Dark) */}
        <section id="features" className="py-24 sm:py-32 bg-background-dark">
            <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="max-w-3xl mx-auto text-center space-y-12">
                    <div className="space-y-8">
                        <h2 className="text-4xl sm:text-5xl md:text-6xl font-medium text-white tracking-tighter uppercase">Connections</h2>
                        <h3 className="text-zinc-400 text-lg max-w-2xl mx-auto leading-relaxed">
                            Don’t just browse static lists, <span className="text-white font-medium">explore music visually</span> through dynamic relational graphs. <span className="text-white font-medium">You're in control</span>. Toggle root artists, discoveries, record labels, genres, origins, and eras.
                        </h3>
                    </div>
                </div>
                <div 
                    onClick={handleVisualInteraction}
                    className="mt-16 w-full max-w-4xl mx-auto flex flex-col items-center cursor-default pointer-events-auto"
                >
                    <ExampleMusicGraph />
                </div>
            </div>
        </section>

        {/* Feature: Deep Cuts (Zinc 900) */}
        <section className="py-24 sm:py-32 bg-zinc-900/50 border-y border-zinc-800/50">
            <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="max-w-3xl mx-auto text-center space-y-12">
                    <div className="space-y-8">
                        <h2 className="text-4xl sm:text-6xl font-medium text-white tracking-tighter uppercase">Deep Cuts</h2>
                        <h3 className="text-zinc-400 text-lg max-w-2xl mx-auto leading-relaxed">
                            Dig deeper into the artists you love, explore <span className="text-white font-medium">editorial insights, Gravity and Markers</span>, release artwork, and <span className="text-white font-medium">Discography</span> audio previews. This is how you <span className="text-white font-medium">curate</span> your next musical obsession.
                        </h3>
                    </div>
                </div>
                <div 
                    onClick={handleVisualInteraction}
                    className="mt-16 w-full max-w-4xl mx-auto flex flex-col items-center cursor-default pointer-events-auto"
                >
                    <CollectionIntelligenceVisual />
                </div>
            </div>
        </section>

        {/* Support Section (Background Dark) */}
        <section id="support" className="py-20 sm:py-32 bg-background-dark">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <h2 className="text-3xl sm:text-5xl font-medium text-white tracking-tight mb-4">Official Merchandise & Support</h2>
            <h3 className="text-zinc-400 max-w-xl mx-auto mb-12 text-base">
              Zcene is built <span className="text-white font-medium">independently and 100% ad-free</span>. Order an exclusive made-to-order T-shirt or fuel the server engine directly.
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto text-left">
                {/* Left Card: Buy Me a Coffee (Tip Jar & Order Settlement) */}
                <div className="bg-zinc-900/50 border border-zinc-800 p-8 space-y-8 flex flex-col rounded-none">
                    <div className="flex-grow space-y-4">
                        <div className="flex items-center gap-2">
                            <Pill tone="primary" variant="outlined" size="sm">
                                Settlement & Tip Jar
                            </Pill>
                        </div>
                        <h4 className="text-2xl font-bold text-white uppercase tracking-tight">Buy Me a Coffee</h4>
                        <p className="text-zinc-400 text-base leading-relaxed">
                            Settle payment for your confirmed T-shirt order, or drop a tip to help fund server compute and continuous development.
                        </p>
                    </div>
                    <a
                      href={ZCENE_BUYMEACOFFEE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-shrink-0 self-start hover:scale-105 transition-transform"
                    >
                      <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" className="h-14 w-auto" />
                    </a>
                </div>

                {/* Right Card: T-shirt (Ad-Hoc Order Flow) */}
                <div id="merch" className="relative bg-zinc-900/50 border-2 border-primary p-8 space-y-8 flex flex-col rounded-none shadow-primary/5">
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-brand-black px-4 py-1 rounded-none text-[10px] font-black tracking-[0.2em] uppercase">
                        MADE TO ORDER
                    </div>
                    <div className="flex-grow space-y-4">
                        <h4 className="text-2xl font-bold text-white uppercase tracking-tight">Order Official T-Shirt</h4>
                        <p className="text-zinc-400 text-base leading-relaxed">
                            Represent the community with exclusive, high-quality Black & White Zcene T-shirts, made to order.
                        </p>
                        <div className="text-xs text-zinc-400 space-y-2 bg-zinc-950/70 p-4 border border-zinc-800/80">
                            <p className="font-semibold text-zinc-300 uppercase tracking-wider text-[10px]">How to Order:</p>
                            <ol className="list-decimal list-inside space-y-1.5 text-zinc-400 leading-relaxed">
                                <li>Contact us with your size (S-XXL), color (Black/White), and delivery location.</li>
                                <li>Once confirmed, settle payment via Buy Me a Coffee.</li>
                            </ol>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <a
                          href={ZCENE_TSHIRT_MAILTO}
                          className="inline-flex items-center gap-2 rounded-xl bg-white h-9 px-5 text-sm font-medium text-brand-black hover:opacity-90 transition-all active:scale-95 shadow-white/20 whitespace-nowrap relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none"
                        >
                          <span className="material-symbols-outlined !text-[18px]">mail</span>
                          Email Order Inquiry
                        </a>
                        <a
                          href={ZCENE_INSTAGRAM_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 h-9 px-5 text-sm font-medium text-white hover:bg-zinc-700 transition-all active:scale-95 whitespace-nowrap relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none"
                        >
                          <InstagramIcon className="w-4 h-4 text-white" />
                          Order via Instagram
                        </a>
                    </div>
                </div>
            </div>

            <div className="mt-20 border-t border-zinc-700/50 pt-12">
                <div className="text-zinc-500 text-xs text-center">
                    <div 
                        className="mx-auto flex justify-center items-center lg:hidden cursor-pointer" 
                        style={{ minHeight: '66px' }}
                        onClickCapture={(e) => {
                            e.preventDefault();
                            onNavigate(View.Home);
                            const supportEl = document.getElementById('support');
                            if (supportEl) {
                                supportEl.scrollIntoView({ behavior: 'smooth' });
                            }
                        }}
                    >
                        <a
                            href="#merch"
                            className="inline-block overflow-hidden rounded-lg hover:opacity-95 transition-opacity"
                            style={{ width: '320px', height: '50px' }}
                        >
                            <img
                                src="https://storage.googleapis.com/zcene-prod-assets/Zcene%20App%20Mobile%20(slim).png"
                                alt="Support Zcene"
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                            />
                        </a>
                    </div>
                    <div 
                        className="hidden mx-auto lg:flex justify-center items-center cursor-pointer" 
                        style={{ minHeight: '90px' }}
                        onClickCapture={(e) => {
                            e.preventDefault();
                            onNavigate(View.Home);
                            const supportEl = document.getElementById('support');
                            if (supportEl) {
                                supportEl.scrollIntoView({ behavior: 'smooth' });
                            }
                        }}
                    >
                        <a
                            href="#merch"
                            className="inline-block overflow-hidden rounded-lg hover:opacity-95 transition-opacity"
                            style={{ width: '728px', height: '90px' }}
                        >
                            <img
                                src="https://storage.googleapis.com/zcene-prod-assets/Zcene%20App%20Desktop.png"
                                alt="Support Zcene"
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                            />
                        </a>
                    </div>
                </div>
            </div>

          </div>
        </section>

        {/* Final CTA */}
        <section className="py-20 sm:py-32 bg-primary">
             <div className="container mx-auto px-4 sm:px-6 lg:px-8">
                <div className="text-brand-black text-center space-y-6">
                    <h2 className="text-3xl sm:text-5xl font-medium tracking-tight">Ready to See Music Differently?</h2>
                    <h3 className="text-base text-black/70 max-w-xl mx-auto">
                        Experience a <span className="font-bold text-brand-black">more immersive</span> way to discover music. Start exploring your Zcene now.
                    </h3>
                    <button
                        onClick={() => {
                          if (!user) {
                            onLogin(() => {
                              onNavigate(hasExistingGraph ? View.Dashboard : View.Graph);
                            });
                          } else {
                            onNavigate(hasExistingGraph ? View.Dashboard : View.Graph);
                          }
                        }}
                        className="cta-button rounded-xl bg-brand-black px-8 py-4 text-base sm:text-lg font-medium text-white transition-all hover:scale-105 hover:bg-neutral-800 inline-block active:scale-95"
                    >
                        {hasExistingGraph ? 'Resume Your Zcene' : 'Create Your Zcene'}
                    </button>
                    {!user && <p className="text-xs text-black/50 font-normal">We collect your email address via Google Sign-In to manage your account.</p>}
                </div>
             </div>
        </section>
      </main>
      
      {/* Footer */}
      <GlobalFooter 
        onNavigate={onNavigate} 
        isAdmin={isAdmin} 
        showShare={true} 
        currentView={View.Home} 
      />
    </div>
  );
};

export default HomePage;
