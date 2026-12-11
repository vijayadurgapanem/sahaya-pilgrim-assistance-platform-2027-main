import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  Database,
  FileText,
  Phone,
  Plus,
  Shield,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { useSahaya } from '../../context/SahayaContext';
import {
  addWheelchairAsset,
  assignVolunteerToBooking,
  clearDemoBookingsSafely,
  confirmAdvanceThreeDayApi,
  fetchRecentAuditLogs,
  getWindowList,
  initializePushkaraluFirestore,
  publishSafetyAdvisory,
  reconcileSlotCapacities,
  releaseVolunteerTaskApi,
  rescheduleBooking,
  saveEventSettings,
  updateGhatOperationalState,
  updateIncidentStatus,
  updateStaffUserRole,
  updateWheelchairCustodyApi,
  upsertStaffDirectoryInvite,
} from '../../services/bookingEngine';
import type {
  BookingRecord,
  GhatStatus,
  IncidentRecord,
  IncidentStatus,
  SafetyAdvisory,
  SessionType,
  SlotCapacity,
  StaffDirectoryInvite,
  StaffRole,
  StaffUserProfile,
  WheelchairAsset,
  WheelchairAssetStatus,
} from '../../types/sahaya';
import { AuditTimelinePanel } from '../AuditTimelinePanel';
import { BookingStatusLabel, GhatStatusLabel } from '../StatusIndicator';

type AdminTab =
  | 'analytics'
  | 'ghats_capacity'
  | 'booking_queue'
  | 'wheelchairs'
  | 'safety_incidents'
  | 'staff_roles'
  | 'event_config'
  | 'audit_logs';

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

