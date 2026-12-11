import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Info,
  Lock,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react';
import { useSahaya } from '../context/SahayaContext';
import { trackBookingByIdAndPin } from '../services/bookingEngine';
import { getAllOfflineDrafts } from '../services/offlineStore';
import type {
  BookingStatus,
  BookingTrackerRecord,
  OfflineBookingDraft,
} from '../types/sahaya';
import { QrCodeBox } from './QrCodeBox';
import { BookingStatusLabel } from './StatusIndicator';

const CANONICAL_STAGES: BookingStatus[] = [
  'Request Submitted',
  'Pending Allocation',
  'Resources Verified',
  'Arrival Window Assigned',
  'Booking Confirmed',
  'Ready for Arrival',
  'Checked In',
  'Assistance In Progress',
  'Completed',
];

const SPECIAL_STATUSES: BookingStatus[] = [
  'Waitlisted',
  'Pending Sync',
  'Rescheduling Required',
  'Cancelled',
  'No-Show',
  'Allocation Failed / Staff Review Required',
];

function normalizeStage(status: BookingStatus): BookingStatus {
  if (status === 'Confirmed' || status === 'Rescheduled') return 'Ready for Arrival';
  if (status === 'In Service') return 'Assistance In Progress';
  return status;
}

export const BookingTrackerPage: React.FC = () => {
  const { t } = useSahaya();
  const [bookingId, setBookingId] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [record, setRecord] = useState<BookingTrackerRecord | null>(null);
  const [offlineMatch, setOfflineMatch] = useState<OfflineBookingDraft | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setNotFound(false);
    setRecord(null);
    setOfflineMatch(null);

    const cleanRef = bookingId.trim().toUpperCase();
    if (!cleanRef) {
      setErrorMsg('Please enter your Booking ID or Offline Request ID.');
      return;
    }

    // Support tracking local Pending Sync offline requests transparently
    if (cleanRef.startsWith('OFF-')) {
      setLoading(true);
      try {
        const drafts = await getAllOfflineDrafts();
        const found = drafts.find(
          (d) => d.offlineRequestId.toUpperCase() === cleanRef
        );
        if (found) {
          setOfflineMatch(found);
        } else {
          setNotFound(true);
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!pin.trim()) {
      setErrorMsg('Please enter both your Booking ID and 4-digit PIN.');
      return;
    }

    setLoading(true);
    try {
      const res = await trackBookingByIdAndPin(cleanRef, pin);
      if (res) {
        setRecord(res);
      } else {
        setNotFound(true);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to look up booking right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  const formatTime = (iso?: string) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  };

  const renderProgressTimeline = (rec: BookingTrackerRecord) => {
    const normalizedCurrent = normalizeStage(rec.status);
    const isSpecial = SPECIAL_STATUSES.includes(normalizedCurrent);
    const currentIdx = CANONICAL_STAGES.indexOf(normalizedCurrent);

    const historyMap = new Map<string, { timestampIso: string; note: string }>();
    for (const h of rec.statusHistory || []) {
      historyMap.set(normalizeStage(h.status), {
        timestampIso: h.timestampIso,
        note: h.note,
      });
    }

    return (
      <div className="space-y-5">
        {isSpecial && (
          <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#F59E0B]/50 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div className="text-sm text-[#78350F] space-y-1">
              <p className="font-bold text-base text-[#92400E]">
                Current Status: {rec.status}
              </p>
              <p>{rec.nextSteps}</p>
            </div>
          </div>
        )}

        <ol className="space-y-3" aria-label="Booking progress stages">
          {CANONICAL_STAGES.map((stage, idx) => {
            const hist = historyMap.get(stage);
            const reached =
              Boolean(hist) || (!isSpecial && currentIdx >= idx);
            const isActive = !isSpecial && currentIdx === idx;
            return (
              <li
                key={stage}
                className={`flex items-start gap-3.5 p-3.5 rounded-lg border ${
                  isActive
                    ? 'bg-[#EEF8F7] border-[#0D6E6E]'
                    : reached
                      ? 'bg-[#F8FAFC] border-[#D8E2EC]'
                      : 'bg-white border-[#E6EDF3] opacity-70'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {reached ? (
                    <CheckCircle2
                      className={`w-5 h-5 ${
                        isActive ? 'text-[#0D6E6E]' : 'text-[#15803D]'
                      }`}
                    />
                  ) : (
                    <Circle className="w-5 h-5 text-[#9FB3C8]" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sm sm:text-base text-[#0F2B46]">
                      {String(idx + 1).padStart(2, '0')}. {stage}
                    </span>
                    {hist?.timestampIso && (
                      <span className="font-mono text-xs text-[#486581] tabular-nums">
                        {formatTime(hist.timestampIso)}
                      </span>
                    )}
                  </div>
                  {hist?.note && (
                    <p className="text-sm text-[#486581] mt-0.5">{hist.note}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    );
  };

  const isConfirmedRecord = (s: BookingStatus) =>
    s === 'Ready for Arrival' ||
    s === 'Booking Confirmed' ||
    s === 'Confirmed' ||
    s === 'Checked In' ||
    s === 'Assistance In Progress' ||
    s === 'In Service';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-[#0D6E6E]">
          PIN-Protected Live Status &amp; Stage Timeline
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#0F2B46]">
          {t.tracker.title}
        </h1>
        <p className="text-lg text-[#486581]">{t.tracker.subtitle}</p>
      </div>

      <form
        onSubmit={handleLookup}
        className="bg-white border border-[#D8E2EC] rounded-xl p-6 sm:p-8 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label
              htmlFor="trackBookingId"
              className="block text-base font-semibold text-[#0F2B46] mb-1.5"
            >
              Booking Reference (or Offline Request ID)
            </label>
            <input
              id="trackBookingId"
              type="text"
              required
              value={bookingId}
              onChange={(e) => setBookingId(e.target.value.toUpperCase())}
              placeholder={t.tracker.bookingIdPlaceholder}
              className="w-full min-h-[52px] px-4 py-3 text-lg font-mono border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46]"
            />
          </div>
          <div>
            <label
              htmlFor="trackPin"
              className="block text-base font-semibold text-[#0F2B46] mb-1.5"
            >
              4-Digit Private PIN
            </label>
            <input
              id="trackPin"
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder={t.tracker.pinPlaceholder}
              className="w-full min-h-[52px] px-4 py-3 text-lg font-mono border border-[#BCCCDC] rounded-lg bg-white text-[#0F2B46] tracking-widest"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="inline-flex items-center gap-2 text-sm text-[#486581]">
            <Lock className="w-4 h-4 text-[#0D6E6E] shrink-0" />
            <span>{t.tracker.privacyNote}</span>
          </p>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-7 py-3.5 min-h-[52px] rounded-lg bg-[#0F2B46] text-white text-base font-bold hover:bg-[#173D63] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <SearchCheck className="w-5 h-5" />
            <span>{loading ? 'Checking...' : t.tracker.checkStatus}</span>
          </button>
        </div>

        {errorMsg && (
          <p role="alert" className="text-base font-semibold text-[#B91C1C]">
            {errorMsg}
          </p>
        )}
        {notFound && (
          <div
            role="alert"
            className="p-4 rounded-lg bg-[#FEF2F2] border border-[#FCA5A5] text-base text-[#991B1B]"
          >
            {t.tracker.notFound}
          </div>
        )}
      </form>

      {offlineMatch && (
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#627D98]">
                Offline Station Request
              </p>
              <h2 className="font-mono text-2xl font-bold text-[#0F2B46]">
                {offlineMatch.offlineRequestId}
              </h2>
            </div>
            <BookingStatusLabel
              status={
                offlineMatch.syncStatus === 'synced'
                  ? offlineMatch.syncedStatus || 'Ready for Arrival'
                  : 'Pending Sync'
              }
            />
          </div>
          <p className="text-base text-[#334E68]">
            {offlineMatch.syncStatus === 'synced'
              ? `Synchronised with central allocation engine. Booking ID: ${offlineMatch.syncedBookingId} (PIN: ${offlineMatch.syncedBookingPin}), Assigned Ghat: ${offlineMatch.syncedGhatName}, Reporting Window: ${offlineMatch.syncedArrivalWindow}.`
              : 'This offline desk registration is saved locally and remains Pending Sync until server-side capacity and resource validation succeeds.'}
          </p>
        </div>
      )}

      {record && (
        <div className="space-y-6">
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E6EDF3]">
              <div>
                <p className="text-xs font-semibold text-[#627D98]">
                  Booking Reference
                </p>
                <h2 className="font-mono text-2xl font-bold text-[#0F2B46] tabular-nums">
                  {record.bookingId}
                </h2>
              </div>
              <BookingStatusLabel status={record.status} />
            </div>

            {/* Clear Next Steps Callout */}
            <div className="p-4 rounded-lg bg-[#F4F8FC] border border-[#CBD5E1] flex items-start gap-3">
              <Info className="w-5 h-5 text-[#0F2B46] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-[#0F2B46]">
                  Next Steps for Pilgrim
                </p>
                <p className="text-base text-[#334E68] mt-0.5 leading-relaxed">
                  {record.nextSteps}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <dl className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5 text-base">
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Visit Date &amp; Session
                  </dt>
                  <dd className="font-bold text-[#0F2B46] mt-1 tabular-nums capitalize">
                    {record.visitDate} · {record.session}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Automatically Assigned Reporting Window
                  </dt>
                  <dd className="font-bold text-[#0F2B46] mt-1 tabular-nums">
                    {record.arrivalWindow}
                  </dd>
                  <dd className="text-xs text-[#627D98] mt-0.5">
                    Arrival / check-in window only (not bathing duration)
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Assigned Accessible Ghat
                  </dt>
                  <dd className="font-bold text-[#0F2B46] mt-1">
                    {record.ghatName}
                  </dd>
                  <dd className="text-sm text-[#486581] mt-0.5">
                    Reporting Point: {record.reportingLocation}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Companion / Volunteer Arrangement
                  </dt>
                  <dd className="font-semibold text-[#334E68] mt-1">
                    {record.companionPreference === 'sahaya_volunteer'
                      ? 'SAHAYA Volunteer Assistance Squad'
                      : 'One Family Companion'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Wheelchair Allocation
                  </dt>
                  <dd className="font-semibold text-[#334E68] mt-1">
                    {record.wheelchairStatus}
                    {record.wheelchairAssetId
                      ? ` (Asset ${record.wheelchairAssetId})`
                      : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Check-In Status
                  </dt>
                  <dd className="font-semibold text-[#0D6E6E] mt-1">
                    {record.checkinStatus}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-[#627D98]">
                    Booking Channel Type
                  </dt>
                  <dd className="font-medium text-[#334E68] mt-1 capitalize">
                    {record.bookingType.replace('_', ' ')}
                  </dd>
                </div>
              </dl>

              <div className="lg:col-span-5 flex flex-col items-center space-y-3">
                {record.isDemo && (
                  <div className="w-full px-3 py-1.5 rounded bg-purple-50 border border-purple-200 text-xs font-bold text-purple-900 text-center">
                    Demo Mode Booking (Accelerated Confirmation)
                  </div>
                )}
                {record.profileIncomplete && (
                  <div className="w-full px-3 py-2 rounded bg-amber-50 border border-amber-200 text-xs text-amber-950">
                    <strong>IVR Profile Completion Pending:</strong> Please share your full name and emergency contact at the Ghat Help Desk when you arrive.
                  </div>
                )}
                {isConfirmedRecord(record.status) && record.qrToken ? (
                  <div className="w-full space-y-2 text-center">
                    <QrCodeBox
                      value={record.qrToken}
                      label={record.bookingId}
                    />
                    <p className="text-xs text-[#486581] inline-flex items-center gap-1 justify-center">
                      <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                      <span>Present at Help Desk for server-verified check-in</span>
                    </p>
                  </div>
                ) : record.status === 'Pending Allocation' ||
                  record.confirmationState === 'pending_3day_confirmation' ? (
                  <div className="w-full p-5 rounded-lg bg-[#EFF6FF] border border-[#93C5FD] text-sm text-[#1E3A8A] flex items-start gap-2.5">
                    <Clock className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
                    <span>
                      <strong>Pending 3-Day Confirmation:</strong> Your slot is reserved. Your server-signed QR pass will be unlocked here 3 days before your visit date after live safety revalidation.
                    </span>
                  </div>
                ) : (
                  <div className="w-full p-5 rounded-lg bg-[#F4F7FA] border border-[#D8E2EC] text-sm text-[#486581] flex items-start gap-2.5">
                    <Clock className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
                    <span>
                      QR check-in pass is issued only after resources and an
                      arrival window are confirmed.
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Detailed Stage Timeline & Timestamped History */}
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 sm:p-8 space-y-6">
            <div>
              <h3 className="text-xl font-bold text-[#0F2B46]">
                Booking Progress &amp; Timestamped Status History
              </h3>
              <p className="text-sm text-[#486581] mt-1">
                Live progress updated directly from central Firestore records
                and authorised staff check-in/volunteer actions.
              </p>
            </div>
            {renderProgressTimeline(record)}
          </div>
        </div>
      )}
    </div>
  );
};
