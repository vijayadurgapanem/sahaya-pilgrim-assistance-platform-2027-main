import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  MapPinned,
  Shield,
  Users,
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
  assignVolunteerToBooking,
  confirmAdvanceThreeDayApi,
  releaseVolunteerTaskApi,
  reportIncident,
  updateGhatOperationalState,
  updateIncidentStatus,
  updateWheelchairCustodyApi,
} from '../../services/bookingEngine';
import type {
  BookingRecord,
  GhatStatus,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  SessionType,
  SlotCapacity,
  StaffUserProfile,
  WheelchairAsset,
  WheelchairAssetStatus,
} from '../../types/sahaya';
import { AuditTimelinePanel } from '../AuditTimelinePanel';
import { BookingStatusLabel, GhatStatusLabel } from '../StatusIndicator';

type CoordTab =
  | 'bookings'
  | 'ghats_capacity'
  | 'wheelchairs'
  | 'incidents'
  | 'audit_trail';

const ALL_WC_STATES: WheelchairAssetStatus[] = [
  'Available',
  'Reserved',
  'Issued',
  'Returned',
  'Inspection',
  'Needs Cleaning',
  'Damaged',
  'Missing',
  'Under Maintenance',
];

export const ZoneCoordinatorDashboard: React.FC = () => {
  const {
    user,
    authReady,
    staffProfile,
    ghats,
    eventSettings,
    refreshPublicData,
  } = useSahaya();

  const assignedZoneId = staffProfile?.assignedZoneId || '';
  const zoneGhats = useMemo(
    () => ghats.filter((g) => g.zoneId === assignedZoneId),
    [ghats, assignedZoneId]
  );

  const [activeTab, setActiveTab] = useState<CoordTab>('bookings');
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [wheelchairs, setWheelchairs] = useState<WheelchairAsset[]>([]);
  const [zoneStaff, setZoneStaff] = useState<StaffUserProfile[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [slots, setSlots] = useState<SlotCapacity[]>([]);
  const [slotFilterDate, setSlotFilterDate] = useState(eventSettings.startDate);
  const [slotFilterSession, setSlotFilterSession] =
    useState<SessionType>('morning');
  const [ghatFilter, setGhatFilter] = useState('all');

  // Escalate to Main Admin form
  const [escGhatId, setEscGhatId] = useState('');
  const [escSeverity, setEscSeverity] = useState<IncidentSeverity>('High');
  const [escCategory, setEscCategory] = useState('Crowd Safety / Ghat Suspension');
  const [escDesc, setEscDesc] = useState('');

  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const actor = useMemo(
    () => ({
      uid: user?.uid || 'coordinator',
      name:
        staffProfile?.displayName ||
        user?.displayName ||
        'Zone / Ghat Coordinator',
      role: 'zoneCoordinator',
    }),
    [user, staffProfile]
  );

  useEffect(() => {
    setSlotFilterDate(eventSettings.startDate);
  }, [eventSettings.startDate]);

  useEffect(() => {
    if (!escGhatId && zoneGhats.length > 0) {
      setEscGhatId(zoneGhats[0].ghatId);
    }
  }, [zoneGhats, escGhatId]);

  useEffect(() => {
    if (!authReady || !user || !assignedZoneId) return;

    // Strictly zone-scoped queries matching Firestore security rules
    const unsubB = onSnapshot(
      query(
        collection(db, 'bookings'),
        where('zoneId', '==', assignedZoneId),
        limit(150)
      ),
      (s) => {
        const list = s.docs.map((d) => d.data() as BookingRecord);
        list.sort((a, b) =>
          String(b.visitDate || '').localeCompare(String(a.visitDate || ''))
        );
        setBookings(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
    );

    const unsubW = onSnapshot(
      query(
        collection(db, 'wheelchairs'),
        where('zoneId', '==', assignedZoneId),
        limit(120)
      ),
      (s) => setWheelchairs(s.docs.map((d) => d.data() as WheelchairAsset)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'wheelchairs')
    );

    const unsubU = onSnapshot(
      query(
        collection(db, 'staffUsers'),
        where('assignedZoneId', '==', assignedZoneId),
        limit(100)
      ),
      (s) => setZoneStaff(s.docs.map((d) => d.data() as StaffUserProfile)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'staffUsers')
    );

    const unsubI = onSnapshot(
      query(
        collection(db, 'incidents'),
        where('zoneId', '==', assignedZoneId),
        limit(100)
      ),
      (s) => setIncidents(s.docs.map((d) => d.data() as IncidentRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'incidents')
    );

    return () => {
      unsubB();
      unsubW();
      unsubU();
      unsubI();
    };
  }, [authReady, user, assignedZoneId]);

  useEffect(() => {
    if (!authReady || !user || !assignedZoneId) return;
    const unsubS = onSnapshot(
      query(
        collection(db, 'slotCapacities'),
        where('visitDate', '==', slotFilterDate),
        limit(120)
      ),
      (s) => {
        const zoneGhatIds = new Set(zoneGhats.map((g) => g.ghatId));
        setSlots(
          s.docs
            .map((d) => d.data() as SlotCapacity)
            .filter((slot) => zoneGhatIds.has(slot.ghatId))
        );
      },
      () => {}
    );
    return unsubS;
  }, [authReady, user, assignedZoneId, slotFilterDate, zoneGhats]);

  const activeVolunteers = useMemo(
    () =>
      zoneStaff.filter(
        (s) =>
          s.active &&
          s.role === 'volunteer' &&
          s.assignedZoneId === assignedZoneId
      ),
    [zoneStaff, assignedZoneId]
  );

  const visibleBookings = useMemo(() => {
    if (ghatFilter === 'all') return bookings;
    return bookings.filter((b) => b.ghatId === ghatFilter);
  }, [bookings, ghatFilter]);

  const filteredSlots = useMemo(
    () =>
      slots
        .filter((s) => s.session === slotFilterSession)
        .sort((a, b) => a.windowIndex - b.windowIndex),
    [slots, slotFilterSession]
  );

  if (!assignedZoneId) {
    return (
      <div className="bg-white border border-[#FCA5A5] rounded-xl p-6 text-sm text-[#991B1B]">
        No zone is currently assigned to your coordinator account. Contact Main Admin to set your assigned zone.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#0D6E6E]">
            Interface 2 · Zone-Scoped Operations ({assignedZoneId})
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2B46]">
            Zone / Ghat Coordinator Dashboard
          </h1>
        </div>
      </div>

      <div className="p-3.5 rounded-xl bg-[#F0F7FF] border border-[#BFDBFE] flex items-center gap-2.5 text-xs sm:text-sm text-[#1E3A8A]">
        <Shield className="w-4 h-4 text-[#1D4ED8] shrink-0" />
        <span>
          Zone-scoped access enforced in Firestore rules &amp; backend API: You manage only bookings, volunteers, wheelchairs, incidents, and safety suspensions within{' '}
          <strong>{assignedZoneId}</strong> ({zoneGhats.length} assigned Ghat
          {zoneGhats.length === 1 ? '' : 's'}).
        </span>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#627D98]">Zone Bookings</p>
          <p className="text-2xl font-bold text-[#0F2B46] mt-1 tabular-nums">
            {bookings.length}
          </p>
        </div>
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#627D98]">Zone Volunteers</p>
          <p className="text-2xl font-bold text-[#0D6E6E] mt-1 tabular-nums">
            {activeVolunteers.length}
          </p>
        </div>
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#627D98]">Zone Wheelchairs</p>
          <p className="text-2xl font-bold text-[#0F2B46] mt-1 tabular-nums">
            {wheelchairs.filter((w) => w.status === 'Available').length} /{' '}
            {wheelchairs.length}
          </p>
        </div>
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#627D98]">Open Incidents</p>
          <p className="text-2xl font-bold text-[#B91C1C] mt-1 tabular-nums">
            {incidents.filter((i) => i.status !== 'Resolved').length}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#D8E2EC] pb-3">
        {(
          [
            { id: 'bookings', label: 'Bookings & Volunteer Dispatch' },
            { id: 'ghats_capacity', label: 'Assigned Ghats & Capacity' },
            { id: 'wheelchairs', label: 'Wheelchair Custody' },
            { id: 'incidents', label: 'Incidents & Escalation' },
            { id: 'audit_trail', label: 'Zone Audit Trail' },
          ] as Array<{ id: CoordTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setFeedback(null);
            }}
            className={`px-4 py-2.5 min-h-[42px] rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#0F2B46] text-white'
                : 'bg-white border border-[#D8E2EC] text-[#334E68] hover:border-[#0F2B46]'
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

      {/* TAB 1: LOCAL BOOKINGS & VOLUNTEER DISPATCH */}
      {activeTab === 'bookings' && (
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#0D6E6E]" />
              <span>Assigned Zone Booking Queue ({visibleBookings.length})</span>
            </h2>
            <select
              value={ghatFilter}
              onChange={(e) => setGhatFilter(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 border border-[#BCCCDC] rounded-lg text-xs font-semibold bg-white"
            >
              <option value="all">All Assigned Zone Ghats</option>
              {zoneGhats.map((g) => (
                <option key={g.ghatId} value={g.ghatId}>
                  {g.name.split('(')[0]}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                  <th className="py-3 px-3">Booking / Type</th>
                  <th className="py-3 px-3">Pilgrim / Count</th>
                  <th className="py-3 px-3">Ghat &amp; Window</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Volunteer Dispatch (Sanitized Task)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EDF3]">
                {visibleBookings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#627D98]">
                      No bookings found in {assignedZoneId}.
                    </td>
                  </tr>
                ) : (
                  visibleBookings.map((b) => (
                    <tr key={b.bookingId}>
                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-[#0F2B46]">
                          {b.bookingId}
                        </div>
                        <div className="text-xs text-[#627D98] uppercase">
                          {b.bookingType} · {b.channel}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#0F2B46]">
                          {b.pilgrimName}
                        </div>
                        <div className="text-xs text-[#627D98]">
                          Pilgrims: {b.pilgrimsCount}
                          {b.wheelchairRequired ? ' · Wheelchair' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-[#0F2B46]">
                          {b.ghatName.split('(')[0]}
                        </div>
                        <div className="text-xs text-[#486581] tabular-nums">
                          {b.visitDate} · {b.arrivalWindow}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <BookingStatusLabel status={b.status} />
                      </td>
                      <td className="py-3 px-3">
                        {b.companionPreference === 'sahaya_volunteer' ? (
                          <div className="space-y-1">
                            <select
                              disabled={busy}
                              value={b.assignedVolunteerUid || ''}
                              onChange={async (e) => {
                                const vol = activeVolunteers.find(
                                  (v) => v.uid === e.target.value
                                );
                                if (!vol) return;
                                setBusy(true);
                                setFeedback(null);
                                try {
                                  await assignVolunteerToBooking(
                                    b,
                                    {
                                      uid: vol.uid,
                                      displayName: vol.displayName,
                                    },
                                    actor
                                  );
                                  setFeedback({
                                    type: 'ok',
                                    text: `Dispatched ${vol.displayName} to ${b.bookingId} via sanitized volunteer task.`,
                                  });
                                } catch (err) {
                                  setFeedback({
                                    type: 'err',
                                    text:
                                      err instanceof Error
                                        ? err.message
                                        : 'Volunteer dispatch failed.',
                                  });
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="min-h-[36px] px-2 py-1 border border-[#BCCCDC] rounded text-xs bg-white"
                            >
                              <option value="">-- Assign Zone Volunteer --</option>
                              {activeVolunteers.map((v) => (
                                <option key={v.uid} value={v.uid}>
                                  {v.displayName} ({v.availability})
                                </option>
                              ))}
                            </select>
                            {b.assignedVolunteerName && (
                              <div className="flex items-center gap-2">
                                <p className="text-[11px] text-[#0D6E6E] font-semibold">
                                  {b.assignedVolunteerName} · {b.volunteerTaskStatus}
                                </p>
                                {b.volunteerTaskStatus !== 'Completed' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      setBusy(true);
                                      setFeedback(null);
                                      try {
                                        const res = await releaseVolunteerTaskApi(
                                          `TASK-${b.bookingId}`
                                        );
                                        setFeedback({
                                          type: res.ok ? 'ok' : 'err',
                                          text: res.ok
                                            ? `Released volunteer from ${b.bookingId}.`
                                            : res.reason || 'Release failed.',
                                        });
                                      } finally {
                                        setBusy(false);
                                      }
                                    }}
                                    className="text-[11px] font-bold text-red-700 hover:underline cursor-pointer"
                                  >
                                    Release
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-[#627D98]">
                            Family Companion
                          </span>
                        )}
                        {b.status === 'Pending Allocation' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setFeedback(null);
                              try {
                                const res = await confirmAdvanceThreeDayApi(
                                  b.bookingId,
                                  b.isDemo === true
                                );
                                setFeedback({
                                  type: res.ok ? 'ok' : 'err',
                                  text: res.ok
                                    ? `Confirmed ${b.bookingId} and issued signed QR pass.`
                                    : res.reason || 'Confirmation not yet eligible.',
                                });
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="mt-1.5 inline-block px-2.5 py-1 rounded bg-[#0D6E6E] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirm (3-Day)
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ASSIGNED GHATS, CAPACITY & LOCAL SAFETY SUSPENSION */}
      {activeTab === 'ghats_capacity' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {zoneGhats.map((g) => (
              <CoordinatorGhatCard
                key={g.ghatId}
                ghat={g}
                onSave={async (updates) => {
                  setBusy(true);
                  setFeedback(null);
                  try {
                    const res = await updateGhatOperationalState(
                      g,
                      updates,
                      actor
                    );
                    if (res.ok) {
                      await refreshPublicData();
                      setFeedback({
                        type: 'ok',
                        text: `Updated safety & allocation status for ${g.name}.`,
                      });
                    } else {
                      setFeedback({
                        type: 'err',
                        text: res.error || 'Failed to update Ghat status.',
                      });
                    }
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            ))}
          </div>

          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-[#0D6E6E]" />
                <span>Assigned Zone Arrival-Window Capacity</span>
              </h2>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={slotFilterDate}
                  min={eventSettings.startDate}
                  max={eventSettings.endDate}
                  onChange={(e) => setSlotFilterDate(e.target.value)}
                  className="min-h-[38px] px-2.5 py-1 border border-[#BCCCDC] rounded-lg text-xs"
                />
                <select
                  value={slotFilterSession}
                  onChange={(e) =>
                    setSlotFilterSession(e.target.value as SessionType)
                  }
                  className="min-h-[38px] px-2.5 py-1 border border-[#BCCCDC] rounded-lg text-xs bg-white"
                >
                  <option value="morning">Morning</option>
                  <option value="afternoon">Afternoon</option>
                </select>
              </div>
            </div>

            {filteredSlots.length === 0 ? (
              <p className="text-sm text-[#627D98]">
                No live slot usage recorded yet for {slotFilterDate} ({slotFilterSession}) in {assignedZoneId}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                      <th className="py-2.5 px-3">Ghat</th>
                      <th className="py-2.5 px-3">Window</th>
                      <th className="py-2.5 px-3">Advance (Pilgrims)</th>
                      <th className="py-2.5 px-3">Walk-In (Pilgrims)</th>
                      <th className="py-2.5 px-3">Total / Max</th>
                      <th className="py-2.5 px-3">WC Pool</th>
                      <th className="py-2.5 px-3">Vol Pool</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EDF3] tabular-nums">
                    {filteredSlots.map((s) => (
                      <tr key={s.slotKey}>
                        <td className="py-2.5 px-3 font-mono">{s.ghatId}</td>
                        <td className="py-2.5 px-3 font-semibold text-[#0F2B46]">
                          {s.arrivalWindow}
                        </td>
                        <td className="py-2.5 px-3">
                          {s.advanceUsed}/{s.advanceQuota}
                        </td>
                        <td className="py-2.5 px-3">
                          {s.walkInUsed}/{s.walkInQuota}
                        </td>
                        <td className="py-2.5 px-3 font-bold">
                          {s.advanceUsed + s.walkInUsed}/{s.approvedMaxCapacity}
                        </td>
                        <td className="py-2.5 px-3">
                          {s.wheelchairReserved}/{s.wheelchairPool}
                        </td>
                        <td className="py-2.5 px-3">
                          {s.volunteerReserved}/{s.volunteerPool}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ZONE WHEELCHAIR INVENTORY & CUSTODY */}
      {activeTab === 'wheelchairs' && (
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#0F2B46]">
            Zone Wheelchair Fleet &amp; Custody ({wheelchairs.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                  <th className="py-2.5 px-3">Asset ID</th>
                  <th className="py-2.5 px-3">Ghat</th>
                  <th className="py-2.5 px-3">Current Booking</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Update Custody</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EDF3]">
                {wheelchairs.map((wc) => (
                  <tr key={wc.assetId}>
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F2B46]">
                      {wc.assetId}
                    </td>
                    <td className="py-2.5 px-3">{wc.ghatName.split('(')[0]}</td>
                    <td className="py-2.5 px-3 font-mono text-xs">
                      {wc.currentBookingId || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{wc.status}</td>
                    <td className="py-2.5 px-3">
                      <select
                        value={wc.status}
                        disabled={busy}
                        onChange={async (e) => {
                          const next = e.target.value as WheelchairAssetStatus;
                          setBusy(true);
                          setFeedback(null);
                          try {
                            const res = await updateWheelchairCustodyApi(wc.assetId, {
                              nextStatus: next,
                              bookingId: wc.currentBookingId || undefined,
                            });
                            setFeedback({
                              type: res.ok ? 'ok' : 'err',
                              text: res.ok
                                ? `Wheelchair ${wc.assetId} updated to ${next}.`
                                : res.reason || 'Custody rule rejected this transition.',
                            });
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-[36px] px-2 py-1 border border-[#BCCCDC] rounded text-xs bg-white"
                      >
                        {ALL_WC_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: ZONE-SCOPED IMMUTABLE AUDIT TRAIL */}
      {activeTab === 'audit_trail' && (
        <AuditTimelinePanel
          scope="zoneCoordinator"
          ghats={ghats}
          assignedZoneId={assignedZoneId}
        />
      )}

      {/* TAB 4: ZONE INCIDENTS & MAIN ADMIN ESCALATION */}
      {activeTab === 'incidents' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C]" />
              <span>Local Zone Incidents ({incidents.length})</span>
            </h2>
            {incidents.length === 0 ? (
              <p className="text-sm text-[#627D98] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                <span>No active incidents in {assignedZoneId}.</span>
              </p>
            ) : (
              <div className="space-y-3">
                {incidents.map((inc) => (
                  <CoordinatorIncidentRow
                    key={inc.incidentId}
                    incident={inc}
                    onUpdate={async (st, notes) => {
                      await updateIncidentStatus(inc, st, notes, actor);
                      setFeedback({
                        type: 'ok',
                        text: `Incident ${inc.incidentId} updated to ${st}.`,
                      });
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!escDesc.trim() || zoneGhats.length === 0) return;
              const targetGhat =
                zoneGhats.find((g) => g.ghatId === escGhatId) || zoneGhats[0];
              setBusy(true);
              try {
                const incId = await reportIncident(
                  {
                    ghatId: targetGhat.ghatId,
                    ghatName: targetGhat.name,
                    zoneId: targetGhat.zoneId,
                    category: escCategory,
                    severity: escSeverity,
                    description: `[Escalated to Main Admin] ${escDesc.trim()}`,
                  },
                  actor
                );
                setEscDesc('');
                setFeedback({
                  type: 'ok',
                  text: `Serious incident ${incId} escalated to Main Admin Operations.`,
                });
              } finally {
                setBusy(false);
              }
            }}
            className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4 max-w-2xl"
          >
            <h3 className="text-base font-bold text-[#0F2B46] flex items-center gap-2">
              <MapPinned className="w-4 h-4 text-[#B91C1C]" />
              <span>Escalate Serious Incident to Main Admin</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={escGhatId}
                onChange={(e) => setEscGhatId(e.target.value)}
                className="min-h-[40px] px-2.5 py-1.5 border border-[#BCCCDC] rounded-lg text-xs bg-white"
              >
                {zoneGhats.map((g) => (
                  <option key={g.ghatId} value={g.ghatId}>
                    {g.name.split('(')[0]}
                  </option>
                ))}
              </select>
              <select
                value={escCategory}
                onChange={(e) => setEscCategory(e.target.value)}
                className="min-h-[40px] px-2.5 py-1.5 border border-[#BCCCDC] rounded-lg text-xs bg-white"
              >
                <option>Crowd Safety / Ghat Suspension</option>
                <option>River Current / Flood Alert</option>
                <option>Medical Emergency Escalation</option>
                <option>Wheelchair / Volunteer Shortage</option>
              </select>
              <select
                value={escSeverity}
                onChange={(e) =>
                  setEscSeverity(e.target.value as IncidentSeverity)
                }
                className="min-h-[40px] px-2.5 py-1.5 border border-[#BCCCDC] rounded-lg text-xs bg-white"
              >
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <textarea
              required
              rows={3}
              value={escDesc}
              onChange={(e) => setEscDesc(e.target.value)}
              placeholder="Describe the escalation requiring Main Admin intervention..."
              className="w-full p-3 border border-[#BCCCDC] rounded-lg text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 rounded-lg bg-[#B91C1C] text-white font-bold text-sm hover:bg-[#991B1B] cursor-pointer"
            >
              Escalate to Main Admin
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

const CoordinatorGhatCard: React.FC<{
  ghat: ReturnType<typeof useSahaya>['ghats'][number];
  onSave: (updates: {
    status: GhatStatus;
    bookingsSuspended: boolean;
    suspensionReason: string;
  }) => void;
}> = ({ ghat, onSave }) => {
  const [status, setStatus] = useState<GhatStatus>(ghat.status);
  const [suspended, setSuspended] = useState<boolean>(ghat.bookingsSuspended);
  const [reason, setReason] = useState<string>(ghat.suspensionReason || '');

  return (
    <div className="bg-white border border-[#D8E2EC] rounded-xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-base text-[#0F2B46]">{ghat.name}</h3>
          <p className="text-xs text-[#627D98]">
            Approved Max: {ghat.approvedMaxCapacityPerWindow}/win (Adv{' '}
            {ghat.advanceQuotaPerWindow} / Walk-In {ghat.walkInQuotaPerWindow})
          </p>
        </div>
        <GhatStatusLabel status={status} />
      </div>

      <div className="space-y-3 text-xs">
        <div>
          <label className="block font-semibold text-[#486581] mb-1">
            Local Crowd &amp; Safety Status
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as GhatStatus)}
            className="w-full min-h-[38px] px-2.5 py-1 border border-[#BCCCDC] rounded bg-white"
          >
            <option value="Open">Open</option>
            <option value="Busy">Busy</option>
            <option value="Restricted">Restricted</option>
            <option value="Closed">Closed</option>
            <option value="Safety Alert">Safety Alert</option>
          </select>
        </div>

        <div className="p-3 rounded-lg bg-[#FEF2F2]/70 border border-[#FECACA] space-y-2">
          <label className="flex items-center gap-2 font-bold text-[#991B1B]">
            <input
              type="checkbox"
              checked={suspended}
              onChange={(e) => setSuspended(e.target.checked)}
              className="w-4 h-4 accent-[#B91C1C]"
            />
            <span>Suspend Allocations for this Ghat (Unsafe / Crowded)</span>
          </label>
          {suspended && (
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for local suspension..."
              className="w-full min-h-[36px] px-2.5 py-1 border border-[#FCA5A5] rounded bg-white text-xs"
            />
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() =>
          onSave({
            status,
            bookingsSuspended: suspended,
            suspensionReason: suspended ? reason : '',
          })
        }
        className="px-4 py-2 rounded-lg bg-[#0F2B46] text-white text-xs font-semibold hover:bg-[#173D63] cursor-pointer"
      >
        Update Ghat Safety Status
      </button>
    </div>
  );
};

const CoordinatorIncidentRow: React.FC<{
  incident: IncidentRecord;
  onUpdate: (status: IncidentStatus, notes: string) => void;
}> = ({ incident, onUpdate }) => {
  const [status, setStatus] = useState<IncidentStatus>(incident.status);
  const [notes, setNotes] = useState(incident.resolutionNotes || '');
  return (
    <div className="p-4 rounded-lg border border-[#D8E2EC] bg-[#F7F9FB] space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-mono font-bold text-[#0F2B46]">
            {incident.incidentId}
          </span>{' '}
          · <strong className="text-[#B91C1C]">{incident.severity}</strong> ·{' '}
          <strong>{incident.category}</strong> ({incident.ghatName.split('(')[0]})
        </div>
        <span className="text-[#486581]">
          Reported by {incident.reportedByName} ({incident.reportedByRole})
        </span>
      </div>
      <p className="text-sm text-[#334E68]">{incident.description}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as IncidentStatus)}
          className="min-h-[36px] px-2.5 py-1 border border-[#BCCCDC] rounded bg-white text-xs font-semibold"
        >
          <option value="Open">Open</option>
          <option value="Acknowledged">Acknowledged</option>
          <option value="In Progress">In Progress</option>
          <option value="Resolved">Resolved</option>
        </select>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Coordinator action / resolution notes..."
          className="flex-1 min-w-[200px] min-h-[36px] px-2.5 py-1 border border-[#BCCCDC] rounded bg-white text-xs"
        />
        <button
          type="button"
          onClick={() => onUpdate(status, notes)}
          className="px-3.5 py-2 rounded bg-[#0F2B46] text-white font-semibold cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  );
};
