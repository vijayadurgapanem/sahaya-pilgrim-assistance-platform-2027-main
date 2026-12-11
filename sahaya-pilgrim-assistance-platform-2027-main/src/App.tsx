/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Globe, Menu, X } from 'lucide-react';
import { BookingTrackerPage } from './components/BookingTrackerPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GhatInfoSafetyPage } from './components/GhatInfoSafetyPage';
import { HelplineBanner } from './components/HelplineBanner';
import { HomePage, type PublicPage } from './components/HomePage';
import { IvrKeypadSimulator } from './components/IvrKeypadSimulator';
import { PilgrimBookingPortal } from './components/PilgrimBookingPortal';
import { StaffPortalShell } from './components/StaffPortalShell';
import { SahayaProvider, useSahaya } from './context/SahayaContext';
import type { LanguageCode } from './types/sahaya';

const SahayaAppShell: React.FC = () => {
  const { t, language, setLanguage, user, effectiveRole, firestoreWarning } =
    useSahaya();
  const [page, setPage] = useState<PublicPage>('home');
  const [safetyAnchor, setSafetyAnchor] = useState<
    'facilities' | 'conditions' | 'precautions' | 'emergency'
  >('facilities');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigate = (nextPage: PublicPage, anchor?: string) => {
    setPage(nextPage);
    if (nextPage === 'safety') {
      setSafetyAnchor(
        anchor === 'emergency-info' ? 'emergency' : 'precautions'
      );
    } else if (nextPage === 'ghats') {
      setSafetyAnchor('facilities');
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: Array<{ id: PublicPage; label: string }> = [
    { id: 'home', label: t.nav.home },
    { id: 'book', label: t.nav.book },
    { id: 'track', label: t.nav.track },
    { id: 'ghats', label: t.nav.ghats },
    { id: 'ivr', label: t.nav.ivr },
    { id: 'safety', label: t.nav.safety },
  ];

  const langs: Array<{ code: LanguageCode; label: string }> = [
    { code: 'en', label: 'EN' },
    { code: 'te', label: 'తెలుగు' },
    { code: 'hi', label: 'हिन्दी' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9FB] text-[#0F2438]">
      {/* Single Clean Top Header (Brand + Nav + Language Switcher + Single Staff Login) */}
      <header className="sticky top-0 z-40 bg-white border-b border-[#D8E2EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="text-xl font-bold tracking-tight text-[#0F2B46] whitespace-nowrap shrink-0 cursor-pointer"
          >
            SAHAYA
          </button>

          {/* Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden xl:flex items-center gap-5 text-sm font-semibold text-[#334E68]"
          >
            {navItems.map((item) => {
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#0D6E6E] text-[#0F2B46]'
                      : 'border-transparent hover:text-[#0F2B46] hover:border-[#BCCCDC]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Language Switcher + Single Staff Login Entry + Mobile Menu */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Choose language"
              className="hidden sm:flex items-center gap-1 bg-[#F4F7FA] p-1 rounded-lg border border-[#D8E2EC]"
            >
              <Globe
                className="w-3.5 h-3.5 text-[#0D6E6E] ml-1.5 mr-0.5 shrink-0"
                aria-hidden="true"
              />
              {langs.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setLanguage(l.code)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    language === l.code
                      ? 'bg-[#0F2B46] text-white'
                      : 'text-[#334E68] hover:text-[#0F2B46]'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => navigate('staff')}
              className={`px-4 py-2 min-h-[40px] rounded-lg text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                page === 'staff'
                  ? 'bg-[#0D6E6E] text-white'
                  : 'bg-[#0F2B46] text-white hover:bg-[#173D63]'
              }`}
            >
              {user && effectiveRole !== 'unassigned'
                ? t.nav.staffPortal
                : t.nav.staffLogin}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="xl:hidden p-2 rounded-lg border border-[#D8E2EC] text-[#0F2B46] cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="xl:hidden border-t border-[#E6EDF3] bg-white px-4 py-3 space-y-2"
          >
            <div className="sm:hidden flex items-center gap-1.5 pb-2 border-b border-[#E6EDF3]">
              <Globe className="w-4 h-4 text-[#0D6E6E] mr-1" aria-hidden="true" />
              {langs.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setLanguage(l.code)}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                    language === l.code
                      ? 'bg-[#0F2B46] text-white'
                      : 'bg-[#F4F7FA] text-[#334E68] border border-[#CBD5E1]'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <div className="space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full text-left px-4 py-3 rounded-lg text-base font-semibold cursor-pointer ${
                    page === item.id
                      ? 'bg-[#EEF8F7] text-[#0F2B46]'
                      : 'text-[#334E68] hover:bg-[#F4F7FA]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </nav>
        )}
      </header>

      {/* Persistent Official Helpline Banner across all public & staff views */}
      <HelplineBanner />

      {firestoreWarning && (
        <div className="bg-[#FFFBEB] border-b border-[#F59E0B]/40 px-4 py-2 text-center text-sm font-medium text-[#92400E]">
          {firestoreWarning}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {page === 'home' && <HomePage onNavigate={navigate} />}
        {page === 'book' && <PilgrimBookingPortal />}
        {page === 'track' && <BookingTrackerPage />}
        {(page === 'ghats' || page === 'safety') && (
          <GhatInfoSafetyPage initialSection={safetyAnchor} />
        )}
        {page === 'ivr' && <IvrKeypadSimulator />}
        {page === 'staff' && <StaffPortalShell />}
      </main>

      {/* Quiet Public-Service Footer (no duplicate Staff Login) */}
      <footer className="bg-white border-t border-[#D8E2EC] mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1">
            <p className="text-base font-bold text-[#0F2B46]">
              {t.brandName} — {t.fullTitle}
            </p>
            <p className="text-sm text-[#486581]">
              {t.eventSubtitle} · {t.footer.tagline}
            </p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-[#334E68]">
            <button
              type="button"
              onClick={() => navigate('book')}
              className="hover:text-[#0D6E6E] cursor-pointer"
            >
              {t.nav.book}
            </button>
            <button
              type="button"
              onClick={() => navigate('track')}
              className="hover:text-[#0D6E6E] cursor-pointer"
            >
              {t.nav.track}
            </button>
            <button
              type="button"
              onClick={() => navigate('ghats')}
              className="hover:text-[#0D6E6E] cursor-pointer"
            >
              {t.nav.ghats}
            </button>
            <button
              type="button"
              onClick={() => navigate('ivr')}
              className="hover:text-[#0D6E6E] cursor-pointer"
            >
              {t.nav.ivr}
            </button>
            <button
              type="button"
              onClick={() => navigate('safety')}
              className="hover:text-[#0D6E6E] cursor-pointer"
            >
              {t.nav.safety}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <SahayaProvider>
        <SahayaAppShell />
      </SahayaProvider>
    </ErrorBoundary>
  );
}
