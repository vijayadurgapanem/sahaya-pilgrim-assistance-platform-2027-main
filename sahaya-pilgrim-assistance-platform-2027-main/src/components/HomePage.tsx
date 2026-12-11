import React, { useState } from 'react';
import {
  Accessibility,
  ArrowRight,
  CalendarCheck,
  HeartHandshake,
  MapPin,
  PhoneCall,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react';
import { useSahaya } from '../context/SahayaContext';
import { ASSISTANCE_IMAGE, HERO_GHAT_IMAGE } from '../data/defaultData';

export type PublicPage =
  | 'home'
  | 'book'
  | 'track'
  | 'ghats'
  | 'safety'
  | 'ivr'
  | 'staff';

interface HomePageProps {
  onNavigate: (page: PublicPage, anchor?: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const { t } = useSahaya();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [assistImgFailed, setAssistImgFailed] = useState(false);

  // Stage 5: Exactly 5 clear, essential public actions — no operational tables or duplicate staff login cards
  const primaryActions: Array<{
    id: string;
    number: string;
    title: string;
    description: string;
    icon: React.ReactNode;
    target: PublicPage;
    anchor?: string;
    accent: string;
  }> = [
    {
      id: 'book',
      number: '01',
      title: t.actions.bookAssistance,
      description: t.actions.bookAssistanceDesc,
      icon: <CalendarCheck className="w-6 h-6" />,
      target: 'book',
      accent: 'text-[#0F2B46]',
    },
    {
      id: 'track',
      number: '02',
      title: t.actions.trackBooking,
      description: t.actions.trackBookingDesc,
      icon: <SearchCheck className="w-6 h-6" />,
      target: 'track',
      accent: 'text-[#0D6E6E]',
    },
    {
      id: 'ghats',
      number: '03',
      title: t.home.ghatInfoTitle,
      description: t.home.ghatInfoDesc,
      icon: <MapPin className="w-6 h-6" />,
      target: 'ghats',
      accent: 'text-[#15803D]',
    },
    {
      id: 'ivr',
      number: '04',
      title: t.home.voiceKeypadTitle,
      description: t.home.voiceKeypadDesc,
      icon: <PhoneCall className="w-6 h-6" />,
      target: 'ivr',
      accent: 'text-[#0D6E6E]',
    },
    {
      id: 'safety',
      number: '05',
      title: t.home.safetyEmergencyTitle,
      description: t.home.safetyEmergencyDesc,
      icon: <ShieldCheck className="w-6 h-6" />,
      target: 'safety',
      accent: 'text-[#B91C1C]',
    },
  ];

  return (
    <div className="space-y-12 pb-14">
      {/* Calm, Elder-Friendly Hero Section */}
      <section className="bg-white border-b border-[#D8E2EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-sm font-semibold text-[#0D6E6E] tracking-wide">
                  {t.eventSubtitle} · {t.fullTitle}
                </p>
                <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold text-[#0F2B46] leading-[1.18] tracking-tight">
                  {t.heroHeadline}
                </h1>
                <p className="text-lg text-[#334E68] leading-relaxed max-w-2xl">
                  {t.heroIntro}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('book')}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-4 min-h-[54px] rounded-lg bg-[#0F2B46] text-white text-base font-semibold hover:bg-[#173D63] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CalendarCheck className="w-5 h-5 shrink-0" />
                  <span>{t.actions.bookAssistance}</span>
                  <ArrowRight className="w-5 h-5 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('ivr')}
                  className="inline-flex items-center justify-center gap-2.5 px-6 py-4 min-h-[54px] rounded-lg bg-white text-[#0F2B46] border-2 border-[#0F2B46] text-base font-semibold hover:bg-[#F0F4F8] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <PhoneCall className="w-5 h-5 shrink-0" />
                  <span>{t.home.voiceKeypadTitle}</span>
                </button>
              </div>

              <div className="pt-4 border-t border-[#E6EDF3] flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#486581]">
                <span>{t.home.heroHighlights[0]}</span>
                <span aria-hidden="true">·</span>
                <span>{t.home.heroHighlights[1]}</span>
                <span aria-hidden="true">·</span>
                <span>{t.home.heroHighlights[2]}</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              {!heroImgFailed ? (
                <div className="relative h-72 sm:h-96 lg:h-full min-h-[300px] rounded-xl overflow-hidden border border-[#D8E2EC] bg-[#E8EFF5]">
                  <img
                    src={HERO_GHAT_IMAGE}
                    alt={t.home.heroCaption}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0F2438]/85 via-[#0F2438]/40 to-transparent p-5">
                    <p className="text-sm font-semibold text-white">
                      {t.home.heroCaption}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="h-full min-h-[300px] rounded-xl border border-[#D8E2EC] bg-[#EEF4F8] flex flex-col items-center justify-center p-8 text-center">
                  <Accessibility className="w-12 h-12 text-[#0D6E6E] mb-3" />
                  <p className="text-lg font-bold text-[#0F2B46]">
                    {t.eventSubtitle}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Five Essential Public Actions */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2B46]">
            {t.home.sectionHeading}
          </h2>
          <p className="mt-1.5 text-base text-[#486581]">
            {t.home.sectionSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {primaryActions.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.target, item.anchor)}
              className="group text-left bg-white border border-[#D8E2EC] hover:border-[#0D6E6E] rounded-xl p-6 transition-colors flex flex-col justify-between min-h-[180px] cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className={`${item.accent}`} aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="font-mono text-sm font-semibold text-[#627D98] tabular-nums">
                    {item.number}
                  </span>
                </div>
                <h3 className="text-xl font-bold text-[#0F2B46] group-hover:text-[#0D6E6E] transition-colors">
                  {item.title}
                </h3>
                <p className="mt-2 text-base text-[#486581] leading-relaxed">
                  {item.description}
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D6E6E]">
                <span>{t.home.openLabel}</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Dignified Pilgrimage Support Note */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row gap-6 items-center">
          {!assistImgFailed ? (
            <img
              src={ASSISTANCE_IMAGE}
              alt={t.home.careTitle}
              referrerPolicy="no-referrer"
              onError={() => setAssistImgFailed(true)}
              className="w-full sm:w-64 h-48 object-cover rounded-lg border border-[#D8E2EC] shrink-0"
            />
          ) : (
            <div className="w-full sm:w-64 h-48 rounded-lg bg-[#EEF4F8] flex items-center justify-center shrink-0">
              <HeartHandshake className="w-10 h-10 text-[#0D6E6E]" />
            </div>
          )}
          <div className="space-y-2.5 max-w-3xl">
            <p className="text-sm font-semibold text-[#15803D]">
              {t.home.careEyebrow}
            </p>
            <h3 className="text-2xl font-bold text-[#0F2B46]">
              {t.home.careTitle}
            </h3>
            <p className="text-base text-[#486581] leading-relaxed">
              {t.home.careBody}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
