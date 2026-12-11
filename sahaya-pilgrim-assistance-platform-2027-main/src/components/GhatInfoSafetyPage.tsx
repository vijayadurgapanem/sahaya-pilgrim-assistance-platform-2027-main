import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  Info,
  MapPin,
  ShieldCheck,
  Siren,
  Waves,
} from 'lucide-react';
import { useSahaya } from '../context/SahayaContext';
import { GhatStatusLabel } from './StatusIndicator';

interface GhatInfoSafetyPageProps {
  initialSection?: 'facilities' | 'conditions' | 'precautions' | 'emergency';
}

export const GhatInfoSafetyPage: React.FC<GhatInfoSafetyPageProps> = ({
  initialSection = 'facilities',
}) => {
  const { t, ghats, advisories, language } = useSahaya();
  const [selectedGhatId, setSelectedGhatId] = useState<string>(
    ghats[0]?.ghatId || 'ghat-pushkar'
  );

  useEffect(() => {
    if (initialSection === 'emergency') {
      document
        .getElementById('emergency-info')
        ?.scrollIntoView({ behavior: 'smooth' });
    } else if (initialSection === 'precautions') {
      document
        .getElementById('safety-precautions')
        ?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [initialSection]);

  const activeGhat =
    ghats.find((g) => g.ghatId === selectedGhatId) || ghats[0];

  const getLocalizedGhatName = (g: (typeof ghats)[number]) => {
    if (language === 'te') return g.teluguName;
    if (language === 'hi') return g.hindiName;
    return g.name;
  };

  const formatTimestamp = (ts: unknown) => {
    if (!ts) return 'Awaiting live official update';
    if (typeof ts === 'string') return ts;
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
      return (ts as { toDate: () => Date }).toDate().toLocaleString();
    }
    return 'Updated by authorised control room';
  };

  const hasSampleData =
    ghats.some((g) => g.isSampleData) || advisories.some((a) => a.isSampleData);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      {/* Header */}
      <div className="space-y-3">
        <p className="text-sm font-semibold text-[#0D6E6E]">
          {t.eventSubtitle} · Verified Accessibility &amp; Safety Guide
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#0F2B46]">
          {t.ghatSafety.sectionTitle}
        </h1>
        <p className="text-lg text-[#486581] max-w-3xl">
          {t.ghatSafety.sectionSubtitle}
        </p>
      </div>

      {hasSampleData && (
        <div className="p-5 rounded-xl bg-[#FFFBEB] border border-[#F59E0B]/50 flex items-start gap-3.5">
          <Info className="w-6 h-6 text-[#B45309] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-[#92400E]">
              {t.ghatSafety.sampleBannerTitle}
            </h2>
            <p className="text-base text-[#78350F] mt-1 leading-relaxed">
              {t.ghatSafety.sampleBannerBody}
            </p>
          </div>
        </div>
      )}

      {/* A. Accessible Ghat Facilities */}
      <section id="accessible-facilities" className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-[#0F2B46]">
              {t.ghatSafety.facilitiesHeading}
            </h2>
            <p className="text-base text-[#486581] mt-1">
              Select an accessible Ghat below to inspect ramps, handrails, wheelchair stations, toilets, and medical posts.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {ghats.map((g) => (
              <button
                key={g.ghatId}
                type="button"
                onClick={() => setSelectedGhatId(g.ghatId)}
                className={`px-4 py-2.5 min-h-[44px] rounded-lg text-sm font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  selectedGhatId === g.ghatId
                    ? 'bg-[#0F2B46] text-white border-[#0F2B46]'
                    : 'bg-white text-[#334E68] border-[#D8E2EC] hover:border-[#0F2B46]'
                }`}
              >
                {g.name.split('(')[0].trim()}
              </button>
            ))}
          </div>
        </div>

        {activeGhat && (
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E6EDF3]">
              <div>
                <h3 className="text-2xl font-bold text-[#0F2B46]">
                  {getLocalizedGhatName(activeGhat)}
                </h3>
                <p className="text-base text-[#486581] mt-1 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#0D6E6E] shrink-0" />
                  <span>
                    {activeGhat.zoneName} · Reporting Point: {activeGhat.reportingLocation}
                  </span>
                </p>
              </div>
              <GhatStatusLabel status={activeGhat.status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(t.ghatSafety.facilityLabels).map(([key, label]) => {
                const available =
                  activeGhat.facilities[key as keyof typeof activeGhat.facilities];
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between p-4 rounded-lg bg-[#F7F9FB] border border-[#E6EDF3]"
                  >
                    <span className="text-base font-medium text-[#0F2B46]">
                      {label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-sm font-semibold ${
                        available ? 'text-[#15803D]' : 'text-[#627D98]'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{available ? 'Available' : 'Not Listed'}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* B. Water and Crowd Conditions */}
      <section id="water-crowd-conditions" className="space-y-5">
        <div className="flex items-center gap-2.5">
          <Waves className="w-6 h-6 text-[#0D6E6E]" />
          <h2 className="text-2xl font-bold text-[#0F2B46]">
            {t.ghatSafety.conditionsHeading}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {advisories.map((adv) => (
            <article
              key={adv.advisoryId}
              className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E6EDF3]">
                <div>
                  <h3 className="text-lg font-bold text-[#0F2B46]">
                    {adv.ghatName}
                  </h3>
                  {adv.isSampleData && (
                    <p className="text-xs font-bold text-[#B45309] mt-1">
                      SAMPLE DATA — Awaiting Authorised Live Feed
                    </p>
                  )}
                </div>
                <GhatStatusLabel status={adv.status} />
              </div>

              <dl className="space-y-3 text-base">
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Official Water-Level Advisory
                  </dt>
                  <dd className="text-[#0F2B46] mt-0.5">{adv.waterLevelAdvisory}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    River Current Warning
                  </dt>
                  <dd className="text-[#0F2B46] mt-0.5">{adv.riverCurrentWarning}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Restricted Bathing Areas
                  </dt>
                  <dd className="text-[#991B1B] font-medium mt-0.5">
                    {adv.restrictedBathingAreas}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">Crowd Status</dt>
                  <dd className="text-[#0F2B46] mt-0.5">{adv.crowdStatus}</dd>
                </div>
              </dl>

              <div className="pt-3 border-t border-[#E6EDF3] text-xs text-[#627D98] flex flex-wrap justify-between gap-2">
                <span>Source: {adv.sourceAuthority}</span>
                <span className="tabular-nums">
                  Last Updated: {formatTimestamp(adv.updatedAt)}
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* C. Pilgrim Safety Precautions */}
      <section id="safety-precautions" className="space-y-5">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-6 h-6 text-[#15803D]" />
          <h2 className="text-2xl font-bold text-[#0F2B46]">
            {t.ghatSafety.precautionsHeading}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[
            {
              title: t.ghatSafety.beforeVisiting,
              items: t.ghatSafety.beforeList,
            },
            {
              title: t.ghatSafety.atTheGhat,
              items: t.ghatSafety.atGhatList,
            },
            {
              title: t.ghatSafety.forElderly,
              items: t.ghatSafety.elderlyList,
            },
            {
              title: t.ghatSafety.forDifferentlyAbled,
              items: t.ghatSafety.disabledList,
            },
          ].map((group) => (
            <div
              key={group.title}
              className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4"
            >
              <h3 className="text-xl font-bold text-[#0F2B46]">
                {group.title}
              </h3>
              <ul className="space-y-3 text-base text-[#334E68]">
                {group.items.map((line, i) => (
                  <li key={i} className="flex items-start gap-2.5 leading-relaxed">
                    <span className="font-mono text-sm font-bold text-[#0D6E6E] mt-0.5 tabular-nums">
                      {String(i + 1).padStart(2, '0')}.
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* D. Emergency Information */}
      <section id="emergency-info" className="space-y-5">
        <div className="flex items-center gap-2.5">
          <Siren className="w-6 h-6 text-[#B91C1C]" />
          <h2 className="text-2xl font-bold text-[#0F2B46]">
            {t.ghatSafety.emergencyHeading}
          </h2>
        </div>

        <div className="p-5 rounded-xl bg-[#FEF2F2] border border-[#FCA5A5] flex items-start gap-3.5">
          <AlertTriangle className="w-6 h-6 text-[#B91C1C] shrink-0 mt-0.5" />
          <p className="text-base text-[#7F1D1D] leading-relaxed">
            {t.ghatSafety.emergencyDisclaimer}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {ghats.map((g) => (
            <div
              key={g.ghatId}
              className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-3.5"
            >
              <div className="flex items-center gap-2 text-[#0F2B46]">
                <HeartPulse className="w-5 h-5 text-[#B91C1C] shrink-0" />
                <h3 className="text-lg font-bold">{getLocalizedGhatName(g)}</h3>
              </div>
              <dl className="space-y-2.5 text-base">
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Verified Medical Centre
                  </dt>
                  <dd className="text-[#0F2B46] font-medium">
                    {g.emergencyInfo.medicalCentreLocation}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Help Desk Location
                  </dt>
                  <dd className="text-[#0F2B46] font-medium">
                    {g.emergencyInfo.helpDeskLocation}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    First-Aid Station
                  </dt>
                  <dd className="text-[#0F2B46] font-medium">
                    {g.emergencyInfo.firstAidStationLocation}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Emergency Exit
                  </dt>
                  <dd className="text-[#0F2B46] font-medium">
                    {g.emergencyInfo.emergencyExitLocation}
                  </dd>
                </div>
                <div className="pt-2 border-t border-[#E6EDF3]">
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Approved Emergency Contacts
                  </dt>
                  <dd className="text-sm text-[#486581] mt-0.5">
                    {g.emergencyInfo.emergencyContactNotice}
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
