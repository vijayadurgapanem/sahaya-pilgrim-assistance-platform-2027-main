import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CloudOff,
  Footprints,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { useSahaya } from '../../context/SahayaContext';
import {
  cancelOrNoShowBooking,
  checkInBooking,
  completeIvrProfileApi,
  confirmAdvanceThreeDayApi,
  createCentralBooking,
  getWindowList,
  lookupBookingsApi,
  reportIncident,
  rescheduleBooking,
  updateWheelchairCustodyApi,
  verifyPilgrimIdentityApi,
} from '../../services/bookingEngine';
import {
  enqueueOfflineDraft,
  generateOfflineRequestId,
  removeOfflineDraft,
} from '../../services/offlineStore';
import type {
  BookingRecord,
  CompanionPreference,
  IncidentSeverity,
  SessionType,
  VerificationMethod,
  VerificationStatus,
  WheelchairAsset,
  WheelchairAssetStatus,
} from '../../types/sahaya';
import { AuditTimelinePanel } from '../AuditTimelinePanel';
import { CameraQrScanner } from '../CameraQrScanner';
import { BookingStatusLabel } from '../StatusIndicator';

type DeskTab =
  | 'overview'
  | 'lookup_checkin'
  | 'walkin'
  | 'ivr_complete'
  | 'waitlist_late'
  | 'wheelchairs'
  | 'offline_sync'
  | 'incident'
  | 'audit_trail';