export const MainAdminDashboard: React.FC = () => {
  const {
    user,
    authReady,
    staffProfile,
    ghats,
    advisories,
    eventSettings,
    isFirestoreSeeded,
    refreshPublicData,
  } = useSahaya();

  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [wheelchairs, setWheelchairs] = useState<WheelchairAsset[]>([]);
  const [staffList, setStaffList] = useState<StaffUserProfile[]>([]);
  const [directoryInvites, setDirectoryInvites] = useState<StaffDirectoryInvite[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [slots, setSlots] = useState<SlotCapacity[]>([]);
  const [slotFilterDate, setSlotFilterDate] = useState(eventSettings.startDate);
  const [slotFilterSession, setSlotFilterSession] = useState<SessionType>('morning');
  const [queueGhatFilter, setQueueGhatFilter] = useState('all');
  const [queueStatusFilter, setQueueStatusFilter] = useState<'all' | 'attention'>('all');

  // Booking reschedule / review modal state
  const [reviewBooking, setReviewBooking] = useState<BookingRecord | null>(null);
  const [reschedGhatId, setReschedGhatId] = useState(ghats[0]?.ghatId || 'ghat-pushkar');
  const [reschedDate, setReschedDate] = useState(eventSettings.startDate);
  const [reschedSession, setReschedSession] = useState<SessionType>('morning');
  const [reschedWindowIdx, setReschedWindowIdx] = useState(0);

  const [auditLogs, setAuditLogs] = useState<
    Array<{
      logId: string;
      action: string;
      entityType: string;
      entityId: string;
      actorName: string;
      actorRole: string;
      details: string;
    }>
  >([]);

  // Event & Helpline settings form
  const [startDate, setStartDate] = useState(eventSettings.startDate);
  const [endDate, setEndDate] = useState(eventSettings.endDate);
  const [graceMin, setGraceMin] = useState(eventSettings.gracePeriodMinutes);
  const [offlineQuota, setOfflineQuota] = useState(
    eventSettings.offlineStationQuotaLimit
  );
  const [helplineNumber, setHelplineNumber] = useState(
    eventSettings.helplineNumber || ''
  );
  const [helplineVerified, setHelplineVerified] = useState(
    Boolean(eventSettings.helplineVerified)
  );
  const [helplineAuthorityNote, setHelplineAuthorityNote] = useState(
    eventSettings.helplineAuthorityNote ||
      'Official helpline number will be published by event organisers.'
  );

  // Pre-provision staff directory invite form
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invRole, setInvRole] = useState<Exclude<StaffRole, 'unassigned'>>('helpdesk');
  const [invGhatId, setInvGhatId] = useState(ghats[0]?.ghatId || 'ghat-pushkar');
  const [invSkills, setInvSkills] = useState('');

  // New wheelchair asset form
  const [newWcId, setNewWcId] = useState('');
  const [newWcGhatId, setNewWcGhatId] = useState(
    ghats[0]?.ghatId || 'ghat-pushkar'
  );
  const [newWcNotes, setNewWcNotes] = useState('');

  // Safety publish form
  const [advId, setAdvId] = useState(advisories[0]?.advisoryId || 'adv-pushkar');
  const [advStatus, setAdvStatus] = useState<GhatStatus>('Open');
  const [advWater, setAdvWater] = useState('');
  const [advCurrent, setAdvCurrent] = useState('');
  const [advRestricted, setAdvRestricted] = useState('');
  const [advCrowd, setAdvCrowd] = useState('');
  const [advSource, setAdvSource] = useState(
    'East Godavari District Collectorate & Irrigation Control Room'
  );

  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const actor = useMemo(
    () => ({
      uid: user?.uid || 'admin',
      name: staffProfile?.displayName || user?.displayName || 'Main Admin',
      role: 'mainAdmin',
    }),
    [user, staffProfile]
  );

  useEffect(() => {
    setStartDate(eventSettings.startDate);
    setEndDate(eventSettings.endDate);
    setGraceMin(eventSettings.gracePeriodMinutes);
    setOfflineQuota(eventSettings.offlineStationQuotaLimit);
    setHelplineNumber(eventSettings.helplineNumber || '');
    setHelplineVerified(Boolean(eventSettings.helplineVerified));
    setHelplineAuthorityNote(
      eventSettings.helplineAuthorityNote ||
        'Official helpline number will be published by event organisers.'
    );
    setSlotFilterDate(eventSettings.startDate);
  }, [eventSettings]);

  useEffect(() => {
    const found = advisories.find((a) => a.advisoryId === advId);
    if (found) {
      setAdvStatus(found.status);
      setAdvWater(found.waterLevelAdvisory);
      setAdvCurrent(found.riverCurrentWarning);
      setAdvRestricted(found.restrictedBathingAreas);
      setAdvCrowd(found.crowdStatus);
    }
  }, [advId, advisories]);

  useEffect(() => {
    if (!authReady || !user) return;
    const unsubB = onSnapshot(
      query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(200)),
      (s) => setBookings(s.docs.map((d) => d.data() as BookingRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
    );
    const unsubW = onSnapshot(
      query(collection(db, 'wheelchairs'), limit(120)),
      (s) => setWheelchairs(s.docs.map((d) => d.data() as WheelchairAsset)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'wheelchairs')
    );
    const unsubU = onSnapshot(
      query(collection(db, 'staffUsers'), limit(120)),
      (s) => setStaffList(s.docs.map((d) => d.data() as StaffUserProfile)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'staffUsers')
    );
    const unsubD = onSnapshot(
      query(collection(db, 'staffDirectory'), limit(120)),
      (s) => setDirectoryInvites(s.docs.map((d) => d.data() as StaffDirectoryInvite)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'staffDirectory')
    );
    const unsubI = onSnapshot(
      query(collection(db, 'incidents'), orderBy('createdAt', 'desc'), limit(100)),
      (s) => setIncidents(s.docs.map((d) => d.data() as IncidentRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'incidents')
    );
    return () => {
      unsubB();
      unsubW();
      unsubU();
      unsubD();
      unsubI();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user) return;
    const slotQ = query(
      collection(db, 'slotCapacities'),
      where('visitDate', '==', slotFilterDate),
      limit(120)
    );
    const unsubS = onSnapshot(
      slotQ,
      (s) => setSlots(s.docs.map((d) => d.data() as SlotCapacity)),
      () => {}
    );
    return unsubS;
  }, [authReady, user, slotFilterDate]);

  useEffect(() => {
    if (activeTab === 'audit_logs' && user) {
      fetchRecentAuditLogs().then(setAuditLogs).catch(() => {});
    }
  }, [activeTab, user]);

  const activeVolunteers = useMemo(
    () =>
      staffList.filter(
        (s) => s.active && (s.role === 'volunteer' || s.role === 'mainAdmin')
      ),
    [staffList]
  );

  const metrics = useMemo(() => {
    const total = bookings.length;
    const advance = bookings.filter(
      (b) => b.bookingType === 'advance' || b.bookingType === 'ivr'
    ).length;
    const walkIn = bookings.filter(
      (b) => b.bookingType === 'walk_in' || b.bookingType === 'offline_sync'
    ).length;
    const confirmed = bookings.filter(
      (b) =>
        b.status === 'Confirmed' ||
        b.status === 'Booking Confirmed' ||
        b.status === 'Ready for Arrival'
    ).length;
    const pendingOrFailed = bookings.filter(
      (b) =>
        b.status === 'Pending Allocation' ||
        b.status === 'Allocation Failed / Staff Review Required' ||
        b.status === 'Rescheduling Required'
    ).length;
    const completed = bookings.filter((b) => b.status === 'Completed').length;
    const waitlist = bookings.filter((b) => b.status === 'Waitlisted').length;
    const noShows = bookings.filter((b) => b.status === 'No-Show').length;
    const wcInUse = wheelchairs.filter(
      (w) => w.status === 'Issued' || w.status === 'Reserved'
    ).length;
    const wcUtilPct =
      wheelchairs.length > 0
        ? Math.round((wcInUse / wheelchairs.length) * 100)
        : 0;
    const volunteersAvail = staffList.filter(
      (s) => s.active && s.role === 'volunteer' && s.availability === 'Available'
    ).length;
    const openIncidents = incidents.filter((i) => i.status !== 'Resolved').length;

    return {
      total,
      advance,
      walkIn,
      confirmed,
      pendingOrFailed,
      completed,
      waitlist,
      noShows,
      wcInUse,
      wcTotal: wheelchairs.length,
      wcUtilPct,
      volunteersAvail,
      openIncidents,
    };
  }, [bookings, wheelchairs, staffList, incidents]);

  const chartData = useMemo(
    () =>
      ghats.map((g) => {
        const gBookings = bookings.filter((b) => b.ghatId === g.ghatId);
        return {
          name: g.name.split(' ')[0],
          Advance: gBookings.filter(
            (b) => b.bookingType === 'advance' || b.bookingType === 'ivr'
          ).length,
          WalkIn: gBookings.filter(
            (b) => b.bookingType === 'walk_in' || b.bookingType === 'offline_sync'
          ).length,
          ApprovedCap: g.approvedMaxCapacityPerWindow,
        };
      }),
    [ghats, bookings]
  );

  const filteredQueue = useMemo(() => {
    return bookings.filter((b) => {
      if (queueGhatFilter !== 'all' && b.ghatId !== queueGhatFilter) return false;
      if (queueStatusFilter === 'attention') {
        return (
          b.status === 'Waitlisted' ||
          b.status === 'Pending Allocation' ||
          b.status === 'Rescheduling Required' ||
          b.status === 'Allocation Failed / Staff Review Required' ||
          (b.companionPreference === 'sahaya_volunteer' && !b.assignedVolunteerUid)
        );
      }
      return true;
    });
  }, [bookings, queueGhatFilter, queueStatusFilter]);

  const handleSeedFirestore = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await initializePushkaraluFirestore(actor);
      await refreshPublicData();
      setFeedback({
        type: 'ok',
        text: res.alreadyInitialized
          ? 'Firestore operational data is already initialized.'
          : 'Initialized Godavari Pushkaralu 2027 Ghats, Event Settings, Sample Safety Advisories, and Wheelchair Fleet in Cloud Firestore.',
      });
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'analytics', label: 'Analytics & KPIs' },
    { id: 'ghats_capacity', label: 'Ghats, Safety & Slots' },
    {
      id: 'booking_queue',
      label: `Queues & Volunteers (${metrics.pendingOrFailed + metrics.waitlist})`,
    },
    { id: 'wheelchairs', label: 'Wheelchair Custody' },
    {
      id: 'safety_incidents',
      label: `Incidents & Advisories (${metrics.openIncidents})`,
    },
    { id: 'staff_roles', label: 'Staff Provisioning' },
    { id: 'event_config', label: 'Event & Helpline' },
    { id: 'audit_logs', label: 'Audit Logs' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#0D6E6E]">
            Interface 4 · Unified Operational Command &amp; Executive Governance
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2B46]">
            Main Admin Dashboard
          </h1>
        </div>

        {!isFirestoreSeeded && (
          <button
            type="button"
            disabled={busy}
            onClick={handleSeedFirestore}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0D6E6E] text-white text-sm font-bold hover:bg-[#0A5757] cursor-pointer whitespace-nowrap"
          >
            <Database className="w-4 h-4" />
            <span>Initialize Pushkaralu 2027 Firestore Data</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#E8EFF5] rounded-xl">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setFeedback(null);
            }}
            className={`px-3.5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer whitespace-nowrap ${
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

      {/* TAB 1: ANALYTICS & KPIS */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Total Requests', val: metrics.total },
              { label: 'Advance / IVR', val: metrics.advance },
              { label: 'Walk-In / Offline', val: metrics.walkIn },
              { label: 'Confirmed / Ready', val: metrics.confirmed },
              { label: 'Pending / Review', val: metrics.pendingOrFailed },
              { label: 'Completed Services', val: metrics.completed },
              { label: 'Waitlisted', val: metrics.waitlist },
              { label: 'No-Shows', val: metrics.noShows },
              {
                label: 'Wheelchair Utilisation',
                val: `${metrics.wcUtilPct}% (${metrics.wcInUse}/${metrics.wcTotal})`,
              },
              { label: 'Volunteers Available', val: metrics.volunteersAvail },
              {
                label: 'Open Ghats',
                val: `${ghats.filter((g) => g.status === 'Open' && !g.bookingsSuspended).length}/${ghats.length}`,
              },
              { label: 'Open Incidents', val: metrics.openIncidents },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-white border border-[#D8E2EC] rounded-xl p-4"
              >
                <p className="text-xs font-semibold text-[#627D98]">
                  {item.label}
                </p>
                <p className="font-mono text-xl font-bold text-[#0F2B46] mt-1 tabular-nums">
                  {item.val}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#0F2B46]">
                Ghat Registrations vs Approved 30-Minute Window Capacity
              </h2>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="Advance" fill="#0F2B46" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="WalkIn" fill="#0D6E6E" radius={[4, 4, 0, 0]} />
                    <Bar
                      dataKey="ApprovedCap"
                      fill="#94A3B8"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#0F2B46]">
                Ghat &amp; Zone Operational Status
              </h2>
              <div className="divide-y divide-[#E6EDF3]">
                {ghats.map((g) => (
                  <div
                    key={g.ghatId}
                    className="py-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#0F2B46]">
                        {g.name.split('(')[0]}
                      </p>
                      <p className="text-xs text-[#627D98] tabular-nums">
                        Max {g.approvedMaxCapacityPerWindow}/win · Adv{' '}
                        {g.advanceQuotaPerWindow} · Walk {g.walkInQuotaPerWindow}
                        {g.bookingsSuspended ? ' · SUSPENDED' : ''}
                      </p>
                    </div>
                    <GhatStatusLabel status={g.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GHATS, CAPACITY, SUSPENSION & LIVE ARRIVAL-WINDOW MONITORING */}
      {activeTab === 'ghats_capacity' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {ghats.map((ghat) => (
              <AdminGhatOperationsCard
                key={ghat.ghatId}
                ghat={ghat}
                onSave={async (updates) => {
                  const res = await updateGhatOperationalState(
                    ghat,
                    updates,
                    actor
                  );
                  if (res.ok) {
                    await refreshPublicData();
                    setFeedback({
                      type: 'ok',
                      text: `Updated safety status, allocation suspension, and approved capacity for ${ghat.name}.`,
                    });
                  } else {
                    setFeedback({
                      type: 'err',
                      text: res.error || 'Failed to update Ghat configuration.',
                    });
                  }
                }}
              />
            ))}
          </div>

          {/* Live Arrival-Window Slot Allocation Monitor */}
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#0F2B46]">
                  Live Session &amp; 30-Minute Arrival-Window Allocation Monitor
                </h2>
                <p className="text-xs text-[#486581]">
                  Real-time occupancy across auto-allocated reporting windows from Cloud Firestore.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="date"
                  value={slotFilterDate}
                  min={eventSettings.startDate}
                  max={eventSettings.endDate}
                  onChange={(e) => setSlotFilterDate(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 border border-[#BCCCDC] rounded-lg text-xs bg-white"
                />
                <select
                  value={slotFilterSession}
                  onChange={(e) =>
                    setSlotFilterSession(e.target.value as SessionType)
                  }
                  className="min-h-[38px] px-3 py-1.5 border border-[#BCCCDC] rounded-lg text-xs bg-white"
                >
                  <option value="morning">Morning Session</option>
                  <option value="afternoon">Afternoon Session</option>
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setFeedback(null);
                    try {
                      const summary = await reconcileSlotCapacities(
                        slotFilterDate,
                        slotFilterSession,
                        actor,
                        true
                      );
                      setFeedback({
                        type: 'ok',
                        text: `Reconciled ${summary.checkedSlots} slot(s) for ${slotFilterDate} (${slotFilterSession}): ${summary.mismatches.length} mismatch(es) found, ${summary.reconciledCount} updated.`,
                      });
                    } catch (err) {
                      setFeedback({
                        type: 'err',
                        text:
                          err instanceof Error
                            ? err.message
                            : 'Failed to reconcile slot capacities.',
                      });
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#0D6E6E] text-[#0D6E6E] text-xs font-semibold hover:bg-[#EDF7F6] disabled:opacity-50 cursor-pointer"
                >
                  Reconcile Slot Capacities
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                    <th className="py-2.5 px-3">Ghat</th>
                    <th className="py-2.5 px-3">Arrival Window</th>
                    <th className="py-2.5 px-3">Advance Used</th>
                    <th className="py-2.5 px-3">Walk-In Used</th>
                    <th className="py-2.5 px-3">Wheelchairs</th>
                    <th className="py-2.5 px-3">Volunteers</th>
                    <th className="py-2.5 px-3">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF3]">
                  {slots.filter((s) => s.session === slotFilterSession).length ===
                  0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#627D98]">
                        No allocations recorded yet for {slotFilterDate} ({slotFilterSession}). Windows appear automatically as bookings are allocated.
                      </td>
                    </tr>
                  ) : (
                    slots
                      .filter((s) => s.session === slotFilterSession)
                      .sort((a, b) => a.windowIndex - b.windowIndex)
                      .map((s) => {
                        const g = ghats.find((x) => x.ghatId === s.ghatId);
                        return (
                          <tr key={s.slotKey}>
                            <td className="py-2.5 px-3 font-semibold text-[#0F2B46]">
                              {g ? g.name.split('(')[0] : s.ghatId}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums">
                              {s.arrivalWindow}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums">
                              {s.advanceUsed} / {s.advanceQuota}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums">
                              {s.walkInUsed} / {s.walkInQuota}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums">
                              {s.wheelchairReserved} / {s.wheelchairPool}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums">
                              {s.volunteerReserved} / {s.volunteerPool}
                            </td>
                            <td className="py-2.5 px-3 font-semibold">
                              {s.suspended ? (
                                <span className="text-[#B91C1C]">Suspended</span>
                              ) : s.advanceUsed + s.walkInUsed >=
                                s.approvedMaxCapacity ? (
                                <span className="text-[#B45309]">At Capacity</span>
                              ) : (
                                <span className="text-[#15803D]">Open</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: GHAT-WISE BOOKING QUEUE, ALLOCATION REVIEW & VOLUNTEER DISPATCH */}
      {activeTab === 'booking_queue' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#0F2B46]">
                  Ghat-Wise Booking Queues &amp; Volunteer Assignments
                </h2>
                <p className="text-xs text-[#486581]">
                  Inspect automatic allocation reasons, assign available volunteers, and resolve Waitlisted or Staff Review bookings.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={queueGhatFilter}
                  onChange={(e) => setQueueGhatFilter(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 border border-[#BCCCDC] rounded-lg text-xs bg-white"
                >
                  <option value="all">All Ghats</option>
                  {ghats.map((g) => (
                    <option key={g.ghatId} value={g.ghatId}>
                      {g.name.split('(')[0]}
                    </option>
                  ))}
                </select>
                <select
                  value={queueStatusFilter}
                  onChange={(e) =>
                    setQueueStatusFilter(e.target.value as 'all' | 'attention')
                  }
                  className="min-h-[38px] px-3 py-1.5 border border-[#BCCCDC] rounded-lg text-xs bg-white"
                >
                  <option value="all">All Bookings ({bookings.length})</option>
                  <option value="attention">
                    Needs Allocation / Volunteer Attention
                  </option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                    <th className="py-3 px-3">Booking &amp; Priority</th>
                    <th className="py-3 px-3">Pilgrim</th>
                    <th className="py-3 px-3">Assigned Ghat &amp; Reporting Window</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Volunteer Dispatch</th>
                    <th className="py-3 px-3 text-right">Allocate / Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF3]">
                  {filteredQueue.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#627D98]">
                        No bookings match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredQueue.slice(0, 50).map((b) => (
                      <tr key={b.bookingId} className="hover:bg-[#F9FBFD]">
                        <td className="py-3 px-3 font-mono font-bold text-[#0F2B46]">
                          <div>{b.bookingId}</div>
                          <div className="text-[11px] font-sans font-semibold text-[#0D6E6E]">
                            {b.priority} · {b.bookingType.replace('_', ' ')}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#0F2B46]">
                            {b.pilgrimName} (Age {b.age})
                          </div>
                          <div className="text-[11px] text-[#627D98]">
                            {b.wheelchairRequired ? 'Wheelchair · ' : ''}
                            {b.companionPreference === 'sahaya_volunteer'
                              ? 'Volunteer Squad'
                              : 'Family Companion'}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#0F2B46]">
                            {b.ghatName.split('(')[0]}
                          </div>
                          <div className="font-mono text-[11px] text-[#486581] tabular-nums">
                            {b.visitDate} · {b.arrivalWindow}
                          </div>
                          {b.allocationReason && (
                            <div className="text-[11px] text-[#627D98] max-w-xs truncate" title={b.allocationReason}>
                              {b.allocationReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <BookingStatusLabel status={b.status} />
                        </td>
                        <td className="py-3 px-3">
                          {b.companionPreference === 'sahaya_volunteer' ? (
                            <div className="space-y-1">
                              <select
                                value={b.assignedVolunteerUid || ''}
                                onChange={async (e) => {
                                  const uid = e.target.value;
                                  const vol = activeVolunteers.find((v) => v.uid === uid);
                                  if (!vol) return;
                                  try {
                                    await assignVolunteerToBooking(
                                      b,
                                      { uid: vol.uid, displayName: vol.displayName },
                                      actor
                                    );
                                    setFeedback({
                                      type: 'ok',
                                      text: `Assigned volunteer ${vol.displayName} to ${b.bookingId}.`,
                                    });
                                  } catch (err) {
                                    setFeedback({
                                      type: 'err',
                                      text:
                                        err instanceof Error
                                          ? err.message
                                          : 'Volunteer assignment blocked.',
                                    });
                                  }
                                }}
                                className="min-h-[34px] px-2 py-1 border border-[#BCCCDC] rounded bg-white text-xs max-w-[190px]"
                              >
                                <option value="">-- Assign Volunteer --</option>
                                {activeVolunteers.map((v) => (
                                  <option key={v.uid} value={v.uid}>
                                    {v.displayName} ({v.availability}
                                    {v.skills ? ` · ${v.skills}` : ''})
                                  </option>
                                ))}
                              </select>
                              {b.assignedVolunteerUid && b.volunteerTaskStatus !== 'Completed' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await releaseVolunteerTaskApi(
                                      `TASK-${b.bookingId}`
                                    );
                                    setFeedback({
                                      type: res.ok ? 'ok' : 'err',
                                      text: res.ok
                                        ? `Released volunteer from ${b.bookingId}.`
                                        : res.reason || 'Release failed.',
                                    });
                                  }}
                                  className="block text-[11px] font-bold text-red-700 hover:underline cursor-pointer"
                                >
                                  Release Volunteer
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#627D98]">Family Companion</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                          {b.status === 'Pending Allocation' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await confirmAdvanceThreeDayApi(
                                  b.bookingId,
                                  b.isDemo === true
                                );
                                setFeedback({
                                  type: res.ok ? 'ok' : 'err',
                                  text: res.ok
                                    ? `Confirmed ${b.bookingId} and issued server-signed QR pass.`
                                    : res.reason || '3-day confirmation blocked.',
                                });
                              }}
                              className="px-2.5 py-1.5 rounded bg-[#0D6E6E] text-white text-xs font-semibold hover:bg-[#0A5757] cursor-pointer"
                            >
                              Confirm 3-Day
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setReviewBooking(b);
                              setReschedGhatId(b.ghatId);
                              setReschedDate(b.visitDate);
                              setReschedSession(b.session);
                              setReschedWindowIdx(b.windowIndex);
                            }}
                            className="px-3 py-1.5 rounded bg-[#0F2B46] text-white text-xs font-semibold hover:bg-[#173D63] cursor-pointer"
                          >
                            Review / Allocate
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {reviewBooking && (
            <div className="bg-white border-2 border-[#0F2B46] rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
                  <CalendarClock className="w-5 h-5 text-[#0D6E6E]" />
                  <span>
                    Staff Allocation Review — {reviewBooking.bookingId} ({reviewBooking.pilgrimName})
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => setReviewBooking(null)}
                  className="text-xs font-semibold text-[#486581] cursor-pointer"
                >
                  Close
                </button>
              </div>

              {reviewBooking.allocationReason && (
                <div className="p-3 rounded-lg bg-[#F7F9FB] border border-[#D8E2EC] text-xs text-[#334E68]">
                  <strong>Allocation Decision Log:</strong> {reviewBooking.allocationReason}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <select
                  value={reschedGhatId}
                  onChange={(e) => setReschedGhatId(e.target.value)}
                  className="min-h-[40px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-xs bg-white"
                >
                  {ghats.map((g) => (
                    <option key={g.ghatId} value={g.ghatId}>
                      {g.name.split('(')[0]} ({g.status})
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={reschedDate}
                  min={eventSettings.startDate}
                  max={eventSettings.endDate}
                  onChange={(e) => setReschedDate(e.target.value)}
                  className="min-h-[40px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-xs bg-white"
                />
                <select
                  value={reschedSession}
                  onChange={(e) => {
                    setReschedSession(e.target.value as SessionType);
                    setReschedWindowIdx(0);
                  }}
                  className="min-h-[40px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-xs bg-white"
                >
                  <option value="morning">Morning</option>
                  <option value="afternoon">Afternoon</option>
                </select>
                <select
                  value={reschedWindowIdx}
                  onChange={(e) => setReschedWindowIdx(Number(e.target.value))}
                  className="min-h-[40px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-xs font-mono bg-white"
                >
                  {getWindowList(eventSettings, reschedSession).map((w, idx) => (
                    <option key={w} value={idx}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const targetGhat =
                    ghats.find((g) => g.ghatId === reschedGhatId) || ghats[0];
                  const winList = getWindowList(eventSettings, reschedSession);
                  setBusy(true);
                  try {
                    const res = await rescheduleBooking(
                      reviewBooking,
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
                        text: `Allocated ${reviewBooking.bookingId} to ${targetGhat.name} (${reschedDate} ${winList[reschedWindowIdx]}).`,
                      });
                      setReviewBooking(null);
                    } else {
                      setFeedback({
                        type: 'err',
                        text: res.error || 'Allocation failed.',
                      });
                    }
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-5 py-2.5 rounded-lg bg-[#0D6E6E] text-white text-xs font-bold hover:bg-[#0A5757] cursor-pointer"
              >
                Confirm Staff Allocation &amp; Update Tracker
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: WHEELCHAIR CUSTODY, ISSUE, RETURN, INSPECTION & FLEET */}
      {activeTab === 'wheelchairs' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#0F2B46]">
              Wheelchair Custody, Issue, Return &amp; Inspection ({wheelchairs.length} Units)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                    <th className="py-3 px-3">Asset ID</th>
                    <th className="py-3 px-3">Ghat</th>
                    <th className="py-3 px-3">Current Booking</th>
                    <th className="py-3 px-3">Last Issued / Returned</th>
                    <th className="py-3 px-3">Responsible Staff</th>
                    <th className="py-3 px-3">Lifecycle State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF3]">
                  {wheelchairs.map((wc) => (
                    <tr key={wc.assetId}>
                      <td className="py-3 px-3 font-mono font-bold text-[#0F2B46]">
                        {wc.assetId}
                      </td>
                      <td className="py-3 px-3">{wc.ghatName.split('(')[0]}</td>
                      <td className="py-3 px-3 font-mono">
                        {wc.currentBookingId || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-[#627D98]">
                        {wc.lastIssuedAt ? `Out: ${wc.lastIssuedAt.slice(11, 16)}` : '—'}
                        {wc.lastReturnedAt ? ` · In: ${wc.lastReturnedAt.slice(11, 16)}` : ''}
                      </td>
                      <td className="py-3 px-3 text-[#486581]">
                        {wc.responsibleStaffName || '—'}
                      </td>
                      <td className="py-3 px-3">
                        <select
                          value={wc.status}
                          onChange={async (e) => {
                            const nextStatus = e.target.value as WheelchairAssetStatus;
                            const res = await updateWheelchairCustodyApi(wc.assetId, {
                              nextStatus,
                              bookingId: wc.currentBookingId || undefined,
                            });
                            setFeedback({
                              type: res.ok ? 'ok' : 'err',
                              text: res.ok
                                ? `Wheelchair ${wc.assetId} transitioned to ${nextStatus}.`
                                : res.reason || 'Custody state machine blocked this transition.',
                            });
                          }}
                          className="min-h-[36px] px-2 py-1 border border-[#BCCCDC] rounded text-xs font-semibold bg-white text-[#0F2B46]"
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

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newWcId.trim()) return;
              const g = ghats.find((x) => x.ghatId === newWcGhatId) || ghats[0];
              await addWheelchairAsset(
                {
                  assetId: newWcId,
                  ghatId: g.ghatId,
                  ghatName: g.name,
                  zoneId: g.zoneId,
                  status: 'Available',
                  notes: newWcNotes || 'Newly registered SAHAYA asset',
                },
                actor
              );
              setFeedback({
                type: 'ok',
                text: `Registered new wheelchair asset ${newWcId.toUpperCase()} at ${g.name}.`,
              });
              setNewWcId('');
              setNewWcNotes('');
            }}
            className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#0F2B46] flex items-center gap-2">
              <Plus className="w-5 h-5 text-[#0D6E6E]" />
              <span>Register New Wheelchair Asset</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input
                type="text"
                required
                value={newWcId}
                onChange={(e) => setNewWcId(e.target.value.toUpperCase())}
                placeholder="Unique Asset ID (e.g. WC-PSH-005)"
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg font-mono text-sm"
              />
              <select
                value={newWcGhatId}
                onChange={(e) => setNewWcGhatId(e.target.value)}
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
              >
                {ghats.map((g) => (
                  <option key={g.ghatId} value={g.ghatId}>
                    {g.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newWcNotes}
                onChange={(e) => setNewWcNotes(e.target.value)}
                placeholder="Equipment type / notes"
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-[#0F2B46] text-white font-semibold text-sm hover:bg-[#173D63] cursor-pointer"
            >
              Add Wheelchair Asset
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: INCIDENT MANAGEMENT & OFFICIAL SAFETY ADVISORIES */}
      {activeTab === 'safety_incidents' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-[#B91C1C]" />
              <span>Live Field &amp; Crowd Incident Queue ({incidents.length})</span>
            </h2>
            {incidents.length === 0 ? (
              <p className="text-sm text-[#627D98] py-4">
                No field incidents reported yet. Alerts submitted by Help Desk officers and Volunteers appear here immediately.
              </p>
            ) : (
              <div className="space-y-3">
                {incidents.map((inc) => (
                  <IncidentResolutionCard
                    key={inc.incidentId}
                    incident={inc}
                    onUpdate={async (status, notes) => {
                      await updateIncidentStatus(inc, status, notes, actor);
                      setFeedback({
                        type: 'ok',
                        text: `Incident ${inc.incidentId} updated to ${status}.`,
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
              const existing = advisories.find((a) => a.advisoryId === advId);
              if (!existing) return;
              const updated: SafetyAdvisory = {
                ...existing,
                status: advStatus,
                waterLevelAdvisory: advWater,
                riverCurrentWarning: advCurrent,
                restrictedBathingAreas: advRestricted,
                crowdStatus: advCrowd,
                sourceAuthority: advSource,
                isSampleData: false,
              };
              await publishSafetyAdvisory(updated, actor);
              await refreshPublicData();
              setFeedback({
                type: 'ok',
                text: `Published authorised safety advisory for ${existing.ghatName} (SAMPLE DATA flag cleared).`,
              });
            }}
            className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4 max-w-3xl"
          >
            <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#15803D]" />
              <span>Publish Authorised Water &amp; Crowd Safety Advisory</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <select
                value={advId}
                onChange={(e) => setAdvId(e.target.value)}
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
              >
                {advisories.map((a) => (
                  <option key={a.advisoryId} value={a.advisoryId}>
                    {a.ghatName}
                  </option>
                ))}
              </select>
              <select
                value={advStatus}
                onChange={(e) => setAdvStatus(e.target.value as GhatStatus)}
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
              >
                <option value="Open">Open</option>
                <option value="Busy">Busy</option>
                <option value="Restricted">Restricted</option>
                <option value="Closed">Closed</option>
                <option value="Safety Alert">Safety Alert</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={advWater}
              onChange={(e) => setAdvWater(e.target.value)}
              placeholder="Official water-level advisory"
              className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
            />
            <input
              type="text"
              required
              value={advCurrent}
              onChange={(e) => setAdvCurrent(e.target.value)}
              placeholder="River current warning"
              className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
            />
            <input
              type="text"
              required
              value={advRestricted}
              onChange={(e) => setAdvRestricted(e.target.value)}
              placeholder="Restricted bathing areas"
              className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
            />
            <input
              type="text"
              required
              value={advCrowd}
              onChange={(e) => setAdvCrowd(e.target.value)}
              placeholder="Crowd status"
              className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
            />
            <input
              type="text"
              required
              value={advSource}
              onChange={(e) => setAdvSource(e.target.value)}
              placeholder="Authorised information source"
              className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
            />
            <button
              type="submit"
              className="px-6 py-3 rounded-lg bg-[#15803D] text-white font-bold text-sm hover:bg-[#166534] cursor-pointer"
            >
              Publish Official Advisory to Pilgrim Portal
            </button>
          </form>
        </div>
      )}

      {/* TAB 6: INDIVIDUAL STAFF PROVISIONING & ROLE GRANTS */}
      {activeTab === 'staff_roles' && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!invEmail.trim() || !invName.trim()) return;
              const g = ghats.find((x) => x.ghatId === invGhatId) || ghats[0];
              await upsertStaffDirectoryInvite(
                {
                  email: invEmail,
                  displayName: invName,
                  role: invRole,
                  active: true,
                  assignedGhatId: g.ghatId,
                  assignedZoneId: g.zoneId,
                  skills: invSkills,
                },
                actor
              );
              setFeedback({
                type: 'ok',
                text: `Pre-provisioned ${invEmail.trim().toLowerCase()} as ${invRole}. When they sign in with Google, Firestore rules will automatically activate their exact role.`,
              });
              setInvEmail('');
              setInvName('');
              setInvSkills('');
            }}
            className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[#0D6E6E]" />
              <h2 className="text-lg font-bold text-[#0F2B46]">
                Pre-Provision Individual Staff Account by Email
              </h2>
            </div>
            <p className="text-sm text-[#486581]">
              Create individual Help Desk, Zone / Ghat Coordinator, Volunteer, or Main Admin invitations here. Users cannot self-assign roles; only pre-provisioned verified accounts or accounts activated below gain access.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="email"
                required
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="Individual Google Email *"
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
              />
              <input
                type="text"
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                placeholder="Staff Full Name *"
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
              />
              <select
                value={invRole}
                onChange={(e) =>
                  setInvRole(e.target.value as Exclude<StaffRole, 'unassigned'>)
                }
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white font-mono"
              >
                <option value="helpdesk">helpdesk (Help Desk Officer)</option>
                <option value="zoneCoordinator">zoneCoordinator (Zone / Ghat Coordinator)</option>
                <option value="volunteer">volunteer (SAHAYA Volunteer)</option>
                <option value="mainAdmin">mainAdmin (Main Admin)</option>
              </select>
              <select
                value={invGhatId}
                onChange={(e) => setInvGhatId(e.target.value)}
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
              >
                {ghats.map((g) => (
                  <option key={g.ghatId} value={g.ghatId}>
                    {g.name.split('(')[0]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={invSkills}
                onChange={(e) => setInvSkills(e.target.value)}
                placeholder="Skills (e.g. Wheelchair transfer, Telugu/Hindi, First aid)"
                className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm md:col-span-2"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-[#0D6E6E] text-white font-bold text-sm hover:bg-[#0A5757] cursor-pointer"
            >
              Save Staff Provisioning Invite
            </button>

            {directoryInvites.length > 0 && (
              <div className="pt-3 border-t border-[#E6EDF3]">
                <p className="text-xs font-bold text-[#486581] mb-2">
                  Pre-Provisioned Staff Directory ({directoryInvites.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {directoryInvites.map((inv) => (
                    <div
                      key={inv.emailKey}
                      className="px-3 py-1.5 rounded-lg bg-[#F7F9FB] border border-[#D8E2EC] text-xs"
                    >
                      <strong className="text-[#0F2B46]">{inv.email}</strong> ·{' '}
                      <span className="font-mono text-[#0D6E6E]">{inv.role}</span> ·{' '}
                      {inv.active ? 'Active' : 'Revoked'}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </form>

          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#0D6E6E]" />
              <h2 className="text-lg font-bold text-[#0F2B46]">
                Registered Staff Accounts ({staffList.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                    <th className="py-3 px-3">Staff Member</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Assigned Ghat</th>
                    <th className="py-3 px-3">Skills / Availability</th>
                    <th className="py-3 px-3">Active</th>
                    <th className="py-3 px-3 text-right">Save</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF3]">
                  {staffList.map((staff) => (
                    <StaffRoleRow
                      key={staff.uid}
                      staff={staff}
                      ghats={ghats}
                      isSelf={staff.uid === actor.uid}
                      onSave={async (updates) => {
                        try {
                          await updateStaffUserRole(staff, updates, actor);
                          setFeedback({
                            type: 'ok',
                            text: `Updated ${staff.email} → role=${updates.role}, active=${updates.active}.`,
                          });
                        } catch (err) {
                          setFeedback({
                            type: 'err',
                            text: err instanceof Error ? err.message : 'Unable to update staff role.',
                          });
                        }
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: EVENT CONFIGURATION & AUTHORISED HELPLINE */}
      {activeTab === 'event_config' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveEventSettings(
              {
                ...eventSettings,
                startDate,
                endDate,
                gracePeriodMinutes: Number(graceMin) || 15,
                offlineStationQuotaLimit: Number(offlineQuota) || 5,
                helplineNumber: helplineNumber.trim(),
                helplineVerified:
                  helplineVerified && helplineNumber.trim().length >= 3,
                helplineAuthorityNote:
                  helplineAuthorityNote.trim() ||
                  'Official helpline number will be published by event organisers.',
              },
              actor
            );
            await refreshPublicData();
            setFeedback({
              type: 'ok',
              text: 'Saved Pushkaralu 2027 event dates, guardrails, and helpline configuration.',
            });
          }}
          className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-6 max-w-3xl"
        >
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#0D6E6E]" />
              <span>Pushkaralu 2027 Event Dates &amp; Guardrails</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#486581] mb-1">
                  Event Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#486581] mb-1">
                  Event End Date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#486581] mb-1">
                  Check-In Grace Period (Minutes)
                </label>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={graceMin}
                  onChange={(e) => setGraceMin(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#486581] mb-1">
                  Independent Offline Station Quota Cap
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={offlineQuota}
                  onChange={(e) => setOfflineQuota(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm font-mono"
                />
              </div>
            </div>
          </div>

          {/* Official Helpline Configuration */}
          <div className="pt-5 border-t border-[#E6EDF3] space-y-4">
            <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
              <Phone className="w-5 h-5 text-[#0D6E6E]" />
              <span>Authorised SAHAYA Helpline Number</span>
            </h2>
            <p className="text-sm text-[#486581]">
              Only enter a genuine helpline number formally authorised by Godavari Pushkaralu 2027 event organisers. Until verified below, all pages safely display: &quot;Official helpline number will be published by event organisers.&quot;
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#486581] mb-1">
                  Official Helpline Number
                </label>
                <input
                  type="tel"
                  value={helplineNumber}
                  onChange={(e) => setHelplineNumber(e.target.value)}
                  placeholder="Leave blank until officially authorised"
                  className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#486581] mb-1">
                  Issuing Authority / Label
                </label>
                <input
                  type="text"
                  value={helplineAuthorityNote}
                  onChange={(e) => setHelplineAuthorityNote(e.target.value)}
                  placeholder="e.g. East Godavari District Control Room"
                  className="w-full min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm"
                />
              </div>
            </div>
            <label className="flex items-center gap-2.5 text-sm font-semibold text-[#0F2B46]">
              <input
                type="checkbox"
                checked={helplineVerified}
                onChange={(e) => setHelplineVerified(e.target.checked)}
                className="w-4 h-4 accent-[#15803D]"
              />
              <span>
                Confirm this number is officially verified (enables tap-to-call link across all pages)
              </span>
            </label>
          </div>

          <button
            type="submit"
            className="px-6 py-3 rounded-lg bg-[#0F2B46] text-white font-bold text-sm hover:bg-[#173D63] cursor-pointer"
          >
            Save Event &amp; Helpline Configuration
          </button>

          {/* Clearly Separated Demo Records Governance */}
          <div className="pt-5 border-t border-[#E6EDF3] space-y-3">
            <h3 className="text-base font-bold text-[#0F2B46]">
              Demo Mode Isolation &amp; Cleanup
            </h3>
            <p className="text-xs text-[#486581]">
              Demo Mode bookings are tagged <code className="font-mono">isDemo: true</code> and never alter the production 3-day advance confirmation policy. Cancel active demo bookings below to release demo slot occupancy without touching production records or deleting audit history.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setFeedback(null);
                try {
                  const res = await clearDemoBookingsSafely(bookings, actor);
                  setFeedback({
                    type: 'ok',
                    text: `Demo cleanup complete: ${res.cancelledCount} active demo booking(s) cancelled and slots released (${res.skippedCount} skipped). Zero production records affected.`,
                  });
                } catch (err) {
                  setFeedback({
                    type: 'err',
                    text: err instanceof Error ? err.message : 'Demo cleanup failed.',
                  });
                } finally {
                  setBusy(false);
                }
              }}
              className="px-4 py-2 rounded-lg border border-purple-300 bg-purple-50 text-purple-900 text-xs font-bold hover:bg-purple-100 cursor-pointer"
            >
              Cancel Active Demo Mode Bookings ({bookings.filter((b) => b.isDemo && b.status !== 'Cancelled' && b.status !== 'Completed').length})
            </button>
          </div>
        </form>
      )}

      {/* TAB 8: GLOBAL IMMUTABLE AUDIT TIMELINE + LEGACY AUDIT LOGS */}
      {activeTab === 'audit_logs' && (
        <div className="space-y-6">
          <AuditTimelinePanel scope="mainAdmin" ghats={ghats} />

          <div className="bg-white border border-[#D8E2EC] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#0F2B46] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#0D6E6E]" />
              <span>Administrative Config &amp; Staff Provisioning Log (Latest 60)</span>
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D8E2EC] bg-[#F4F7FA] text-[#334E68] font-semibold">
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Entity</th>
                    <th className="py-2.5 px-3">Staff Actor</th>
                    <th className="py-2.5 px-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF3]">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-[#627D98]">
                        Administrative audit logs appear as staff perform operational and administrative actions.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((l) => (
                      <tr key={l.logId}>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#0F2B46]">
                          {l.action}
                        </td>
                        <td className="py-2.5 px-3 font-mono">
                          {l.entityType}/{l.entityId}
                        </td>
                        <td className="py-2.5 px-3">
                          {l.actorName} ({l.actorRole})
                        </td>
                        <td className="py-2.5 px-3 text-[#334E68]">{l.details}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const AdminGhatOperationsCard: React.FC<{
  ghat: ReturnType<typeof useSahaya>['ghats'][number];
  onSave: (u: {
    status: GhatStatus;
    bookingsSuspended: boolean;
    suspensionReason: string;
    approvedMaxCapacityPerWindow: number;
    advanceQuotaPerWindow: number;
    walkInQuotaPerWindow: number;
    wheelchairPoolSize: number;
    volunteerPoolSize: number;
    isSampleData: boolean;
  }) => void;
}> = ({ ghat, onSave }) => {
  const [status, setStatus] = useState<GhatStatus>(ghat.status);
  const [suspended, setSuspended] = useState<boolean>(ghat.bookingsSuspended);
  const [reason, setReason] = useState<string>(ghat.suspensionReason || '');
  const [maxCap, setMaxCap] = useState(ghat.approvedMaxCapacityPerWindow);
  const [adv, setAdv] = useState(ghat.advanceQuotaPerWindow);
  const [walk, setWalk] = useState(ghat.walkInQuotaPerWindow);
  const [wcPool, setWcPool] = useState(ghat.wheelchairPoolSize);
  const [volPool, setVolPool] = useState(ghat.volunteerPoolSize);

  return (
    <div className="bg-white border border-[#D8E2EC] rounded-xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-bold text-base text-[#0F2B46]">{ghat.name}</h3>
          <p className="text-xs text-[#627D98]">{ghat.zoneName}</p>
        </div>
        <GhatStatusLabel status={status} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
        <div>
          <label className="block font-semibold text-[#486581] mb-1">
            Safety Status
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as GhatStatus)}
            className="w-full min-h-[38px] px-2 py-1 border border-[#BCCCDC] rounded bg-white"
          >
            <option value="Open">Open</option>
            <option value="Busy">Busy</option>
            <option value="Restricted">Restricted</option>
            <option value="Closed">Closed</option>
            <option value="Safety Alert">Safety Alert</option>
          </select>
        </div>
        <div>
          <label className="block font-semibold text-[#486581] mb-1">
            Approved Max / Win
          </label>
          <input
            type="number"
            min={2}
            max={200}
            value={maxCap}
            onChange={(e) => setMaxCap(Number(e.target.value))}
            className="w-full min-h-[38px] px-2 py-1 border border-[#BCCCDC] rounded font-mono"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#486581] mb-1">
            Advance Quota
          </label>
          <input
            type="number"
            min={0}
            max={maxCap}
            value={adv}
            onChange={(e) => setAdv(Number(e.target.value))}
            className="w-full min-h-[38px] px-2 py-1 border border-[#BCCCDC] rounded font-mono"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#486581] mb-1">
            Walk-In Quota
          </label>
          <input
            type="number"
            min={0}
            max={maxCap}
            value={walk}
            onChange={(e) => setWalk(Number(e.target.value))}
            className="w-full min-h-[38px] px-2 py-1 border border-[#BCCCDC] rounded font-mono"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#486581] mb-1">
            Wheelchair Pool
          </label>
          <input
            type="number"
            min={0}
            max={100}
            value={wcPool}
            onChange={(e) => setWcPool(Number(e.target.value))}
            className="w-full min-h-[38px] px-2 py-1 border border-[#BCCCDC] rounded font-mono"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#486581] mb-1">
            Volunteer Pool
          </label>
          <input
            type="number"
            min={0}
            max={100}
            value={volPool}
            onChange={(e) => setVolPool(Number(e.target.value))}
            className="w-full min-h-[38px] px-2 py-1 border border-[#BCCCDC] rounded font-mono"
          />
        </div>
      </div>

      <div className="p-3 rounded-lg bg-[#FEF2F2]/70 border border-[#FECACA] space-y-2">
        <label className="flex items-center gap-2 text-xs font-bold text-[#991B1B]">
          <input
            type="checkbox"
            checked={suspended}
            onChange={(e) => setSuspended(e.target.checked)}
            className="w-4 h-4 accent-[#B91C1C]"
          />
          <span>Suspend Automatic Allocations for this Ghat (Unsafe / Overcrowded)</span>
        </label>
        {suspended && (
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for suspending allocations (e.g. High river current)"
            className="w-full min-h-[36px] px-2.5 py-1 border border-[#FCA5A5] rounded bg-white text-xs"
          />
        )}
      </div>

      <button
        type="button"
        disabled={adv + walk > maxCap}
        onClick={() =>
          onSave({
            status,
            bookingsSuspended: suspended,
            suspensionReason: suspended ? reason : '',
            approvedMaxCapacityPerWindow: maxCap,
            advanceQuotaPerWindow: adv,
            walkInQuotaPerWindow: walk,
            wheelchairPoolSize: wcPool,
            volunteerPoolSize: volPool,
            isSampleData: false,
          })
        }
        className="px-4 py-2 rounded-lg bg-[#0F2B46] text-white text-xs font-semibold hover:bg-[#173D63] disabled:opacity-50 cursor-pointer"
      >
        Save Ghat Status &amp; Safe Capacity
      </button>
    </div>
  );
};

const IncidentResolutionCard: React.FC<{
  incident: IncidentRecord;
  onUpdate: (status: IncidentStatus, notes: string) => void;
}> = ({ incident, onUpdate }) => {
  const [status, setStatus] = useState<IncidentStatus>(incident.status);
  const [notes, setNotes] = useState(incident.resolutionNotes || '');
  return (
    <div className="p-4 rounded-lg border border-[#D8E2EC] bg-[#F7F9FB] space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-mono font-bold text-[#0F2B46]">
            {incident.incidentId}
          </span>{' '}
          · <strong className="text-[#B91C1C]">{incident.severity}</strong> ·{' '}
          <strong>{incident.category}</strong> ({incident.ghatName.split('(')[0]})
        </div>
        <span className="font-semibold text-[#486581]">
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
          placeholder="Resolution / dispatch notes..."
          className="flex-1 min-w-[200px] min-h-[36px] px-2.5 py-1 border border-[#BCCCDC] rounded bg-white text-xs"
        />
        <button
          type="button"
          onClick={() => onUpdate(status, notes)}
          className="px-3.5 py-2 rounded bg-[#0F2B46] text-white font-semibold cursor-pointer"
        >
          Update Incident
        </button>
      </div>
    </div>
  );
};

const StaffRoleRow: React.FC<{
  staff: StaffUserProfile;
  ghats: ReturnType<typeof useSahaya>['ghats'];
  isSelf: boolean;
  onSave: (u: {
    role: StaffRole;
    active: boolean;
    assignedZoneId: string;
    assignedGhatId: string;
    skills: string;
  }) => void;
}> = ({ staff, ghats, isSelf, onSave }) => {
  const sanitizedRole: StaffRole =
    staff.role === 'helpdesk' ||
    staff.role === 'zoneCoordinator' ||
    staff.role === 'volunteer' ||
    staff.role === 'mainAdmin' ||
    staff.role === 'unassigned'
      ? staff.role
      : 'unassigned';
  const [role, setRole] = useState<StaffRole>(sanitizedRole);
  const [active, setActive] = useState<boolean>(staff.active);
  const [skills, setSkills] = useState<string>(staff.skills || '');
  const [ghatId, setGhatId] = useState<string>(
    staff.assignedGhatId || ghats[0]?.ghatId || 'ghat-pushkar'
  );

  return (
    <tr>
      <td className="py-3 px-3">
        <div className="font-semibold text-[#0F2B46]">
          {staff.displayName}{' '}
          {isSelf && (
            <span className="text-[10px] font-mono text-[#0D6E6E]">(You)</span>
          )}
        </div>
        <div className="text-xs text-[#627D98]">{staff.email}</div>
      </td>
      <td className="py-3 px-3">
        <select
          value={role}
          disabled={isSelf}
          onChange={(e) => setRole(e.target.value as StaffRole)}
          className="min-h-[36px] px-2 py-1 border border-[#BCCCDC] rounded text-xs bg-white font-mono disabled:bg-[#F4F7FA]"
        >
          <option value="unassigned">unassigned</option>
          <option value="helpdesk">helpdesk</option>
          <option value="zoneCoordinator">zoneCoordinator</option>
          <option value="volunteer">volunteer</option>
          <option value="mainAdmin">mainAdmin</option>
        </select>
      </td>
      <td className="py-3 px-3">
        <select
          value={ghatId}
          disabled={isSelf}
          onChange={(e) => setGhatId(e.target.value)}
          className="min-h-[36px] px-2 py-1 border border-[#BCCCDC] rounded text-xs bg-white disabled:bg-[#F4F7FA]"
        >
          {ghats.map((g) => (
            <option key={g.ghatId} value={g.ghatId}>
              {g.name.split('(')[0]}
            </option>
          ))}
        </select>
      </td>
      <td className="py-3 px-3">
        <input
          type="text"
          value={skills}
          disabled={isSelf}
          onChange={(e) => setSkills(e.target.value)}
          placeholder="Skills..."
          className="w-36 min-h-[34px] px-2 py-1 border border-[#BCCCDC] rounded text-xs bg-white disabled:bg-[#F4F7FA]"
        />
        <div className="text-[11px] text-[#627D98] mt-0.5">
          {staff.availability}
        </div>
      </td>
      <td className="py-3 px-3">
        <input
          type="checkbox"
          checked={active}
          disabled={isSelf}
          onChange={(e) => setActive(e.target.checked)}
          className="w-4 h-4 accent-[#15803D]"
        />
      </td>
      <td className="py-3 px-3 text-right">
        <button
          type="button"
          disabled={isSelf}
          title={isSelf ? 'Cannot modify your own role or active status' : 'Save role changes'}
          onClick={() => {
            const g = ghats.find((x) => x.ghatId === ghatId);
            onSave({
              role,
              active,
              assignedGhatId: ghatId,
              assignedZoneId: g?.zoneId || 'zone-rajamahendravaram',
              skills,
            });
          }}
          className="px-3 py-1.5 rounded bg-[#0F2B46] text-white text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isSelf ? 'Locked' : 'Save'}
        </button>
      </td>
    </tr>
  );
};
