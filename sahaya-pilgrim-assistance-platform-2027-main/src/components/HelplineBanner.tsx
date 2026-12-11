import React from 'react';
import { PhoneCall, ShieldAlert } from 'lucide-react';
import { useSahaya } from '../context/SahayaContext';

interface HelplineBannerProps {
  compact?: boolean;
}

export const HelplineBanner: React.FC<HelplineBannerProps> = ({
  compact = false,
}) => {
  const { eventSettings, t } = useSahaya();
  const hasVerifiedHelpline =
    Boolean(eventSettings.helplineVerified) &&
    Boolean(eventSettings.helplineNumber?.trim());

  const cleanTel = (eventSettings.helplineNumber || '').replace(/[^\d+]/g, '');

  return (
    <section
      aria-label={t.helpline.label}
      className={`bg-[#EEF4F8] border-b border-[#D8E2EC] ${compact ? 'py-2' : 'py-2.5'}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start sm:items-center gap-2.5">
          {hasVerifiedHelpline ? (
            <PhoneCall
              className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5 sm:mt-0"
              aria-hidden="true"
            />
          ) : (
            <ShieldAlert
              className="w-5 h-5 text-[#0D6E6E] shrink-0 mt-0.5 sm:mt-0"
              aria-hidden="true"
            />
          )}
          <div className="text-sm sm:text-base text-[#0F2B46]">
            <span className="font-bold">{t.helpline.label} </span>
            {hasVerifiedHelpline ? (
              <span className="text-[#334E68]">
                {t.helpline.verifiedDesk}
                {eventSettings.helplineAuthorityNote
                  ? ` (${eventSettings.helplineAuthorityNote})`
                  : ''}
              </span>
            ) : (
              <span className="text-[#334E68]">
                {t.helpline.placeholderNotice}
              </span>
            )}
          </div>
        </div>

        {hasVerifiedHelpline && (
          <a
            href={`tel:${cleanTel}`}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#15803D] text-white font-mono text-base font-bold hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
          >
            <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {t.helpline.callPrefix} {eventSettings.helplineNumber}
            </span>
          </a>
        )}
      </div>
    </section>
  );
};