export const HelpDeskDashboard: React.FC = () => {
  const {
    user,
    authReady,
    staffProfile,
    ghats,
    eventSettings,
    isOnline,
    offlineDrafts,
    refreshOfflineDrafts,
    syncOfflineQueue,
    isSyncingOffline,
  } = useSahaya();

  const [activeTab, setActiveTab] = useState<DeskTab>('overview');
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [wheelchairs, setWheelchairs] = useState<WheelchairAsset[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [selectedBooking, setSelectedBooking] = useState<BookingRecord | null>(
    null
  );
  const [selectedWheelchairId, setSelectedWheelchairId] = useState('');
  const [markLate, setMarkLate] = useState(false);

  // Reschedule state
  const [reschedDate, setReschedDate] = useState(eventSettings.startDate);
  const [reschedSession, setReschedSession] = useState<SessionType>('morning');
  const [reschedWindowIdx, setReschedWindowIdx] = useState(0);

  const assignedGhatId = staffProfile?.assignedGhatId || ghats[0]?.ghatId || 'ghat-pushkar';
  const assignedGhats = useMemo(
    () => ghats.filter((g) => g.ghatId === assignedGhatId),
    [ghats, assignedGhatId]
  );

  // Walk-in / Offline registration form state (with explicit date picker — never hardcoded!)
  const [stationId, setStationId] = useState('HD-PSH-01');
  const [forceOfflineMode, setForceOfflineMode] = useState(false);
  const [wName, setWName] = useState('');
  const [wMobile, setWMobile] = useState('');
  const [wAge, setWAge] = useState('70');
  const [wVisitDate, setWVisitDate] = useState(eventSettings.startDate);
  const [wGhatId, setWGhatId] = useState(assignedGhatId);
  const [wSession, setWSession] = useState<SessionType>('morning');
  const [wPilgrimsCount, setWPilgrimsCount] = useState(1);
  const [wWheelchair, setWWheelchair] = useState(true);
  const [wCompanion, setWCompanion] =
    useState<CompanionPreference>('family_companion');
  const [wMobility, setWMobility] = useState('');
  const [wEmergName, setWEmergName] = useState('');
  const [wEmergPhone, setWEmergPhone] = useState('');

  // Server-side indexed booking search state (removes 100/150-doc client cap)
  const [serverSearchId, setServerSearchId] = useState('');
  const [serverSearchMobile, setServerSearchMobile] = useState('');
  const [serverSearchDate, setServerSearchDate] = useState('');
  const [serverSearchResults, setServerSearchResults] = useState<BookingRecord[] | null>(null);
  const [searchingServer, setSearchingServer] = useState(false);

  // Stage 3F: Non-Aadhaar, Non-Photo Identity & Assistance Verification state
  const [verifStatus, setVerifStatus] = useState<VerificationStatus>('Verified');
  const [verifMethod, setVerifMethod] = useState<VerificationMethod>('Verbal Confirmation');
  const [verifNotes, setVerifNotes] = useState('');
  const [verifEligible, setVerifEligible] = useState(true);
  const [verifSuspicious, setVerifSuspicious] = useState(false);

  // Stage 4E: Complete IVR Profile state (preserves original bookingId)
  const [ivrQueue, setIvrQueue] = useState<BookingRecord[]>([]);
  const [ivrTarget, setIvrTarget] = useState<BookingRecord | null>(null);
  const [ivrName, setIvrName] = useState('');
  const [ivrAge, setIvrAge] = useState('68');
  const [ivrEmergName, setIvrEmergName] = useState('');
  const [ivrEmergPhone, setIvrEmergPhone] = useState('');
  const [ivrMobility, setIvrMobility] = useState('');

  // Incident escalation state
  const [incGhatId, setIncGhatId] = useState(assignedGhatId);
  const [incBookingId, setIncBookingId] = useState('');
  const [incCategory, setIncCategory] = useState('Mobility / Wheelchair Delay');
  const [incSeverity, setIncSeverity] = useState<IncidentSeverity>('Medium');
  const [incDesc, setIncDesc] = useState('');

  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setWGhatId(assignedGhatId);
    setIncGhatId(assignedGhatId);
  }, [assignedGhatId]);

  const actor = useMemo(
    () => ({
      uid: user?.uid || 'staff',
      name: staffProfile?.displayName || user?.displayName || 'Help Desk Officer',
      role: staffProfile?.role || 'helpdesk',
    }),
    [user, staffProfile]
  );

  useEffect(() => {
    if (!authReady || !user || !assignedGhatId) return;
    // Strictly Ghat-scoped queries matching Firestore security rules
    const bQuery = query(
      collection(db, 'bookings'),
      where('ghatId', '==', assignedGhatId),
      limit(150)
    );
    const unsubB = onSnapshot(
      bQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as BookingRecord);
        list.sort((a, b) =>
          String(b.visitDate || '').localeCompare(String(a.visitDate || ''))
        );
        setBookings(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
    );

    const wQuery = query(
      collection(db, 'wheelchairs'),
      where('ghatId', '==', assignedGhatId),
      limit(100)
    );
    const unsubW = onSnapshot(
      wQuery,
      (snap) => {
        setWheelchairs(snap.docs.map((d) => d.data() as WheelchairAsset));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'wheelchairs')
    );

    return () => {
      unsubB();
      unsubW();
    };
  }, [authReady, user, assignedGhatId]);

  const filteredBookings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return bookings;
    return bookings.filter(
      (b) =>
        b.bookingId.toLowerCase().includes(q) ||
        b.pilgrimName.toLowerCase().includes(q) ||
        b.mobile.includes(q) ||
        b.ghatName.toLowerCase().includes(q)
    );
  }, [bookings, searchTerm]);

  const pendingOfflineCount = offlineDrafts.filter(
    (d) => d.syncStatus === 'pending' || d.syncStatus === 'failed'
  ).length;

  const stats = useMemo(() => {
    return {
      total: bookings.length,
      confirmed: bookings.filter(
        (b) =>
          b.status === 'Confirmed' ||
          b.status === 'Booking Confirmed' ||
          b.status === 'Ready for Arrival'
      ).length,
      checkedIn: bookings.filter(
        (b) =>
          b.status === 'Checked In' ||
          b.status === 'In Service' ||
          b.status === 'Assistance In Progress'
      ).length,
      waitlist: bookings.filter(
        (b) =>
          b.status === 'Waitlisted' ||
          b.status === 'Pending Allocation' ||
          b.status === 'Rescheduling Required' ||
          b.status === 'Allocation Failed / Staff Review Required'
      ).length,
      late: bookings.filter((b) => b.checkinStatus === 'Late Arrival').length,
      offlinePending: pendingOfflineCount,
    };
  }, [bookings, pendingOfflineCount]);

  const handleQrOrIdLookup = async () => {
    setFeedback(null);
    const raw = qrInput.trim();
    if (!raw) return;
    const extractedId = raw.startsWith('SAHAYA2.')
      ? raw.split('.')[1]
      : raw.startsWith('SAHAYA|')
        ? raw.split('|')[1]
        : raw.toUpperCase();

    const localMatch = bookings.find(
      (b) => b.bookingId.toUpperCase() === extractedId.toUpperCase()
    );
    if (localMatch) {
      setSelectedBooking(localMatch);
      setSelectedWheelchairId(localMatch.wheelchairAssetId || '');
      setReschedDate(localMatch.visitDate);
      setReschedSession(localMatch.session);
      setReschedWindowIdx(localMatch.windowIndex);
      return;
    }

    // Fallback to indexed server lookup so bookings beyond 150 local docs are still found!
    setBusy(true);
    try {
      const res = await lookupBookingsApi({ bookingId: extractedId });
      if (res.ok && res.bookings && res.bookings.length > 0) {
        const match = res.bookings[0];
        setSelectedBooking(match);
        setSelectedWheelchairId(match.wheelchairAssetId || '');
        setReschedDate(match.visitDate);
        setReschedSession(match.session);
        setReschedWindowIdx(match.windowIndex);
      } else {
        setSelectedBooking(null);
        setFeedback({
          type: 'err',
          text: res.reason || `No booking found matching "${extractedId}" in your assigned Ghat.`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleServerSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchingServer(true);
    setFeedback(null);
    try {
      const res = await lookupBookingsApi({
        bookingId: serverSearchId.trim() || undefined,
        mobile: serverSearchMobile.trim() || undefined,
        visitDate: serverSearchDate || undefined,
        limit: 150,
      });
      if (res.ok) {
        setServerSearchResults(res.bookings || []);
      } else {
        setFeedback({ type: 'err', text: res.reason || 'Server lookup failed.' });
      }
    } finally {
      setSearchingServer(false);
    }
  };

  const loadIncompleteIvrQueue = async () => {
    setBusy(true);
    try {
      const res = await lookupBookingsApi({ incompleteIvrOnly: true, limit: 100 });
      if (res.ok) {
        setIvrQueue(res.bookings || []);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyIdentitySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await verifyPilgrimIdentityApi(selectedBooking.bookingId, {
        verificationStatus: verifStatus,
        verificationMethod: verifMethod,
        verificationNotes: verifNotes,
        assistanceEligibilityConfirmed: verifEligible,
        suspiciousFlag: verifSuspicious,
      });
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `Saved ${verifStatus} verification for ${selectedBooking.bookingId} (${verifMethod}) in immutable audit trail.`,
        });
        setSelectedBooking({
          ...selectedBooking,
          verificationStatus: verifStatus,
          verificationMethod: verifMethod,
          verificationNotes: verifNotes,
          assistanceEligibilityConfirmed: verifEligible,
          suspiciousFlag: verifSuspicious,
        });
        setVerifNotes('');
      } else {
        setFeedback({
          type: 'err',
          text: res.reason || 'Identity verification rejected.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteIvrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ivrTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await completeIvrProfileApi(ivrTarget.bookingId, {
        pilgrimName: ivrName,
        emergencyContactName: ivrEmergName,
        emergencyContactPhone: ivrEmergPhone,
        mobilityRequirements: ivrMobility || undefined,
        age: Number(ivrAge) || 68,
        consentConfirmed: true,
      });
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `Completed IVR pilgrim details for ${ivrTarget.bookingId} (original Booking ID preserved).`,
        });
        setIvrTarget(null);
        setIvrName('');
        setIvrEmergName('');
        setIvrEmergPhone('');
        setIvrMobility('');
        void loadIncompleteIvrQueue();
      } else {
        setFeedback({ type: 'err', text: res.reason || 'Unable to save IVR details.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleWheelchairTransition = async (
    wc: WheelchairAsset,
    nextStatus: WheelchairAssetStatus
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await updateWheelchairCustodyApi(wc.assetId, {
        nextStatus,
        bookingId: wc.currentBookingId || undefined,
      });
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `Wheelchair ${wc.assetId} safely transitioned to ${nextStatus}.`,
        });
      } else {
        setFeedback({
          type: 'err',
          text: res.reason || `Transition to ${nextStatus} blocked by custody rules.`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCheckIn = async (booking: BookingRecord) => {
    setBusy(true);
    setFeedback(null);
    try {
      await checkInBooking(
        booking,
        {
          isLateArrival: markLate,
          wheelchairAssetId:
            booking.wheelchairRequired && selectedWheelchairId
              ? selectedWheelchairId
              : undefined,
        },
        actor
      );
      setFeedback({
        type: 'ok',
        text: `${booking.bookingId} checked in successfully (${markLate ? 'Late Arrival' : 'On Time'}).`,
      });
      setSelectedBooking(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Check-in failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReschedule = async (booking: BookingRecord) => {
    setBusy(true);
    setFeedback(null);
    try {
      const targetGhat =
        ghats.find((g) => g.ghatId === booking.ghatId) || ghats[0];
      const winList = getWindowList(eventSettings, reschedSession);
      const res = await rescheduleBooking(
        booking,
        reschedDate,
        reschedSession,
        reschedWindowIdx,
        winList[reschedWindowIdx] || winList[0],
        targetGhat,
        actor
      );
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `${booking.bookingId} rescheduled to ${reschedDate} (${winList[reschedWindowIdx]}).`,
        });
        setSelectedBooking(null);
      } else {
        setFeedback({ type: 'err', text: res.error || 'Reschedule rejected.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrNoShow = async (
    booking: BookingRecord,
    outcome: 'Cancelled' | 'No-Show' | 'Rescheduling Required'
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      await cancelOrNoShowBooking(booking, outcome, actor);
      setFeedback({
        type: 'ok',
        text: `${booking.bookingId} marked as ${outcome} and resources released.`,
      });
      setSelectedBooking(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Update failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleWalkInOrOfflineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!wName.trim() || wMobile.replace(/\D/g, '').length < 10) {
      setFeedback({
        type: 'err',
        text: 'Enter pilgrim name and valid 10-digit mobile number.',
      });
      return;
    }
    const targetGhat = ghats.find((g) => g.ghatId === wGhatId) || ghats[0];
    const shouldQueueOffline = !isOnline || forceOfflineMode;

    if (shouldQueueOffline) {
      const offlineRequestId = generateOfflineRequestId(stationId);
      const res = await enqueueOfflineDraft(
        {
          offlineRequestId,
          stationId,
          createdAtIso: new Date().toISOString(),
          syncStatus: 'pending',
          retryCount: 0,
          payload: {
            bookingType: 'offline_sync',
            channel: 'offline_station',
            offlineRequestId,
            offlineStationId: stationId,
            pilgrimName: wName,
            mobile: wMobile,
            age: Number(wAge) || 68,
            preferredLanguage: 'te',
            visitDate: wVisitDate || eventSettings.startDate,
            session: wSession,
            preferredGhatId: targetGhat.ghatId,
            pilgrimsCount: wPilgrimsCount,
            mobilityRequirements: wMobility || 'Offline station walk-in',
            wheelchairRequired: wWheelchair,
            companionPreference: wCompanion,
            emergencyContactName: wEmergName || 'On-site desk contact',
            emergencyContactPhone: wEmergPhone || wMobile,
            emergencyContactConsent: true,
            allowWaitlist: true,
          },
        },
        eventSettings.offlineStationQuotaLimit
      );
      if (res.ok) {
        await refreshOfflineDrafts();
        setFeedback({
          type: 'ok',
          text: `Saved offline in IndexedDB (${offlineRequestId}). Status remains Pending Sync until server-side automatic allocation succeeds.`,
        });
        setWName('');
        setWMobile('');
        setWMobility('');
      } else {
        setFeedback({ type: 'err', text: res.error || 'Offline quota exceeded.' });
      }
      return;
    }

    setBusy(true);
    try {
      const res = await createCentralBooking(
        {
          bookingType: 'walk_in',
          channel: 'helpdesk',
          pilgrimName: wName,
          mobile: wMobile,
          age: Number(wAge) || 68,
          preferredLanguage: 'te',
          visitDate: wVisitDate || eventSettings.startDate,
          session: wSession,
          preferredGhatId: targetGhat.ghatId,
          pilgrimsCount: wPilgrimsCount,
          mobilityRequirements: wMobility || 'Help desk walk-in assistance',
          wheelchairRequired: wWheelchair,
          companionPreference: wCompanion,
          emergencyContactName: wEmergName || 'Accompanying family',
          emergencyContactPhone: wEmergPhone || wMobile,
          emergencyContactConsent: true,
          allowWaitlist: true,
        },
        ghats,
        eventSettings,
        actor
      );
      if (res.ok && res.booking) {
        setFeedback({
          type: 'ok',
          text: `Walk-in auto-allocated: ${res.booking.bookingId} (PIN: ${res.booking.bookingPin}) — ${res.booking.ghatName} · ${res.booking.arrivalWindow} (${res.booking.status})`,
        });
        setWName('');
        setWMobile('');
        setWMobility('');
      } else {
        setFeedback({ type: 'err', text: res.reason || 'Walk-in allocation failed.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleIncidentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incDesc.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const g = ghats.find((x) => x.ghatId === incGhatId) || ghats[0];
      const id = await reportIncident(
        {
          ghatId: g.ghatId,
          ghatName: g.name,
          zoneId: g.zoneId,
          bookingId: incBookingId.trim().toUpperCase(),
          category: incCategory,
          severity: incSeverity,
          description: incDesc,
        },
        actor
      );
      setFeedback({
        type: 'ok',
        text: `Incident ${id} escalated immediately to your Zone Coordinator.`,
      });
      setIncBookingId('');
      setIncDesc('');
    } finally {
      setBusy(false);
    }
  };

  const availableWheelchairsForBooking = (ghatId: string) =>
    wheelchairs.filter(
      (w) =>
        w.ghatId === ghatId &&
        (w.status === 'Available' || w.status === 'Reserved')
    );

  const incompleteIvrCount = bookings.filter(
    (b) =>
      b.profileIncomplete === true ||
      String(b.pilgrimName || '').includes('Details Pending')
  ).length;

  const tabs: Array<{ id: DeskTab; label: string }> = [
    { id: 'overview', label: 'Search & Queue' },
    { id: 'lookup_checkin', label: 'QR Scan & Verify' },
    { id: 'walkin', label: 'Walk-In Booking' },
    { id: 'ivr_complete', label: `Complete IVR (${incompleteIvrCount})` },
    { id: 'waitlist_late', label: 'Waitlist & Late' },
    { id: 'wheelchairs', label: 'Wheelchairs' },
    {
      id: 'offline_sync',
      label: `Offline Sync (${pendingOfflineCount})`,
    },
    { id: 'incident', label: 'Escalate Incident' },
    { id: 'audit_trail', label: 'Ghat Audit Trail' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#0D6E6E]">
            Interface 2 · Frontline Reception Operations
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2B46]">
            Help Desk Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              isOnline && !forceOfflineMode ? 'text-[#15803D]' : 'text-[#B45309]'
            }`}
          >
            {isOnline && !forceOfflineMode ? (
              <Wifi className="w-4 h-4" />
            ) : (
              <WifiOff className="w-4 h-4" />
            )}
            <span>
              {isOnline && !forceOfflineMode
                ? 'Online (Firestore Live)'
                : 'Offline Queue Active'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setForceOfflineMode((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-[#BCCCDC] bg-white text-xs font-semibold text-[#334E68] hover:bg-[#F4F7FA] cursor-pointer"
          >
            {forceOfflineMode ? 'Resume Online Mode' : 'Simulate Offline Mode'}
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#E8EFF5] rounded-xl">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setFeedback(null);
            }}
            className={`px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-white text-[#0F2B46] shadow-xs'
                : 'text-[#486581] hover:text-[#0F2B46]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-lg border text-sm font-semibold ${
            feedback.type === 'ok'
              ? 'bg-[#F0FDF4] border-[#86EFAC] text-[#166534]'
              : 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB: OVERVIEW & ADVANCE SEARCH */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Total Loaded', value: stats.total },
              { label: 'Confirmed', value: stats.confirmed },
              { label: 'Checked In / Active', value: stats.checkedIn },
              { label: 'Waitlist / Pending', value: stats.waitlist },
              { label: 'Late Arrivals', value: stats.late },
              { label: 'Offline Pending Sync', value: stats.offlinePending },
            ].map((k) => (
              <div
                key={k.label}
                className="bg-white border border-[#D8E2EC] rounded-xl p-4"
              >
                <p className="text-xs font-semibold text-[#627D98]">{k.label}</p>
                <p className="font-mono text-2xl font-bold text-[#0F2B46] mt-1 tabular-nums">
                  {k.value}
                </p>
              </div>
            ))}
          </div>

          <div className="bg-white border border-[#D8E2EC] rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#0F2B46]">
                  Indexed Ghat Booking Search (Server-Backed)
                </h2>
                <p className="text-xs text-[#627D98]">
                  Search across all bookings in your assigned Ghat without browser row limits.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#627D98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Quick filter loaded list..."
                  className="w-full min-h-[40px] pl-10 pr-3 py-2 text-sm border border-[#BCCCDC] rounded-lg"
                />
              </div>
            </div>

            <form
              onSubmit={handleServerSearch}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3.5 rounded-lg bg-[#F4F7FA] border border-[#E6EDF3]"
            >
              <input
                type="text"
                value={serverSearchId}
                onChange={(e) => setServerSearchId(e.target.value.toUpperCase())}
                placeholder="Exact Booking ID (SHY-2027-...)"
                className="min-h-[38px] px-3 py-1.5 text-xs font-mono border border-[#BCCCDC] rounded bg-white"
              />
              <input
                type="tel"
                value={serverSearchMobile}
                onChange={(e) => setServerSearchMobile(e.target.value)}
                placeholder="Mobile digits"
                className="min-h-[38px] px-3 py-1.5 text-xs font-mono border border-[#BCCCDC] rounded bg-white"
              />
              <input
                type="date"
                value={serverSearchDate}
                min={eventSettings.startDate}
                max={eventSettings.endDate}
                onChange={(e) => setServerSearchDate(e.target.value)}
                className="min-h-[38px] px-3 py-1.5 text-xs border border-[#BCCCDC] rounded bg-white"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={searchingServer}
                  className="flex-1 px-3 py-1.5 rounded bg-[#0D6E6E] text-white text-xs font-bold hover:bg-[#0A5757] cursor-pointer"
                >
                  {searchingServer ? 'Searching...' : 'Server Search'}
                </button>
                {serverSearchResults !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setServerSearchResults(null);
                      setServerSearchId('');
                      setServerSearchMobile('');
                      setServerSearchDate('');
                    }}
                    className="px-2.5 py-1.5 rounded border border-[#BCCCDC] bg-white text-xs font-semibold text-[#334E68] cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                    <th className="py-3 px-3">Booking ID</th>
                    <th className="py-3 px-3">Pilgrim</th>
                    <th className="py-3 px-3">Ghat &amp; Window</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Wheelchair</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF3]">
                  {(serverSearchResults ?? filteredBookings).length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-8 text-center text-[#627D98]"
                      >
                        No bookings match your search yet.
                      </td>
                    </tr>
                  ) : (
                    (serverSearchResults ?? filteredBookings).slice(0, 50).map((b) => (
                      <tr key={b.bookingId} className="hover:bg-[#F9FBFD]">
                        <td className="py-3 px-3 font-mono font-semibold text-[#0F2B46] tabular-nums">
                          {b.bookingId}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#0F2B46]">
                            {b.pilgrimName} ({b.age})
                          </div>
                          <div className="text-xs text-[#627D98] font-mono">
                            {b.mobile} · {b.pilgrimsCount} pilgrim{b.pilgrimsCount > 1 ? 's' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-[#0F2B46]">
                            {b.ghatName.split('(')[0]}
                          </div>
                          <div className="text-xs text-[#627D98] tabular-nums">
                            {b.visitDate} · {b.arrivalWindow}
                          </div>
                        </td>
                        <td className="py-3 px-3 capitalize text-xs font-medium text-[#486581]">
                          {b.bookingType.replace('_', ' ')}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#334E68]">
                          {b.wheelchairStatus}
                          {b.wheelchairAssetId ? ` (${b.wheelchairAssetId})` : ''}
                        </td>
                        <td className="py-3 px-3">
                          <BookingStatusLabel status={b.status} />
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBooking(b);
                              setQrInput(b.bookingId);
                              setSelectedWheelchairId(b.wheelchairAssetId || '');
                              setReschedDate(b.visitDate);
                              setReschedSession(b.session);
                              setReschedWindowIdx(b.windowIndex);
                              setActiveTab('lookup_checkin');
                            }}
                            className="px-3 py-1.5 rounded-md bg-[#0F2B46] text-white text-xs font-semibold hover:bg-[#173D63] cursor-pointer"
                          >
                            Verify / Check-In
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: QR CAMERA SCANNER, VERIFICATION & MANUAL CHECK-IN */}
      {activeTab === 'lookup_checkin' && (
        <div className="space-y-6">
          <CameraQrScanner
            onCheckInSuccess={(checkedIn) => {
              setSelectedBooking(checkedIn);
              setFeedback({
                type: 'ok',
                text: `Verified QR check-in recorded for ${checkedIn.bookingId}.`,
              });
            }}
            onInspectBooking={(b) => {
              setSelectedBooking(b);
              setQrInput(b.bookingId);
              setSelectedWheelchairId(b.wheelchairAssetId || '');
              setReschedDate(b.visitDate);
              setReschedSession(b.session);
              setReschedWindowIdx(b.windowIndex);
            }}
          />

          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#0D6E6E]" />
              <span>Direct Booking Lookup, Identity Verification &amp; Rescheduling</span>
            </h2>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Enter Booking ID (SHY-2027-...) or signed QR token"
                className="flex-1 min-h-[46px] px-4 py-2.5 border border-[#BCCCDC] rounded-lg font-mono text-sm"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleQrOrIdLookup()}
                className="px-6 py-2.5 min-h-[46px] rounded-lg bg-[#0F2B46] text-white font-semibold text-sm hover:bg-[#173D63] cursor-pointer whitespace-nowrap"
              >
                Lookup Booking
              </button>
            </div>
          </div>

          {selectedBooking && (
            <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6EDF3]">
                <div>
                  <p className="font-mono text-xl font-bold text-[#0F2B46]">
                    {selectedBooking.bookingId}
                  </p>
                  <p className="text-sm text-[#486581]">
                    {selectedBooking.pilgrimName} (Age {selectedBooking.age}) ·{' '}
                    {selectedBooking.mobile} · Emergency:{' '}
                    {selectedBooking.emergencyContactName} (
                    {selectedBooking.emergencyContactPhone})
                  </p>
                </div>
                <BookingStatusLabel status={selectedBooking.status} />
              </div>

              {selectedBooking.allocationReason && (
                <div className="p-3.5 rounded-lg bg-[#F0F7FF] border border-[#BFDBFE] text-xs text-[#1E3A8A]">
                  <strong>Allocation Engine Summary:</strong>{' '}
                  {selectedBooking.allocationReason}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Check-in Controls */}
                <div className="p-5 rounded-lg bg-[#F7F9FB] border border-[#E6EDF3] space-y-4">
                  <h3 className="font-bold text-base text-[#0F2B46]">
                    Check-In &amp; Wheelchair Issue
                  </h3>
                  <p className="text-sm text-[#486581]">
                    {selectedBooking.ghatName} · {selectedBooking.visitDate} (
                    {selectedBooking.arrivalWindow})
                  </p>
                  {selectedBooking.wheelchairRequired && (
                    <div>
                      <label className="block text-xs font-semibold text-[#334E68] mb-1">
                        Assign Wheelchair Asset at Check-In
                      </label>
                      <select
                        value={selectedWheelchairId}
                        onChange={(e) => setSelectedWheelchairId(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
                      >
                        <option value="">-- Issue without specific asset ID --</option>
                        {availableWheelchairsForBooking(selectedBooking.ghatId).map(
                          (wc) => (
                            <option key={wc.assetId} value={wc.assetId}>
                              {wc.assetId} ({wc.status}) — {wc.notes}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-sm text-[#334E68]">
                    <input
                      type="checkbox"
                      checked={markLate}
                      onChange={(e) => setMarkLate(e.target.checked)}
                      className="w-4 h-4 accent-[#B45309]"
                    />
                    <span>
                      Mark as Late Arrival (beyond {eventSettings.gracePeriodMinutes}m grace period)
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCheckIn(selectedBooking)}
                      className="px-4 py-2.5 rounded-lg bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] cursor-pointer"
                    >
                      Confirm Check-In
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleCancelOrNoShow(selectedBooking, 'No-Show')
                      }
                      className="px-4 py-2.5 rounded-lg bg-white border border-[#DC2626] text-[#B91C1C] text-sm font-semibold hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      Mark No-Show &amp; Release
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleCancelOrNoShow(
                          selectedBooking,
                          'Rescheduling Required'
                        )
                      }
                      className="px-4 py-2.5 rounded-lg bg-white border border-[#D97706] text-[#B45309] text-sm font-semibold hover:bg-[#FFFBEB] cursor-pointer"
                    >
                      Mark Rescheduling Required
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleCancelOrNoShow(selectedBooking, 'Cancelled')
                      }
                      className="px-4 py-2.5 rounded-lg bg-white border border-[#BCCCDC] text-[#334E68] text-sm font-semibold hover:bg-[#F4F7FA] cursor-pointer"
                    >
                      Cancel Booking
                    </button>
                  </div>
                </div>

                {/* Reschedule Controls */}
                <div className="p-5 rounded-lg bg-[#F7F9FB] border border-[#E6EDF3] space-y-4">
                  <h3 className="font-bold text-base text-[#0F2B46] flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-[#0D6E6E]" />
                    <span>Reschedule Slot (Transactional)</span>
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="date"
                      value={reschedDate}
                      min={eventSettings.startDate}
                      max={eventSettings.endDate}
                      onChange={(e) => setReschedDate(e.target.value)}
                      className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
                    />
                    <select
                      value={reschedSession}
                      onChange={(e) => {
                        setReschedSession(e.target.value as SessionType);
                        setReschedWindowIdx(0);
                      }}
                      className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
                    >
                      <option value="morning">Morning</option>
                      <option value="afternoon">Afternoon</option>
                    </select>
                  </div>
                  <select
                    value={reschedWindowIdx}
                    onChange={(e) => setReschedWindowIdx(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white font-mono"
                  >
                    {getWindowList(eventSettings, reschedSession).map((w, idx) => (
                      <option key={w} value={idx}>
                        {w}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleReschedule(selectedBooking)}
                    className="px-4 py-2.5 rounded-lg bg-[#0F2B46] text-white text-sm font-semibold hover:bg-[#173D63] cursor-pointer"
                  >
                    Re-Allocate to Selected Window
                  </button>
                  {selectedBooking.status === 'Pending Allocation' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setFeedback(null);
                        try {
                          const res = await confirmAdvanceThreeDayApi(
                            selectedBooking.bookingId,
                            selectedBooking.isDemo === true
                          );
                          setFeedback({
                            type: res.ok ? 'ok' : 'err',
                            text: res.ok
                              ? `Confirmed ${selectedBooking.bookingId} and issued server-signed QR pass.`
                              : res.reason || '3-day confirmation blocked.',
                          });
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="ml-2 px-4 py-2.5 rounded-lg bg-[#0D6E6E] text-white text-sm font-semibold hover:bg-[#0A5757] cursor-pointer"
                    >
                      Run 3-Day Confirmation
                    </button>
                  )}
                </div>
              </div>

              {/* Stage 3F: Non-Aadhaar, Non-Photo Identity & Assistance Verification */}
              <form
                onSubmit={handleVerifyIdentitySubmit}
                className="p-5 rounded-lg bg-[#F0F7FF] border border-[#BFDBFE] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-base text-[#0F2B46]">
                    Identity &amp; Assistance Eligibility Verification (Non-Aadhaar · No Photos)
                  </h3>
                  <span className="text-xs font-bold text-[#1E3A8A]">
                    Current: {selectedBooking.verificationStatus || 'Unverified'}
                  </span>
                </div>
                <p className="text-xs text-[#1E40AF]">
                  Verify verbally or by mobility assessment. Never collect Aadhaar numbers or identity document photos.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={verifStatus}
                    onChange={(e) => setVerifStatus(e.target.value as VerificationStatus)}
                    className="min-h-[40px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
                  >
                    <option value="Verified">Verified</option>
                    <option value="Flagged">Flagged for Review</option>
                    <option value="Unverified">Unverified</option>
                  </select>
                  <select
                    value={verifMethod}
                    onChange={(e) => setVerifMethod(e.target.value as VerificationMethod)}
                    className="min-h-[40px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
                  >
                    <option value="Verbal Confirmation">Verbal Confirmation</option>
                    <option value="Visual Mobility Assessment">Visual Mobility Assessment</option>
                    <option value="Companion Confirmation">Companion Confirmation</option>
                    <option value="Existing Booking Reference">Existing Booking Reference</option>
                    <option value="Other">Other (Non-ID)</option>
                  </select>
                  <input
                    type="text"
                    value={verifNotes}
                    onChange={(e) => setVerifNotes(e.target.value)}
                    placeholder="Short assessment note (no Aadhaar / ID #)"
                    className="min-h-[40px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-4 text-xs font-semibold text-[#0F2B46]">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={verifEligible}
                        onChange={(e) => setVerifEligible(e.target.checked)}
                        className="w-4 h-4 accent-[#0D6E6E]"
                      />
                      <span>Assistance Eligibility Confirmed</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-red-800">
                      <input
                        type="checkbox"
                        checked={verifSuspicious}
                        onChange={(e) => setVerifSuspicious(e.target.checked)}
                        className="w-4 h-4 accent-red-700"
                      />
                      <span>Flag Suspicious / Discrepancy</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-[#0F2B46] text-white text-xs font-bold hover:bg-[#173D63] cursor-pointer"
                  >
                    Save Verification &amp; Audit Log
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB: WALK-IN & OFFLINE REGISTRATION */}
      {activeTab === 'walkin' && (
        <form
          onSubmit={handleWalkInOrOfflineSubmit}
          className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6EDF3]">
            <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
              <Footprints className="w-5 h-5 text-[#0D6E6E]" />
              <span>
                {!isOnline || forceOfflineMode
                  ? 'Offline Station Registration (IndexedDB Pending Queue)'
                  : 'Desk Walk-In Registration (Live Walk-In Quota)'}
              </span>
            </h2>
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="stationId" className="font-semibold text-[#486581]">
                Station ID:
              </label>
              <input
                id="stationId"
                type="text"
                value={stationId}
                onChange={(e) => setStationId(e.target.value)}
                className="w-28 px-2 py-1 border border-[#BCCCDC] rounded font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="text"
              required
              value={wName}
              onChange={(e) => setWName(e.target.value)}
              placeholder="Pilgrim Full Name *"
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
            />
            <input
              type="tel"
              required
              value={wMobile}
              onChange={(e) => setWMobile(e.target.value)}
              placeholder="10-Digit Mobile *"
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm font-mono"
            />
            <input
              type="number"
              required
              value={wAge}
              onChange={(e) => setWAge(e.target.value)}
              placeholder="Age"
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
            />
            <input
              type="date"
              required
              min={eventSettings.startDate}
              max={eventSettings.endDate}
              value={wVisitDate}
              onChange={(e) => setWVisitDate(e.target.value)}
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
              title="Visit Date (Godavari Pushkaralu 2027)"
            />
            <select
              value={wGhatId}
              onChange={(e) => setWGhatId(e.target.value)}
              disabled={assignedGhats.length <= 1}
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white disabled:bg-[#F4F7FA]"
            >
              {(assignedGhats.length > 0 ? assignedGhats : ghats).map((g) => (
                <option key={g.ghatId} value={g.ghatId}>
                  {g.name}
                </option>
              ))}
            </select>
            <select
              value={wSession}
              onChange={(e) => setWSession(e.target.value as SessionType)}
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
            >
              <option value="morning">Morning Session (Auto 30m Window)</option>
              <option value="afternoon">Afternoon Session (Auto 30m Window)</option>
            </select>
            <select
              value={wPilgrimsCount}
              onChange={(e) => setWPilgrimsCount(Number(e.target.value))}
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
            >
              <option value={1}>1 Pilgrim</option>
              <option value={2}>2 Pilgrims</option>
              <option value={3}>3 Pilgrims</option>
              <option value={4}>4 Pilgrims</option>
            </select>
            <select
              value={wCompanion}
              onChange={(e) =>
                setWCompanion(e.target.value as CompanionPreference)
              }
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
            >
              <option value="family_companion">One Family Companion</option>
              <option value="sahaya_volunteer">SAHAYA Volunteer Squad</option>
            </select>
            <input
              type="text"
              value={wEmergName}
              onChange={(e) => setWEmergName(e.target.value)}
              placeholder="Emergency Contact Name"
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
            />
            <input
              type="tel"
              value={wEmergPhone}
              onChange={(e) => setWEmergPhone(e.target.value)}
              placeholder="Emergency Contact Phone"
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm font-mono"
            />
            <input
              type="text"
              value={wMobility}
              onChange={(e) => setWMobility(e.target.value)}
              placeholder="Mobility notes (optional)"
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm md:col-span-2"
            />
            <label className="flex items-center gap-2 text-sm font-semibold text-[#0F2B46]">
              <input
                type="checkbox"
                checked={wWheelchair}
                onChange={(e) => setWWheelchair(e.target.checked)}
                className="w-4 h-4 accent-[#0D6E6E]"
              />
              <span>Wheelchair Required</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="px-6 py-3 rounded-lg bg-[#0F2B46] text-white font-bold text-sm hover:bg-[#173D63] cursor-pointer"
          >
            {!isOnline || forceOfflineMode
              ? `Save Offline Record (Quota max ${eventSettings.offlineStationQuotaLimit} / station)`
              : 'Register Walk-In via Central Booking Engine'}
          </button>
        </form>
      )}

      {/* TAB: STAGE 4E COMPLETE IVR PILGRIM DETAILS */}
      {activeTab === 'ivr_complete' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#0F2B46]">
                  Complete IVR Keypad Booking Profiles
                </h2>
                <p className="text-xs text-[#486581]">
                  Pilgrims who booked via keypad without typing a name or emergency contact appear here. Completing their details preserves the original Booking ID.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void loadIncompleteIvrQueue()}
                className="px-4 py-2 rounded-lg bg-[#0D6E6E] text-white text-xs font-bold hover:bg-[#0A5757] cursor-pointer"
              >
                Refresh Incomplete IVR List
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                    <th className="py-2.5 px-3">Booking ID</th>
                    <th className="py-2.5 px-3">Mobile</th>
                    <th className="py-2.5 px-3">Date &amp; Window</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF3]">
                  {(ivrQueue.length > 0
                    ? ivrQueue
                    : bookings.filter(
                        (b) =>
                          b.profileIncomplete === true ||
                          String(b.pilgrimName || '').includes('Details Pending')
                      )
                  ).map((b) => (
                    <tr key={b.bookingId}>
                      <td className="py-2.5 px-3 font-mono font-bold text-[#0F2B46]">
                        {b.bookingId}
                      </td>
                      <td className="py-2.5 px-3 font-mono">{b.mobile}</td>
                      <td className="py-2.5 px-3">
                        {b.visitDate} · {b.arrivalWindow}
                      </td>
                      <td className="py-2.5 px-3">
                        <BookingStatusLabel status={b.status} />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setIvrTarget(b);
                            setIvrName(
                              b.pilgrimName.includes('Details Pending')
                                ? ''
                                : b.pilgrimName
                            );
                            setIvrAge(String(b.age || 68));
                            setIvrEmergName(
                              b.emergencyContactName.includes('Pending')
                                ? ''
                                : b.emergencyContactName
                            );
                            setIvrEmergPhone(
                              b.emergencyContactPhone === b.mobile
                                ? ''
                                : b.emergencyContactPhone
                            );
                            setIvrMobility(b.mobilityRequirements || '');
                          }}
                          className="px-3 py-1.5 rounded bg-[#0F2B46] text-white text-xs font-semibold cursor-pointer"
                        >
                          Complete Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {ivrTarget && (
            <form
              onSubmit={handleCompleteIvrSubmit}
              className="bg-white border-2 border-[#0D6E6E] rounded-xl p-6 space-y-4 max-w-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#0F2B46]">
                  Completing IVR Booking {ivrTarget.bookingId} (Mobile: {ivrTarget.mobile})
                </h3>
                <button
                  type="button"
                  onClick={() => setIvrTarget(null)}
                  className="text-xs font-semibold text-[#486581]"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={ivrName}
                  onChange={(e) => setIvrName(e.target.value)}
                  placeholder="Pilgrim Full Name *"
                  className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
                />
                <input
                  type="number"
                  value={ivrAge}
                  onChange={(e) => setIvrAge(e.target.value)}
                  placeholder="Age"
                  className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
                />
                <input
                  type="text"
                  required
                  value={ivrEmergName}
                  onChange={(e) => setIvrEmergName(e.target.value)}
                  placeholder="Emergency Contact Name *"
                  className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
                />
                <input
                  type="tel"
                  required
                  value={ivrEmergPhone}
                  onChange={(e) => setIvrEmergPhone(e.target.value)}
                  placeholder="Emergency 10-Digit Phone *"
                  className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm font-mono"
                />
                <input
                  type="text"
                  value={ivrMobility}
                  onChange={(e) => setIvrMobility(e.target.value)}
                  placeholder="Updated Mobility Notes (optional)"
                  className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 rounded-lg bg-[#0D6E6E] text-white font-bold text-sm hover:bg-[#0A5757] cursor-pointer"
              >
                Save Completed Details &amp; Verify Pilgrim
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB: WAITLIST & LATE ARRIVALS */}
      {activeTab === 'waitlist_late' && (
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#0F2B46]">
            Waitlist Queue &amp; Late Arrivals
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                  <th className="py-3 px-3">Booking ID</th>
                  <th className="py-3 px-3">Pilgrim</th>
                  <th className="py-3 px-3">Ghat &amp; Slot</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EDF3]">
                {bookings
                  .filter(
                    (b) =>
                      b.status === 'Waitlisted' ||
                      b.status === 'Pending Allocation' ||
                      b.status === 'Rescheduling Required' ||
                      b.status === 'Allocation Failed / Staff Review Required' ||
                      b.checkinStatus === 'Late Arrival'
                  )
                  .map((b) => (
                    <tr key={b.bookingId}>
                      <td className="py-3 px-3 font-mono font-semibold">
                        {b.bookingId}
                      </td>
                      <td className="py-3 px-3">
                        {b.pilgrimName} · {b.mobile}
                      </td>
                      <td className="py-3 px-3 tabular-nums">
                        {b.ghatName.split('(')[0]} · {b.visitDate} ({b.arrivalWindow})
                      </td>
                      <td className="py-3 px-3">
                        <BookingStatusLabel status={b.status} />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBooking(b);
                            setQrInput(b.bookingId);
                            setActiveTab('lookup_checkin');
                          }}
                          className="px-3 py-1.5 rounded bg-[#0D6E6E] text-white text-xs font-semibold cursor-pointer"
                        >
                          Allocate / Reschedule
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: WHEELCHAIR STATUS */}
      {activeTab === 'wheelchairs' && (
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#0F2B46]">
            Wheelchair Station Status
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                  <th className="py-3 px-3">Asset ID</th>
                  <th className="py-3 px-3">Ghat</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Current Booking</th>
                  <th className="py-3 px-3 text-right">Quick Transition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EDF3]">
                {wheelchairs.map((wc) => (
                  <tr key={wc.assetId}>
                    <td className="py-3 px-3 font-mono font-bold text-[#0F2B46]">
                      {wc.assetId}
                    </td>
                    <td className="py-3 px-3">{wc.ghatName.split('(')[0]}</td>
                    <td className="py-3 px-3 font-semibold text-[#0D6E6E]">
                      {wc.status}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs">
                      {wc.currentBookingId || '—'}
                    </td>
                    <td className="py-3 px-3 text-right space-x-2">
                      {wc.status === 'Issued' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleWheelchairTransition(wc, 'Returned')}
                          className="px-3 py-1.5 rounded bg-[#0F2B46] text-white text-xs font-semibold cursor-pointer"
                        >
                          Mark Returned
                        </button>
                      )}
                      {wc.status === 'Returned' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleWheelchairTransition(wc, 'Inspection')}
                          className="px-3 py-1.5 rounded bg-[#0D6E6E] text-white text-xs font-semibold cursor-pointer"
                        >
                          Send to Inspection
                        </button>
                      )}
                      {wc.status === 'Inspection' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleWheelchairTransition(wc, 'Available')}
                            className="px-3 py-1.5 rounded bg-[#15803D] text-white text-xs font-semibold cursor-pointer"
                          >
                            Approve Available
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleWheelchairTransition(wc, 'Damaged')}
                            className="px-3 py-1.5 rounded bg-red-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Mark Damaged
                          </button>
                        </>
                      )}
                      {(wc.status === 'Damaged' || wc.status === 'Missing') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleWheelchairTransition(wc, 'Under Maintenance')}
                          className="px-3 py-1.5 rounded bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Move to Maintenance
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: GHAT-SCOPED AUDIT TRAIL */}
      {activeTab === 'audit_trail' && (
        <AuditTimelinePanel
          scope="helpdesk"
          ghats={ghats}
          assignedGhatId={assignedGhatId}
        />
      )}

      {/* TAB: OFFLINE REGISTRATION & PENDING SYNCHRONISATION */}
      {activeTab === 'offline_sync' && (
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
                <CloudOff className="w-5 h-5 text-[#0D6E6E]" />
                <span>Offline IndexedDB Queue &amp; Synchronisation</span>
              </h2>
              <p className="text-sm text-[#486581] mt-0.5">
                Persisted locally across page refreshes. Approved station quota cap:{' '}
                <strong className="font-mono">
                  {eventSettings.offlineStationQuotaLimit}
                </strong>{' '}
                pending records per station. Records remain Pending Sync until Firestore allocation succeeds.
              </p>
            </div>
            <button
              type="button"
              disabled={!isOnline || isSyncingOffline || pendingOfflineCount === 0}
              onClick={async () => {
                const res = await syncOfflineQueue();
                setFeedback({
                  type: res.conflicts > 0 || res.failed > 0 ? 'err' : 'ok',
                  text: `Sync complete: ${res.synced} synced, ${res.conflicts} conflicts, ${res.failed} failed.`,
                });
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0D6E6E] text-white text-sm font-semibold hover:bg-[#0A5757] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncingOffline ? 'animate-spin' : ''}`}
              />
              <span>
                {isSyncingOffline ? 'Synchronising...' : 'Sync Pending Queue Now'}
              </span>
            </button>
          </div>

          {offlineDrafts.length === 0 ? (
            <div className="p-8 text-center rounded-lg bg-[#F7F9FB] border border-[#E6EDF3] text-sm text-[#627D98]">
              No offline records in IndexedDB. Toggle &quot;Simulate Offline Mode&quot; and submit a Walk-In registration to test offline persistence and sync.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                    <th className="py-3 px-3">Offline Request ID</th>
                    <th className="py-3 px-3">Station</th>
                    <th className="py-3 px-3">Pilgrim</th>
                    <th className="py-3 px-3">Sync Status</th>
                    <th className="py-3 px-3">Server Result</th>
                    <th className="py-3 px-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF3]">
                  {offlineDrafts.map((d) => (
                    <tr key={d.offlineRequestId}>
                      <td className="py-3 px-3 font-mono text-xs font-semibold">
                        {d.offlineRequestId}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs">{d.stationId}</td>
                      <td className="py-3 px-3">
                        {d.payload.pilgrimName} ({d.payload.mobile})
                      </td>
                      <td className="py-3 px-3">
                        {d.syncStatus === 'synced' ? (
                          <span className="inline-flex items-center gap-1 text-[#15803D] font-semibold">
                            <CheckCircle2 className="w-4 h-4" /> Synced
                          </span>
                        ) : (
                          <span className="font-semibold text-[#B45309] capitalize">
                            {d.syncStatus === 'pending'
                              ? 'Pending Sync'
                              : d.syncStatus}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {d.syncedBookingId ? (
                          <span className="font-mono text-[#0F2B46]">
                            {d.syncedBookingId} (PIN {d.syncedBookingPin}) —{' '}
                            {d.syncedStatus}
                          </span>
                        ) : (
                          <span className="text-[#991B1B]">{d.lastError || 'Awaiting server allocation'}</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await removeOfflineDraft(d.offlineRequestId);
                            await refreshOfflineDrafts();
                          }}
                          className="p-1.5 text-[#627D98] hover:text-[#B91C1C] cursor-pointer"
                          aria-label="Delete draft"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: INCIDENT ESCALATION */}
      {activeTab === 'incident' && (
        <form
          onSubmit={handleIncidentSubmit}
          className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-5 max-w-2xl"
        >
          <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-[#B91C1C]" />
            <span>Escalate Help Desk Incident</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <select
              value={incGhatId}
              onChange={(e) => setIncGhatId(e.target.value)}
              disabled={assignedGhats.length <= 1}
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white disabled:bg-[#F4F7FA]"
            >
              {(assignedGhats.length > 0 ? assignedGhats : ghats).map((g) => (
                <option key={g.ghatId} value={g.ghatId}>
                  {g.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={incBookingId}
              onChange={(e) => setIncBookingId(e.target.value)}
              placeholder="Related Booking ID (optional)"
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm font-mono"
            />
            <select
              value={incCategory}
              onChange={(e) => setIncCategory(e.target.value)}
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
            >
              <option>Mobility / Wheelchair Delay</option>
              <option>Medical Assistance Needed</option>
              <option>Crowd Bottleneck at Ramp</option>
              <option>Missing Companion / Lost Pilgrim</option>
              <option>Water Safety / Slippery Pathway</option>
            </select>
            <select
              value={incSeverity}
              onChange={(e) => setIncSeverity(e.target.value as IncidentSeverity)}
              className="min-h-[44px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>
          <textarea
            required
            rows={4}
            maxLength={600}
            value={incDesc}
            onChange={(e) => setIncDesc(e.target.value)}
            placeholder="Describe exact location, pilgrim requirement, and immediate escalation needed..."
            className="w-full p-3 border border-[#BCCCDC] rounded-lg text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-6 py-3 rounded-lg bg-[#B91C1C] text-white font-bold text-sm hover:bg-[#991B1B] cursor-pointer"
          >
            Submit Escalation to Zone Coordinator
          </button>
        </form>
      )}
    </div>
  );
};
