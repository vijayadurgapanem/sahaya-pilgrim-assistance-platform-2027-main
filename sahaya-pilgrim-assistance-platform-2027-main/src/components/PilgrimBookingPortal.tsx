import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Footprints,
  Info,
  MapPin,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useSahaya } from '../context/SahayaContext';
import {
  createCentralBooking,
  type CentralBookingResult,
} from '../services/bookingEngine';
import type {
  BookingRecord,
  CompanionPreference,
  LanguageCode,
  SessionType,
} from '../types/sahaya';
import { QrCodeBox } from './QrCodeBox';
import { BookingStatusLabel, GhatStatusLabel } from './StatusIndicator';

export const PilgrimBookingPortal: React.FC = () => {
  const { t, ghats, eventSettings, language } = useSahaya();

  const bookingMode = 'advance' as const;
  const [pilgrimName, setPilgrimName] = useState('');
  const [mobile, setMobile] = useState('');
  const [age, setAge] = useState('68');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(language);
  const [visitDate, setVisitDate] = useState(eventSettings.startDate);
  const [session, setSession] = useState<SessionType>('morning');
  const [pilgrimsCount, setPilgrimsCount] = useState<number>(1);
  const [mobilityRequirements, setMobilityRequirements] = useState('');
  const [wheelchairRequired, setWheelchairRequired] = useState<boolean>(true);
  const [preferredGhatId, setPreferredGhatId] = useState<string>(
    ghats[0]?.ghatId || ''
  );
  const [companionPreference, setCompanionPreference] =
    useState<CompanionPreference>('family_companion');
  const [companionName, setCompanionName] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [emergencyContactConsent, setEmergencyContactConsent] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [phase, setPhase] = useState<'form' | 'pending' | 'result'>('form');
  const [result, setResult] = useState<CentralBookingResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Stable idempotency key per draft so network retries never create duplicate bookings
  const idempotencyKeyRef = useRef<string>(
    `WEB-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`
  );

  const selectedPreferredGhat = ghats.find((g) => g.ghatId === preferredGhatId);

  useEffect(() => {
    setPreferredLanguage(language);
  }, [language]);


  const handleSubmit = async (
    e?: React.FormEvent,
    allowWaitlistOverride = false
  ) => {
    if (e) e.preventDefault();
    setErrorMsg('');

    if (!pilgrimName.trim()) {
      setErrorMsg('Please enter the full name of the pilgrim.');
      return;
    }
    if (mobile.replace(/\D/g, '').length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (
      !emergencyContactName.trim() ||
      emergencyContactPhone.replace(/\D/g, '').length < 10
    ) {
      setErrorMsg(
        'Please provide an emergency contact name and 10-digit phone number.'
      );
      return;
    }
    if (!emergencyContactConsent) {
      setErrorMsg('Please confirm emergency contact consent before submitting.');
      return;
    }

    setSubmitting(true);
    setPhase('pending');
    try {
      const res = await createCentralBooking(
        {
          bookingType: bookingMode,
          channel: 'web',
          idempotencyKey: idempotencyKeyRef.current,
          pilgrimName,
          mobile,
          age: Number(age) || 65,
          preferredLanguage,
          visitDate,
          session,
          preferredGhatId: preferredGhatId || undefined,
          pilgrimsCount,
          mobilityRequirements:
            mobilityRequirements.trim() || 'Elderly / mobility assistance',
          wheelchairRequired,
          companionPreference,
          companionName:
            companionPreference === 'family_companion' ? companionName : '',
          emergencyContactName,
          emergencyContactPhone,
          emergencyContactConsent,
          allowWaitlist: allowWaitlistOverride,
          demoMode,
        },
        ghats,
        eventSettings
      );
      setResult(res);
      if (res.ok) {
        setPhase('result');
      } else {
        setPhase('form');
        setErrorMsg(res.reason || 'Unable to complete automatic allocation.');
      }
    } catch (err) {
      setPhase('form');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to reach the central allocation service. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    idempotencyKeyRef.current = `WEB-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    setPilgrimName('');
    setMobile('');
    setMobilityRequirements('');
    setCompanionName('');
    setEmergencyContactName('');
    setEmergencyContactPhone('');
    setEmergencyContactConsent(false);
    setResult(null);
    setErrorMsg('');
    setPhase('form');
  };

  const renderConfirmation = (booking: BookingRecord) => {
    const isConfirmed =
      booking.status === 'Ready for Arrival' ||
      booking.status === 'Booking Confirmed' ||
      booking.status === 'Confirmed';

    return (
      <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 sm:p-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E6EDF3]">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              {isConfirmed ? (
                <CheckCircle2 className="w-7 h-7 text-[#15803D]" />
              ) : (
                <Clock className="w-7 h-7 text-[#B45309]" />
              )}
              <h2 className="text-2xl font-bold text-[#0F2B46]">
                {isConfirmed
                  ? booking.isDemo
                    ? 'Confirmed (Demo Mode — Accelerated)'
                    : 'Confirmed — Ready for Arrival'
                  : booking.status === 'Pending Allocation'
                    ? 'Request Reserved — Pending 3-Day Confirmation'
                    : booking.status === 'Waitlisted'
                      ? t.booking.waitlistTitle
                      : 'Staff Review Required (Not Yet Confirmed)'}
              </h2>
            </div>
            <p className="text-base text-[#486581]">{t.booking.savePinNotice}</p>
          </div>
          <BookingStatusLabel status={booking.status} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#F4F7FA] border border-[#D8E2EC] rounded-lg p-5">
              <div>
                <p className="text-xs font-semibold text-[#486581]">
                  {t.booking.bookingIdLabel}
                </p>
                <p className="font-mono text-2xl font-bold text-[#0F2B46] mt-1 tabular-nums">
                  {booking.bookingId}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#486581]">
                  {t.booking.bookingPinLabel}
                </p>
                <p className="font-mono text-2xl font-bold text-[#0D6E6E] mt-1 tabular-nums">
                  {booking.bookingPin}
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-base">
              <div>
                <dt className="text-xs font-semibold text-[#627D98]">
                  Automatically Assigned Ghat
                </dt>
                <dd className="font-semibold text-[#0F2B46] mt-0.5">
                  {booking.ghatName}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#627D98]">
                  Visit Date &amp; Assigned Reporting Window
                </dt>
                <dd className="font-semibold text-[#0F2B46] mt-0.5 tabular-nums">
                  {booking.visitDate} · {booking.arrivalWindow}
                </dd>
                <dd className="text-xs text-[#486581] mt-0.5">
                  30-minute check-in reporting window (not bathing duration).
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold text-[#627D98]">
                  {t.booking.reportingLocationLabel}
                </dt>
                <dd className="font-semibold text-[#0F2B46] mt-0.5">
                  {booking.reportingLocation}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#627D98]">
                  Companion / Assistance Option
                </dt>
                <dd className="font-medium text-[#334E68] mt-0.5">
                  {booking.companionPreference === 'sahaya_volunteer'
                    ? t.booking.volunteerSquad
                    : `${t.booking.familyCompanion}${
                        booking.companionName ? ` (${booking.companionName})` : ''
                      }`}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#627D98]">
                  Wheelchair Allocation Status
                </dt>
                <dd className="font-medium text-[#334E68] mt-0.5">
                  {booking.wheelchairStatus}
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-5 flex flex-col items-center">
            {isConfirmed && booking.qrToken ? (
              <div className="w-full space-y-3 text-center">
                <h3 className="text-base font-bold text-[#0F2B46]">
                  {t.booking.qrPassTitle}
                </h3>
                <QrCodeBox
                  value={booking.qrToken}
                  label={booking.bookingId}
                />
                <p className="text-sm text-[#486581]">
                  Present this QR pass or Booking ID at {booking.reportingLocation}{' '}
                  during your assigned 30-minute arrival window.
                </p>
              </div>
            ) : booking.status === 'Pending Allocation' ? (
              <div className="w-full bg-[#EFF6FF] border border-[#93C5FD] rounded-lg p-5 text-left space-y-2">
                <p className="text-base font-bold text-[#1E3A8A]">
                  3-Day Advance Confirmation Policy
                </p>
                <p className="text-sm text-[#1E40AF] leading-relaxed">
                  Your slot on <strong>{booking.visitDate}</strong> ({booking.arrivalWindow}) at{' '}
                  <strong>{booking.ghatName}</strong> is safely reserved. Final confirmation and your tamper-evident QR pass are issued 3 days prior to your visit after live river-safety and resource revalidation.
                </p>
              </div>
            ) : (
              <div className="w-full bg-[#FFFBEB] border border-[#F59E0B]/40 rounded-lg p-5 text-left space-y-2">
                <p className="text-base font-bold text-[#92400E]">
                  Pending Verification / Waitlist (No QR Pass Yet)
                </p>
                <p className="text-sm text-[#78350F] leading-relaxed">
                  Required Ghat capacity or wheelchair/volunteer resources could
                  not be confirmed immediately. Track your Booking ID and PIN
                  under Track My Booking; a QR pass is issued only after
                  verified resource allocation.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-[#E6EDF3] flex flex-wrap gap-4">
          <button
            type="button"
            onClick={resetForm}
            className="px-6 py-3.5 min-h-[48px] rounded-lg bg-[#0F2B46] text-white font-semibold hover:bg-[#173D63] transition-colors cursor-pointer"
          >
            {t.booking.bookAnother}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-6 py-3.5 min-h-[48px] rounded-lg bg-white text-[#0F2B46] border border-[#BCCCDC] font-semibold hover:bg-[#F4F7FA] transition-colors cursor-pointer"
          >
            Print / Save Confirmation
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-[#0D6E6E]">
          {t.eventSubtitle} · Central Automatic Arrival-Window Allocation
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#0F2B46]">
          {t.booking.title}
        </h1>
        <p className="text-lg text-[#486581]">{t.booking.subtitle}</p>
      </div>

      {/* Public Advance Pre-Booking Notice + Separate Demo Mode Toggle */}
      <div className="p-4 rounded-xl bg-[#EEF8F7] border border-[#0D6E6E]/25 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-base font-bold text-[#0F2B46]">
            <Calendar className="w-5 h-5 text-[#0D6E6E] shrink-0" />
            <span>{t.booking.advanceTab}</span>
          </div>
          <div className="flex items-center gap-2 text-xs sm:text-sm text-[#334E68]">
            <Footprints className="w-4 h-4 text-[#0D6E6E] shrink-0" />
            <span>
              Same-day walk-in assistance is issued only at Ghat Help Desks.
            </span>
          </div>
        </div>
        <div className="pt-2 border-t border-[#0D6E6E]/15 flex flex-wrap items-center justify-between gap-2 text-xs text-[#334E68]">
          <span>
            <strong>3-Day Confirmation Policy:</strong> Bookings made more than 3 days early reserve capacity now and issue a signed QR pass 3 days before the visit date.
          </span>
          <label className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-white border border-slate-300 font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={demoMode}
              onChange={(e) => setDemoMode(e.target.checked)}
              className="w-4 h-4 accent-purple-700"
            />
            <span>Demo Mode (Immediate Signed QR — Tagged as Demo)</span>
          </label>
        </div>
      </div>

      {phase === 'pending' && (
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-8 text-center space-y-4">
          <Clock className="w-10 h-10 text-[#0D6E6E] mx-auto" />
          <h2 className="text-2xl font-bold text-[#0F2B46]">
            Request Submitted — Pending Allocation
          </h2>
          <p className="text-base text-[#486581] max-w-xl mx-auto">
            Checking Ghat safety status, live window occupancy, wheelchair pool,
            and volunteer availability to automatically assign your safest
            30-minute arrival window.
          </p>
        </div>
      )}

      {phase === 'result' && result?.booking && renderConfirmation(result.booking)}

      {phase === 'form' && (
        <form
          onSubmit={(e) => handleSubmit(e, false)}
          className="bg-white border border-[#D8E2EC] rounded-xl p-6 sm:p-8 space-y-8"
        >
          <div className="flex items-start gap-3 p-4 rounded-lg bg-[#F4F7FA] border border-[#D8E2EC]">
            <Info className="w-5 h-5 text-[#0D6E6E] shrink-0 mt-0.5" />
            <div className="text-base text-[#334E68] space-y-1">
              <p>{t.booking.advanceNote}</p>
              <p className="text-sm text-[#486581]">
                <strong>Automatic Arrival-Window Assignment:</strong> Select only
                your visit date and Morning/Afternoon session. SAHAYA
                automatically assigns an accessible Ghat and 30-minute reporting
                window based on safety, wheelchair/volunteer availability, and
                crowd balance.
              </p>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-5 rounded-lg bg-[#FEF2F2] border border-[#FCA5A5] space-y-4"
            >
              <div className="flex items-start gap-3 text-[#991B1B]">
                <AlertCircle className="w-6 h-6 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-base">
                    Allocation or Validation Notice
                  </p>
                  <p className="text-base mt-1">{errorMsg}</p>
                </div>
              </div>
              {result?.capacityUnavailable && (
                <div className="pt-2 space-y-3">
                  <p className="text-sm font-semibold text-[#7F1D1D]">
                    Choose an option below—we never issue a false confirmation
                    when capacity or resources are unavailable:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleSubmit(undefined, true)}
                      className="px-4 py-2.5 rounded-lg bg-[#0F2B46] text-white text-sm font-semibold hover:bg-[#173D63] cursor-pointer"
                    >
                      {result.ghatSuspended
                        ? 'Submit Request for Staff Review'
                        : t.booking.joinWaitlist}
                    </button>
                    {result.alternateSession && !result.ghatSuspended && (
                      <button
                        type="button"
                        onClick={() => {
                          setSession(result.alternateSession!);
                          setErrorMsg('');
                        }}
                        className="px-4 py-2.5 rounded-lg bg-white border border-[#0F2B46] text-[#0F2B46] text-sm font-semibold hover:bg-[#F0F4F8] cursor-pointer capitalize"
                      >
                        Switch to {result.alternateSession} Session
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section 1: Pilgrim Details */}
          <div className="space-y-5">
            <h2 className="text-xl font-bold text-[#0F2B46] pb-2 border-b border-[#E6EDF3]">
              1. Pilgrim Details
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="pilgrimName"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.fullName} *
                </label>
                <input
                  id="pilgrimName"
                  type="text"
                  required
                  maxLength={120}
                  value={pilgrimName}
                  onChange={(e) => setPilgrimName(e.target.value)}
                  placeholder="Enter full name"
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46]"
                />
              </div>
              <div>
                <label
                  htmlFor="mobile"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.mobile} *
                </label>
                <input
                  id="mobile"
                  type="tel"
                  required
                  maxLength={15}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46] font-mono tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="age"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.age} *
                </label>
                <input
                  id="age"
                  type="number"
                  required
                  min={1}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46] tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="preferredLanguage"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.preferredLanguage} *
                </label>
                <select
                  id="preferredLanguage"
                  value={preferredLanguage}
                  onChange={(e) =>
                    setPreferredLanguage(e.target.value as LanguageCode)
                  }
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46]"
                >
                  <option value="te">తెలుగు (Telugu)</option>
                  <option value="en">English</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 2: Date, Preferred Session & Optional Ghat Preference (NO manual arrival window!) */}
          <div className="space-y-5">
            <h2 className="text-xl font-bold text-[#0F2B46] pb-2 border-b border-[#E6EDF3]">
              2. Visit Date, Preferred Session &amp; Ghat Preference
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="visitDate"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.visitDate} *
                </label>
                <input
                  id="visitDate"
                  type="date"
                  required
                  min={eventSettings.startDate}
                  max={eventSettings.endDate}
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46] tabular-nums"
                />
                <p className="text-xs text-[#627D98] mt-1 tabular-nums">
                  Event window: {eventSettings.startDate} to {eventSettings.endDate}
                </p>
              </div>

              <div>
                <span className="block text-base font-semibold text-[#0F2B46] mb-1.5">
                  {t.booking.session} *
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setSession('morning')}
                    className={`min-h-[48px] px-3 py-2.5 rounded-lg border-2 text-sm font-bold cursor-pointer ${
                      session === 'morning'
                        ? 'border-[#0F2B46] bg-[#F0F5FA] text-[#0F2B46]'
                        : 'border-[#D8E2EC] text-[#486581]'
                    }`}
                  >
                    Morning (06:00–12:00)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSession('afternoon')}
                    className={`min-h-[48px] px-3 py-2.5 rounded-lg border-2 text-sm font-bold cursor-pointer ${
                      session === 'afternoon'
                        ? 'border-[#0F2B46] bg-[#F0F5FA] text-[#0F2B46]'
                        : 'border-[#D8E2EC] text-[#486581]'
                    }`}
                  >
                    Afternoon (14:00–19:00)
                  </button>
                </div>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="preferredGhatId"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.preferredGhat} (Preference Only — Subject to Safe Availability)
                </label>
                <select
                  id="preferredGhatId"
                  value={preferredGhatId}
                  onChange={(e) => setPreferredGhatId(e.target.value)}
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46]"
                >
                  <option value="">
                    No preference — assign safest &amp; least crowded accessible Ghat
                  </option>
                  {ghats.map((g) => (
                    <option key={g.ghatId} value={g.ghatId}>
                      {g.name} — {g.zoneName} ({g.status})
                    </option>
                  ))}
                </select>
                {selectedPreferredGhat && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#486581]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-4 h-4 text-[#0D6E6E]" />
                      {selectedPreferredGhat.reportingLocation}
                    </span>
                    <GhatStatusLabel status={selectedPreferredGhat.status} />
                  </div>
                )}
                <p className="text-xs text-[#627D98] mt-1.5">
                  Your 30-minute check-in arrival window will be automatically
                  assigned after submission to prevent congestion and guarantee
                  accessible resources.
                </p>
              </div>
            </div>
          </div>

          {/* Section 3: Mobility, Wheelchair & Mutually Exclusive Companion */}
          <div className="space-y-5">
            <h2 className="text-xl font-bold text-[#0F2B46] pb-2 border-b border-[#E6EDF3]">
              3. Accessibility, Wheelchair &amp; Companion Selection
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="pilgrimsCount"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.pilgrimsCount} *
                </label>
                <select
                  id="pilgrimsCount"
                  value={pilgrimsCount}
                  onChange={(e) => setPilgrimsCount(Number(e.target.value))}
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46]"
                >
                  <option value={1}>1 Pilgrim</option>
                  <option value={2}>2 Pilgrims</option>
                  <option value={3}>3 Pilgrims</option>
                  <option value={4}>4 Pilgrims</option>
                </select>
              </div>

              <div>
                <span className="block text-base font-semibold text-[#0F2B46] mb-1.5">
                  {t.booking.wheelchairRequired} *
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setWheelchairRequired(true)}
                    className={`min-h-[48px] px-3 py-2.5 rounded-lg border-2 text-sm font-bold cursor-pointer ${
                      wheelchairRequired
                        ? 'border-[#0D6E6E] bg-[#EEF8F7] text-[#0F2B46]'
                        : 'border-[#D8E2EC] text-[#486581]'
                    }`}
                  >
                    {t.booking.yesWheelchair}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWheelchairRequired(false)}
                    className={`min-h-[48px] px-3 py-2.5 rounded-lg border-2 text-sm font-bold cursor-pointer ${
                      !wheelchairRequired
                        ? 'border-[#0F2B46] bg-[#F0F5FA] text-[#0F2B46]'
                        : 'border-[#D8E2EC] text-[#486581]'
                    }`}
                  >
                    {t.booking.noWheelchair}
                  </button>
                </div>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="mobilityRequirements"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.mobilityRequirements}
                </label>
                <input
                  id="mobilityRequirements"
                  type="text"
                  maxLength={300}
                  value={mobilityRequirements}
                  onChange={(e) => setMobilityRequirements(e.target.value)}
                  placeholder="e.g. Difficulty climbing steps, vision/hearing support, assisted bathing transfer"
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46]"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-base font-bold text-[#0F2B46]">
                  {t.booking.companionTitle} *
                </p>
                <p className="text-sm text-[#486581]">
                  {t.booking.companionExclusiveHint}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label
                  className={`p-5 rounded-xl border-2 cursor-pointer flex items-start gap-3.5 ${
                    companionPreference === 'family_companion'
                      ? 'border-[#0F2B46] bg-[#F4F8FC]'
                      : 'border-[#D8E2EC] bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="companionPreference"
                    value="family_companion"
                    checked={companionPreference === 'family_companion'}
                    onChange={() => setCompanionPreference('family_companion')}
                    className="mt-1 w-5 h-5 accent-[#0F2B46]"
                  />
                  <div>
                    <div className="flex items-center gap-2 font-bold text-base text-[#0F2B46]">
                      <Users className="w-5 h-5 text-[#0F2B46]" />
                      <span>{t.booking.familyCompanion}</span>
                    </div>
                    <p className="text-sm text-[#486581] mt-1">
                      {t.booking.familyCompanionDesc}
                    </p>
                  </div>
                </label>

                <label
                  className={`p-5 rounded-xl border-2 cursor-pointer flex items-start gap-3.5 ${
                    companionPreference === 'sahaya_volunteer'
                      ? 'border-[#0D6E6E] bg-[#EEF8F7]'
                      : 'border-[#D8E2EC] bg-white'
                  }`}
                >
                  <input
                    type="radio"
                    name="companionPreference"
                    value="sahaya_volunteer"
                    checked={companionPreference === 'sahaya_volunteer'}
                    onChange={() => setCompanionPreference('sahaya_volunteer')}
                    className="mt-1 w-5 h-5 accent-[#0D6E6E]"
                  />
                  <div>
                    <div className="flex items-center gap-2 font-bold text-base text-[#0F2B46]">
                      <UserCheck className="w-5 h-5 text-[#0D6E6E]" />
                      <span>{t.booking.volunteerSquad}</span>
                    </div>
                    <p className="text-sm text-[#486581] mt-1">
                      {t.booking.volunteerSquadDesc}
                    </p>
                  </div>
                </label>
              </div>

              {companionPreference === 'family_companion' && (
                <div>
                  <label
                    htmlFor="companionName"
                    className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                  >
                    {t.booking.companionName}
                  </label>
                  <input
                    id="companionName"
                    type="text"
                    maxLength={120}
                    value={companionName}
                    onChange={(e) => setCompanionName(e.target.value)}
                    placeholder="Name of accompanying family member"
                    className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Section 4: Emergency Contact with Consent */}
          <div className="space-y-5">
            <h2 className="text-xl font-bold text-[#0F2B46] pb-2 border-b border-[#E6EDF3]">
              4. Emergency Contact &amp; Consent
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="emergencyContactName"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.emergencyContactName} *
                </label>
                <input
                  id="emergencyContactName"
                  type="text"
                  required
                  maxLength={120}
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="Relative or caretaker name"
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46]"
                />
              </div>
              <div>
                <label
                  htmlFor="emergencyContactPhone"
                  className="block text-base font-semibold text-[#0F2B46] mb-1.5"
                >
                  {t.booking.emergencyContactPhone} *
                </label>
                <input
                  id="emergencyContactPhone"
                  type="tel"
                  required
                  maxLength={15}
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="10-digit emergency phone"
                  className="w-full min-h-[48px] px-4 py-3 text-base border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46] font-mono tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-start gap-3 p-4 rounded-lg bg-[#F4F7FA] border border-[#D8E2EC] cursor-pointer">
              <input
                type="checkbox"
                checked={emergencyContactConsent}
                onChange={(e) => setEmergencyContactConsent(e.target.checked)}
                className="mt-1 w-5 h-5 accent-[#0D6E6E]"
              />
              <span className="text-base text-[#0F2B46] leading-relaxed">
                {t.booking.emergencyConsent}
              </span>
            </label>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm text-[#486581]">
              <ShieldCheck className="w-5 h-5 text-[#15803D] shrink-0" />
              <span>
                Automatic arrival-window assignment confirms only after live
                capacity &amp; resource reservation succeeds.
              </span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-8 py-4 min-h-[54px] rounded-lg bg-[#0F2B46] text-white text-base font-bold hover:bg-[#173D63] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {t.booking.submitAdvance}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
