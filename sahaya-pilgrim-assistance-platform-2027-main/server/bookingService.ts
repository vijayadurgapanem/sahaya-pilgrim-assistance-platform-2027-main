import { initializeApp, getApps } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import {
  DEFAULT_EVENT_SETTINGS,
  DEFAULT_GHATS,
} from '../src/data/defaultData.ts';
import type {
  BookingChannel,
  BookingRecord,
  BookingStatus,
  BookingSubmissionInput,
  BookingTrackerRecord,
  BookingType,
  CompanionPreference,
  EventSettings,
  Ghat,
  LanguageCode,
  OfflineStationQuota,
  SessionType,
  SlotCapacity,
  StatusHistoryEntry,
} from '../src/types/sahaya';
import {
  firestoreRestBeginTransaction,
  firestoreRestBatchGet,
  firestoreRestCommit,
  firestoreRestRollback,
  SERVER_TIMESTAMP_SENTINEL,
  verifyStaffBearerToken,
  type RestWriteSpec,
  type VerifiedStaffCaller,
} from './firebaseAuthAndRest.ts';
import { createBookingEventSpec } from './operationsService.ts';
import { createSignedQrToken } from './qrSecurity.ts';

const SERVER_APP_NAME = 'sahaya-server-booking-engine';
const serverApp =
  getApps().find((a) => a.name === SERVER_APP_NAME) ||
  initializeApp(firebaseConfig, SERVER_APP_NAME);
const serverDb = getFirestore(serverApp, firebaseConfig.firestoreDatabaseId);

export interface ServerBookingResult {
  ok: boolean;
  httpStatus: number;
  booking?: BookingRecord;
  tracker?: BookingTrackerRecord;
  idempotentReplay?: boolean;
  capacityUnavailable?: boolean;
  duplicateFound?: boolean;
  ghatSuspended?: boolean;
  alternateSession?: SessionType;
  reason?: string;
}

// Bounded in-memory idempotency cache (15-min TTL) so rapid retries return the exact original confirmation
interface CachedAllocation {
  expiresAt: number;
  result: ServerBookingResult;
}
const idempotencyCache = new Map<string, CachedAllocation>();
const IDEMPOTENCY_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;

function pruneIdempotencyCache(): void {
  const now = Date.now();
  for (const [k, v] of idempotencyCache.entries()) {
    if (v.expiresAt <= now) {
      idempotencyCache.delete(k);
    }
  }
  while (idempotencyCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = idempotencyCache.keys().next().value;
    if (!oldestKey) break;
    idempotencyCache.delete(oldestKey);
  }
}

function buildSlotKey(
  ghatId: string,
  visitDate: string,
  session: SessionType,
  windowIndex: number
): string {
  const cleanDate = visitDate.replace(/[^0-9]/g, '');
  return `${ghatId}_${cleanDate}_${session}_${windowIndex}`;
}

function buildStationQuotaKey(
  stationId: string,
  visitDate: string,
  session: SessionType
): string {
  const cleanDate = visitDate.replace(/[^0-9]/g, '');
  const cleanStation = stationId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 48);
  return `STQ_${cleanStation}_${cleanDate}_${session}`;
}

function buildDedupeKey(
  mobile: string,
  visitDate: string,
  session: SessionType
): string {
  const normalized = `${mobile.replace(/\D/g, '')}|${visitDate}|${session}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `dd_${h1.toString(16).padStart(8, '0')}_${h2.toString(16).padStart(8, '0')}`;
}

function generateBookingId(idempotencySeed?: string): string {
  if (idempotencySeed && idempotencySeed.trim().length > 0) {
    let h = 0x811c9dc5;
    for (let i = 0; i < idempotencySeed.length; i++) {
      h ^= idempotencySeed.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    const suffix = String((h % 899999) + 100000);
    return `SHY-2027-${suffix}`;
  }
  const num = Math.floor(100000 + Math.random() * 900000);
  return `SHY-2027-${num}`;
}

function generateBookingPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function getWindowList(settings: EventSettings, session: SessionType): string[] {
  return session === 'morning'
    ? settings.morningWindows
    : settings.afternoonWindows;
}

function buildNextStepsMessage(
  status: BookingStatus,
  ghatName: string,
  reportingLocation: string,
  arrivalWindow: string,
  wheelchairRequired: boolean
): string {
  switch (status) {
    case 'Ready for Arrival':
    case 'Booking Confirmed':
    case 'Confirmed':
      return `Arrive at ${reportingLocation} (${ghatName}) during your assigned reporting window (${arrivalWindow}) with your QR pass and Booking ID. This 30-minute window is for check-in reporting, not your bathing duration.${
        wheelchairRequired
          ? ' Your wheelchair reservation will be issued at check-in.'
          : ''
      }`;
    case 'Waitlisted':
      return 'Your request is currently on the waitlist because requested session capacity or mandatory resources are full. Check back here or contact the Help Desk if a slot opens.';
    case 'Allocation Failed / Staff Review Required':
      return 'Automatic allocation could not verify safe Ghat capacity or mandatory resources. Staff review is required—please visit the Help Desk or call the official helpline.';
    default:
      return 'Check Track My Booking with your Booking ID and PIN for live updates.';
  }
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizeId(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
}

const VALID_LANGS: LanguageCode[] = ['en', 'te', 'hi'];
const VALID_SESSIONS: SessionType[] = ['morning', 'afternoon'];
const VALID_COMPANIONS: CompanionPreference[] = [
  'family_companion',
  'sahaya_volunteer',
];

interface AllocationCandidate {
  ghat: Ghat;
  windowIndex: number;
  arrivalWindow: string;
  slotKey: string;
  score: number;
  preferredMatched: boolean;
  occupancyPct: number;
  hadLiveRecords: boolean;
}

/**
 * Trusted Server-Side Central Automatic Arrival-Window Allocation Engine.
 *
 * Channel & Auth Separation:
 * - Public Advance / IVR (`advance`, `ivr`): No staff login required; strictly consumes `advanceQuota` only.
 * - Help Desk Walk-In (`walk_in` / `helpdesk`): Requires Firebase Admin-verified ID token of active
 *   `helpdesk`, `zoneCoordinator`, or `mainAdmin`, strictly enforcing `assignedGhatId`/`assignedZoneId`.
 * - Offline Station Sync (`offline_sync` / `offline_station`): Requires verified staff token plus
 *   server-side station identity and atomic `offlineStationQuotas` enforcement.
 *
 * Resource Accounting Model:
 * - Per-pilgrim counters (`advanceUsed`, `walkInUsed`): incremented by `pilgrimsCount` (1..4).
 * - Per-booking assistance counters (`wheelchairReserved`, `volunteerReserved`): incremented by `1`
 *   when wheelchair or SAHAYA volunteer squad assistance is requested.
 */
export async function allocateBookingOnServer(
  rawBody: unknown,
  authHeader?: string
): Promise<ServerBookingResult> {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Invalid booking request payload.',
    };
  }

  const body = rawBody as Partial<BookingSubmissionInput>;

  const rawBookingType = typeof body.bookingType === 'string' ? body.bookingType : 'advance';
  const rawChannel = typeof body.channel === 'string' ? body.channel : 'web';
  const rawOfflineReqId = sanitizeId(body.offlineRequestId || '', 80);
  const rawOfflineStationId = sanitizeId(body.offlineStationId || '', 64);

  const requestsWalkIn =
    rawBookingType === 'walk_in' || rawChannel === 'helpdesk';
  const requestsOfflineSync =
    rawBookingType === 'offline_sync' ||
    rawChannel === 'offline_station' ||
    rawOfflineReqId.length > 0 ||
    rawOfflineStationId.length > 0;

  let bookingType: BookingType;
  let channel: BookingChannel;
  let verifiedStaff: VerifiedStaffCaller | null = null;

  // 1. Strict Channel Authorization Gate (Never trust client-provided role, UID, channel, or bookingType)
  if (requestsOfflineSync) {
    const authCheck = await verifyStaffBearerToken(authHeader, [
      'helpdesk',
      'zoneCoordinator',
      'mainAdmin',
    ]);
    if (!authCheck.ok) {
      return {
        ok: false,
        httpStatus: authCheck.httpStatus,
        reason: authCheck.reason,
      };
    }
    verifiedStaff = authCheck.staff;
    bookingType = 'offline_sync';
    channel = 'offline_station';

    if (rawOfflineStationId.length < 3 || rawOfflineReqId.length < 6) {
      return {
        ok: false,
        httpStatus: 400,
        reason:
          'Valid offlineStationId (min 3 chars) and offlineRequestId (min 6 chars) are required for offline synchronisation.',
      };
    }
  } else if (requestsWalkIn) {
    const authCheck = await verifyStaffBearerToken(authHeader, [
      'helpdesk',
      'zoneCoordinator',
      'mainAdmin',
    ]);
    if (!authCheck.ok) {
      return {
        ok: false,
        httpStatus: authCheck.httpStatus,
        reason: authCheck.reason,
      };
    }
    verifiedStaff = authCheck.staff;
    bookingType = 'walk_in';
    channel = 'helpdesk';
  } else {
    // Public Advance / IVR path: strictly reject any forged privileged bookingType/channel values
    if (
      rawBookingType !== 'advance' &&
      rawBookingType !== 'ivr'
    ) {
      return {
        ok: false,
        httpStatus: 403,
        reason: 'Public booking endpoint only permits advance or IVR requests.',
      };
    }
    if (rawChannel !== 'web' && rawChannel !== 'ivr') {
      return {
        ok: false,
        httpStatus: 403,
        reason: 'Invalid public booking channel.',
      };
    }
    bookingType = rawBookingType === 'ivr' || rawChannel === 'ivr' ? 'ivr' : 'advance';
    channel = bookingType === 'ivr' ? 'ivr' : 'web';
  }

  // 2. Strict server-side input validation (IVR channel allows non-literate callers to omit typed name)
  const rawPilgrimName = sanitizeText(body.pilgrimName, 120);
  let profileIncomplete = false;
  let pilgrimName = rawPilgrimName;
  if (pilgrimName.length < 2) {
    if (channel === 'ivr') {
      pilgrimName = 'IVR Caller (Details Pending at Help Desk)';
      profileIncomplete = true;
    } else {
      return {
        ok: false,
        httpStatus: 400,
        reason: 'Pilgrim full name is required (at least 2 characters).',
      };
    }
  }

  const cleanMobile =
    typeof body.mobile === 'string'
      ? body.mobile.replace(/\D/g, '').slice(0, 15)
      : '';
  if (cleanMobile.length < 10) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Please enter a valid 10-digit mobile number.',
    };
  }

  const ageNum = Number(body.age ?? (channel === 'ivr' ? 68 : NaN));
  if (!Number.isFinite(ageNum) || ageNum < 1 || ageNum > 120) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Please enter a valid pilgrim age between 1 and 120.',
    };
  }
  const age = Math.round(ageNum);

  const preferredLanguage: LanguageCode = VALID_LANGS.includes(
    body.preferredLanguage as LanguageCode
  )
    ? (body.preferredLanguage as LanguageCode)
    : 'en';

  const visitDate = sanitizeText(body.visitDate, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Please select a valid visit date (YYYY-MM-DD).',
    };
  }

  if (!VALID_SESSIONS.includes(body.session as SessionType)) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Please select Morning or Afternoon session.',
    };
  }
  const session = body.session as SessionType;

  if (!VALID_COMPANIONS.includes(body.companionPreference as CompanionPreference)) {
    return {
      ok: false,
      httpStatus: 400,
      reason:
        'Please select either One Family Companion or SAHAYA Volunteer Assistance Squad.',
    };
  }
  const companionPreference = body.companionPreference as CompanionPreference;

  const rawEmergencyName = sanitizeText(body.emergencyContactName, 120);
  const rawEmergPhone =
    typeof body.emergencyContactPhone === 'string'
      ? body.emergencyContactPhone.replace(/\D/g, '').slice(0, 15)
      : '';
  let emergencyContactName = rawEmergencyName;
  let cleanEmergPhone = rawEmergPhone;
  if (emergencyContactName.length < 2 || cleanEmergPhone.length < 10) {
    if (channel === 'ivr') {
      emergencyContactName =
        rawEmergencyName.length >= 2
          ? rawEmergencyName
          : 'Emergency Contact (Pending Help Desk)';
      cleanEmergPhone = rawEmergPhone.length >= 10 ? rawEmergPhone : cleanMobile;
      profileIncomplete = true;
    } else {
      return {
        ok: false,
        httpStatus: 400,
        reason:
          'Emergency contact name and a valid 10-digit emergency phone number are required.',
      };
    }
  }

  if (body.emergencyContactConsent !== true) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Emergency contact consent is required before submitting.',
    };
  }

  const demoMode = body.demoMode === true;

  const rawPilgrimsCount = Number(body.pilgrimsCount ?? 1);
  if (
    !Number.isFinite(rawPilgrimsCount) ||
    !Number.isInteger(rawPilgrimsCount) ||
    rawPilgrimsCount < 1 ||
    rawPilgrimsCount > 4
  ) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Pilgrim count must be a whole number between 1 and 4.',
    };
  }
  const pilgrimsCount = rawPilgrimsCount;
  const capacityUnits = pilgrimsCount;

  const wheelchairRequired = Boolean(body.wheelchairRequired);
  const allowWaitlist = Boolean(body.allowWaitlist);
  const mobilityRequirements =
    sanitizeText(body.mobilityRequirements, 300) ||
    'Elderly / mobility assistance';
  const companionName =
    companionPreference === 'family_companion'
      ? sanitizeText(body.companionName, 120)
      : '';
  let preferredGhatId = sanitizeId(
    body.preferredGhatId || body.ghatId || '',
    64
  );
  const offlineRequestId = bookingType === 'offline_sync' ? rawOfflineReqId : '';
  const offlineStationId = bookingType === 'offline_sync' ? rawOfflineStationId : '';
  const idempotencyKey = sanitizeId(
    offlineRequestId || body.idempotencyKey || '',
    128
  );

  // 3. Server-side idempotency cache check
  pruneIdempotencyCache();
  const cacheScopeKey = idempotencyKey
    ? `${bookingType}:${verifiedStaff?.uid || 'public'}:${idempotencyKey}`
    : '';
  if (cacheScopeKey) {
    const cached = idempotencyCache.get(cacheScopeKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.result,
        idempotentReplay: true,
      };
    }
  }

  // 4. Load authoritative eventSettings, Ghats, and live slotCapacities from Firestore
  let settings: EventSettings = DEFAULT_EVENT_SETTINGS;
  let liveGhats: Ghat[] = DEFAULT_GHATS;
  let existingSlots: SlotCapacity[] = [];

  try {
    const [settingsSnap, ghatsSnap, slotsSnap] = await Promise.all([
      getDoc(doc(serverDb, 'eventSettings', 'pushkaralu_2027')),
      getDocs(query(collection(serverDb, 'ghats'), limit(20))),
      getDocs(
        query(
          collection(serverDb, 'slotCapacities'),
          where('visitDate', '==', visitDate),
          where('session', '==', session),
          limit(100)
        )
      ),
    ]);

    if (settingsSnap.exists()) {
      settings = {
        ...DEFAULT_EVENT_SETTINGS,
        ...(settingsSnap.data() as Partial<EventSettings>),
      };
    }
    if (!ghatsSnap.empty) {
      liveGhats = ghatsSnap.docs.map((d) => d.data() as Ghat);
    }
    existingSlots = slotsSnap.docs.map((d) => d.data() as SlotCapacity);
  } catch (err) {
    return {
      ok: false,
      httpStatus: 503,
      reason: `Unable to read live Ghat capacity from Firestore: ${
        err instanceof Error ? err.message : 'Service temporarily unavailable.'
      }`,
    };
  }

  // Enforce strict Ghat / Zone Scope for Help Desk and Zone Coordinator
  let scopedGhats = liveGhats;
  if (verifiedStaff) {
    if (verifiedStaff.role === 'helpdesk') {
      if (!verifiedStaff.assignedGhatId) {
        return {
          ok: false,
          httpStatus: 403,
          reason: 'Help Desk account has no assigned Ghat configured.',
        };
      }
      if (preferredGhatId && preferredGhatId !== verifiedStaff.assignedGhatId) {
        return {
          ok: false,
          httpStatus: 403,
          reason: `Help Desk officers may only register bookings for their assigned Ghat (${verifiedStaff.assignedGhatId}).`,
        };
      }
      preferredGhatId = verifiedStaff.assignedGhatId;
      scopedGhats = liveGhats.filter(
        (g) => g.ghatId === verifiedStaff!.assignedGhatId
      );
    } else if (verifiedStaff.role === 'zoneCoordinator') {
      if (!verifiedStaff.assignedZoneId) {
        return {
          ok: false,
          httpStatus: 403,
          reason: 'Zone Coordinator account has no assigned zone configured.',
        };
      }
      scopedGhats = liveGhats.filter(
        (g) => g.zoneId === verifiedStaff!.assignedZoneId
      );
      if (
        preferredGhatId &&
        !scopedGhats.some((g) => g.ghatId === preferredGhatId)
      ) {
        return {
          ok: false,
          httpStatus: 403,
          reason: `Zone Coordinator cannot allocate bookings for a Ghat outside zone ${verifiedStaff.assignedZoneId}.`,
        };
      }
    }
  }

  // Validate requested date falls within configured Pushkaralu event window
  if (visitDate < settings.startDate || visitDate > settings.endDate) {
    return {
      ok: false,
      httpStatus: 400,
      reason: `Visit date must be within Godavari Pushkaralu 2027 dates (${settings.startDate} to ${settings.endDate}).`,
    };
  }

  const windows = getWindowList(settings, session);
  const dedupeKey = buildDedupeKey(cleanMobile, visitDate, session);
  const bookingId = generateBookingId(idempotencyKey || undefined);
  const bookingPin = generateBookingPin();
  const trackerKey = `${bookingId}_${bookingPin}`;
  const isWalkIn = bookingType === 'walk_in' || bookingType === 'offline_sync';

  const slotMap = new Map<string, SlotCapacity>();
  for (const s of existingSlots) {
    slotMap.set(s.slotKey, s);
  }

  // Filter safe & open Ghats within authorised scope
  const eligibleGhats = scopedGhats.filter(
    (g) => !g.bookingsSuspended && (g.status === 'Open' || g.status === 'Busy')
  );

  const complexityScore =
    (age >= 75 ? 1 : 0) +
    (wheelchairRequired ? 1 : 0) +
    (companionPreference === 'sahaya_volunteer' ? 1 : 0) +
    (pilgrimsCount > 1 ? 1 : 0);

  // Rank eligible Ghat + 30-minute reporting window candidates using multi-pilgrim capacity units
  const candidates: AllocationCandidate[] = [];
  for (const ghat of eligibleGhats) {
    const preferredMatched =
      Boolean(preferredGhatId) && ghat.ghatId === preferredGhatId;
    for (let windowIndex = 0; windowIndex < windows.length; windowIndex++) {
      const arrivalWindow = windows[windowIndex];
      const slotKey = buildSlotKey(ghat.ghatId, visitDate, session, windowIndex);
      const slot = slotMap.get(slotKey);
      if (slot?.suspended) continue;

      const maxCap = slot?.approvedMaxCapacity ?? ghat.approvedMaxCapacityPerWindow;
      const advQuota = slot?.advanceQuota ?? ghat.advanceQuotaPerWindow;
      const walkQuota = slot?.walkInQuota ?? ghat.walkInQuotaPerWindow;
      const advUsed = slot?.advanceUsed ?? 0;
      const walkUsed = slot?.walkInUsed ?? 0;
      const wcPool = slot?.wheelchairPool ?? ghat.wheelchairPoolSize;
      const wcUsed = slot?.wheelchairReserved ?? 0;
      const volPool = slot?.volunteerPool ?? ghat.volunteerPoolSize;
      const volUsed = slot?.volunteerReserved ?? 0;

      const totalUsed = advUsed + walkUsed;
      const quotaOk = isWalkIn
        ? walkUsed + capacityUnits <= walkQuota
        : advUsed + capacityUnits <= advQuota;
      const capOk = totalUsed + capacityUnits <= maxCap;
      const wcOk = !wheelchairRequired || wcUsed + 1 <= wcPool;
      const volOk =
        companionPreference !== 'sahaya_volunteer' || volUsed + 1 <= volPool;

      if (!quotaOk || !capOk || !wcOk || !volOk) continue;

      const occupancyPct =
        maxCap > 0 ? Math.round((totalUsed / maxCap) * 100) : 100;
      const prefPenalty = preferredMatched ? 0 : preferredGhatId ? 30 : 0;
      const busyPenalty = ghat.status === 'Busy' ? 12 + complexityScore * 4 : 0;
      const wcHeadroomBonus =
        wheelchairRequired && wcPool > 0
          ? Math.round(((wcPool - wcUsed) / wcPool) * -10)
          : 0;
      const volHeadroomBonus =
        companionPreference === 'sahaya_volunteer' && volPool > 0
          ? Math.round(((volPool - volUsed) / volPool) * -10)
          : 0;
      const distributionScore = occupancyPct * 1.4 + windowIndex * 1.5;
      const score =
        prefPenalty +
        busyPenalty +
        distributionScore +
        wcHeadroomBonus +
        volHeadroomBonus;

      candidates.push({
        ghat,
        windowIndex,
        arrivalWindow,
        slotKey,
        score,
        preferredMatched,
        occupancyPct,
        hadLiveRecords: existingSlots.length > 0,
      });
    }
  }

  candidates.sort((a, b) => a.score - b.score);

  const submittedIso = new Date().toISOString();

  // Helper to construct identical BookingRecord + BookingTrackerRecord payloads
  const buildAllocatedPayloads = (
    liveGhat: Ghat,
    cand: AllocationCandidate,
    slotData: SlotCapacity,
    newWcReserved: number,
    newVolReserved: number,
    tsValue: unknown
  ) => {
    const nowIso = new Date().toISOString();
    const wheelchairStatus = wheelchairRequired ? 'Reserved' : 'Not Required';

    const allocationReason = [
      cand.preferredMatched
        ? `Matched preferred Ghat (${liveGhat.name.split('(')[0].trim()}).`
        : preferredGhatId
          ? `Auto-routed to ${liveGhat.name.split('(')[0].trim()} (preferred Ghat busy/full).`
          : `Auto-selected ${liveGhat.name.split('(')[0].trim()}.`,
      `Window ${cand.arrivalWindow} (${capacityUnits} pilgrim unit${capacityUnits > 1 ? 's' : ''}, ${cand.occupancyPct}% prior load, complexity ${complexityScore}/4).`,
      wheelchairRequired
        ? `WC ${newWcReserved}/${slotData.wheelchairPool}.`
        : 'No WC.',
      companionPreference === 'sahaya_volunteer'
        ? `Vol ${newVolReserved}/${slotData.volunteerPool}.`
        : 'Family companion.',
    ]
      .join(' ')
      .slice(0, 480);

    // Enforce the 3-day advance confirmation policy in production mode;
    // Demo Mode (explicitly flagged isDemo: true) or same-day walk-in confirms immediately with signed QR.
    const visitMs = Date.parse(`${visitDate}T00:00:00Z`);
    const todayMs = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
    const daysUntilVisit = Math.ceil((visitMs - todayMs) / (1000 * 60 * 60 * 24));
    const requiresThreeDayHold =
      (bookingType === 'advance' || bookingType === 'ivr') &&
      !demoMode &&
      daysUntilVisit > 3;

    const finalStatus: BookingStatus = requiresThreeDayHold
      ? 'Pending Allocation'
      : 'Ready for Arrival';
    const confirmationState = requiresThreeDayHold
      ? ('pending_3day_confirmation' as const)
      : demoMode
        ? ('demo_accelerated' as const)
        : bookingType === 'walk_in'
          ? ('same_day_walk_in' as const)
          : ('confirmed' as const);

    const qrBundle = requiresThreeDayHold
      ? { qrToken: '', qrNonce: '' }
      : createSignedQrToken(bookingId);

    const statusHistory: StatusHistoryEntry[] = requiresThreeDayHold
      ? [
          {
            status: 'Request Submitted',
            timestampIso: submittedIso,
            note: `Received via ${channel} (${bookingType.replace('_', ' ')}).`,
          },
          {
            status: 'Pending Allocation',
            timestampIso: nowIso,
            note: `3-day advance policy: ${capacityUnits} capacity unit(s) reserved at ${liveGhat.name} (${cand.arrivalWindow}). Final confirmation & QR pass will be issued 3 days before ${visitDate}.`,
          },
        ]
      : [
          {
            status: 'Request Submitted',
            timestampIso: submittedIso,
            note: `Received via ${channel} (${bookingType.replace('_', ' ')}).`,
          },
          {
            status: 'Pending Allocation',
            timestampIso: submittedIso,
            note: `Server evaluating safe Ghats and ${session} reporting windows for ${visitDate} (${capacityUnits} pilgrim${capacityUnits > 1 ? 's' : ''}).`,
          },
          {
            status: 'Resources Verified',
            timestampIso: nowIso,
            note: `Reserved ${capacityUnits} capacity unit(s). ${
              wheelchairRequired ? 'Wheelchair reserved in pool; ' : ''
            }${
              companionPreference === 'sahaya_volunteer'
                ? 'Volunteer squad pool reserved.'
                : 'Family companion noted.'
            }`,
          },
          {
            status: 'Arrival Window Assigned',
            timestampIso: nowIso,
            note: `Server allocated ${cand.arrivalWindow} reporting window at ${liveGhat.name}.`,
          },
          {
            status: 'Booking Confirmed',
            timestampIso: nowIso,
            note: demoMode
              ? 'Demo Mode accelerated confirmation committed with signed QR pass.'
              : 'Atomic transaction committed slot and resource reservations with signed QR pass.',
          },
          {
            status: 'Ready for Arrival',
            timestampIso: nowIso,
            note: `Report at ${liveGhat.reportingLocation} during ${cand.arrivalWindow}.`,
          },
        ];

    const nextSteps = requiresThreeDayHold
      ? `Request received and ${cand.arrivalWindow} slot tentatively reserved at ${liveGhat.name}. Final confirmation and your signed QR pass will be issued 3 days before ${visitDate} after live safety and capacity revalidation.`
      : buildNextStepsMessage(
          'Ready for Arrival',
          liveGhat.name,
          liveGhat.reportingLocation,
          cand.arrivalWindow,
          wheelchairRequired
        );

    const bookingPayload: BookingRecord = {
      bookingId,
      bookingPin,
      dedupeKey,
      idempotencyKey: (idempotencyKey || bookingId).slice(0, 128),
      bookingType,
      channel,
      offlineRequestId,
      offlineStationId,
      pilgrimName,
      profileIncomplete,
      mobile: cleanMobile,
      age,
      preferredLanguage,
      visitDate,
      session,
      windowIndex: cand.windowIndex,
      arrivalWindow: cand.arrivalWindow,
      slotKey: cand.slotKey,
      preferredGhatId,
      ghatId: liveGhat.ghatId,
      ghatName: liveGhat.name,
      zoneId: liveGhat.zoneId,
      reportingLocation: liveGhat.reportingLocation,
      pilgrimsCount,
      capacityUnitsReserved: capacityUnits,
      capacityReleased: false,
      mobilityRequirements,
      wheelchairRequired,
      companionPreference,
      companionName,
      emergencyContactName,
      emergencyContactPhone: cleanEmergPhone,
      emergencyContactConsent: true,
      status: finalStatus,
      confirmationState,
      isDemo: demoMode,
      qrToken: qrBundle.qrToken,
      qrNonce: qrBundle.qrNonce,
      verificationStatus: 'Unverified',
      statusHistory,
      allocationReason,
      checkinStatus: 'Not Checked In',
      wheelchairStatus,
      wheelchairAssetId: '',
      assignedVolunteerUid: '',
      assignedVolunteerName: '',
      volunteerTaskStatus: 'Unassigned',
      priority: complexityScore >= 2 ? 'High' : 'Standard',
      notes: '',
      createdAt: tsValue,
      updatedAt: tsValue,
    };

    const trackerPayload: BookingTrackerRecord = {
      trackerKey,
      bookingId,
      bookingType,
      status: finalStatus,
      confirmationState,
      isDemo: demoMode,
      qrToken: qrBundle.qrToken,
      profileIncomplete,
      statusHistory,
      nextSteps,
      visitDate,
      ghatId: liveGhat.ghatId,
      ghatName: liveGhat.name,
      preferredGhatMatched: cand.preferredMatched,
      session,
      arrivalWindow: cand.arrivalWindow,
      reportingLocation: liveGhat.reportingLocation,
      companionPreference,
      wheelchairRequired,
      wheelchairStatus,
      wheelchairAssetId: '',
      checkinStatus: 'Not Checked In',
      updatedAt: tsValue,
    };

    return { bookingPayload, trackerPayload };
  };

  // =========================================================================
  // PATH A: AUTHENTICATED STAFF TRANSACTION (Help Desk Walk-In / Offline Sync)
  // Executes via Firestore REST API using the verified staff Bearer ID token so
  // Firestore security rules independently enforce staff role, Ghat/Zone scope,
  // walkInUsed quota, and server-side offlineStationQuotas atomically.
  // =========================================================================
  if (verifiedStaff) {
    const stationQuotaKey =
      bookingType === 'offline_sync'
        ? buildStationQuotaKey(offlineStationId, visitDate, session)
        : '';

    for (const cand of candidates.slice(0, 6)) {
      for (let retry = 0; retry < 3; retry++) {
        const txStart = await firestoreRestBeginTransaction(verifiedStaff.idToken);
        if (!txStart.ok) {
          return {
            ok: false,
            httpStatus: txStart.status === 403 ? 403 : 500,
            reason: `Unable to start staff allocation transaction: ${txStart.error}`,
          };
        }

        const dedupePath = `bookingDedupe/${dedupeKey}`;
        const ghatPath = `ghats/${cand.ghat.ghatId}`;
        const slotPath = `slotCapacities/${cand.slotKey}`;
        const stationPath = stationQuotaKey
          ? `offlineStationQuotas/${stationQuotaKey}`
          : '';
        const readPaths = stationPath
          ? [dedupePath, ghatPath, slotPath, stationPath]
          : [dedupePath, ghatPath, slotPath];

        const batch = await firestoreRestBatchGet(
          readPaths,
          txStart.transaction,
          verifiedStaff.idToken
        );
        if (!batch.ok) {
          await firestoreRestRollback(txStart.transaction, verifiedStaff.idToken);
          return {
            ok: false,
            httpStatus: batch.status === 403 ? 403 : 500,
            reason: `Staff allocation read denied: ${batch.error}`,
          };
        }

        if (batch.docs.get(dedupePath)) {
          await firestoreRestRollback(txStart.transaction, verifiedStaff.idToken);
          return {
            ok: false,
            httpStatus: 409,
            duplicateFound: true,
            reason:
              'A booking already exists for this mobile number on the selected date and session.',
          };
        }

        const liveGhat = (batch.docs.get(ghatPath) as unknown as Ghat) || cand.ghat;
        if (
          liveGhat.bookingsSuspended ||
          liveGhat.status === 'Closed' ||
          liveGhat.status === 'Restricted' ||
          liveGhat.status === 'Safety Alert'
        ) {
          await firestoreRestRollback(txStart.transaction, verifiedStaff.idToken);
          break; // Try next candidate
        }

        const existingStationDoc = stationPath
          ? (batch.docs.get(stationPath) as unknown as OfflineStationQuota | null)
          : null;
        if (bookingType === 'offline_sync') {
          const currentSynced = existingStationDoc?.syncedCount ?? 0;
          const limitForStation =
            existingStationDoc?.quotaLimit ?? settings.offlineStationQuotaLimit;
          if (currentSynced + 1 > limitForStation) {
            await firestoreRestRollback(txStart.transaction, verifiedStaff.idToken);
            return {
              ok: false,
              httpStatus: 409,
              capacityUnavailable: true,
              reason: `Server offline station quota reached (${currentSynced}/${limitForStation}) for station ${offlineStationId} on ${visitDate} (${session}).`,
            };
          }
        }

        const existingSlot = batch.docs.get(slotPath) as unknown as SlotCapacity | null;
        const slotData: SlotCapacity = existingSlot || {
          slotKey: cand.slotKey,
          ghatId: liveGhat.ghatId,
          visitDate,
          session,
          windowIndex: cand.windowIndex,
          arrivalWindow: cand.arrivalWindow,
          approvedMaxCapacity: liveGhat.approvedMaxCapacityPerWindow,
          advanceQuota: liveGhat.advanceQuotaPerWindow,
          advanceUsed: 0,
          walkInQuota: liveGhat.walkInQuotaPerWindow,
          walkInUsed: 0,
          wheelchairPool: liveGhat.wheelchairPoolSize,
          wheelchairReserved: 0,
          volunteerPool: liveGhat.volunteerPoolSize,
          volunteerReserved: 0,
          suspended: liveGhat.bookingsSuspended,
        };

        if (slotData.suspended) {
          await firestoreRestRollback(txStart.transaction, verifiedStaff.idToken);
          break;
        }

        const totalUsed = slotData.advanceUsed + slotData.walkInUsed;
        const quotaOk = slotData.walkInUsed + capacityUnits <= slotData.walkInQuota;
        const capOk = totalUsed + capacityUnits <= slotData.approvedMaxCapacity;
        const wcOk =
          !wheelchairRequired ||
          slotData.wheelchairReserved + 1 <= slotData.wheelchairPool;
        const volOk =
          companionPreference !== 'sahaya_volunteer' ||
          slotData.volunteerReserved + 1 <= slotData.volunteerPool;

        if (!quotaOk || !capOk || !wcOk || !volOk) {
          await firestoreRestRollback(txStart.transaction, verifiedStaff.idToken);
          break;
        }

        const newWalkInUsed = slotData.walkInUsed + capacityUnits;
        const newWcReserved = wheelchairRequired
          ? slotData.wheelchairReserved + 1
          : slotData.wheelchairReserved;
        const newVolReserved =
          companionPreference === 'sahaya_volunteer'
            ? slotData.volunteerReserved + 1
            : slotData.volunteerReserved;

        const { bookingPayload, trackerPayload } = buildAllocatedPayloads(
          liveGhat,
          cand,
          slotData,
          newWcReserved,
          newVolReserved,
          SERVER_TIMESTAMP_SENTINEL
        );

        const logId = `LOG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

        const writes: RestWriteSpec[] = [
          existingSlot
            ? {
                path: slotPath,
                mode: 'update',
                data: {
                  advanceUsed: slotData.advanceUsed,
                  walkInUsed: newWalkInUsed,
                  wheelchairReserved: newWcReserved,
                  volunteerReserved: newVolReserved,
                  lastBookingId: bookingId,
                  updatedAt: SERVER_TIMESTAMP_SENTINEL,
                },
              }
            : {
                path: slotPath,
                mode: 'create',
                data: {
                  ...slotData,
                  walkInUsed: newWalkInUsed,
                  wheelchairReserved: newWcReserved,
                  volunteerReserved: newVolReserved,
                  lastBookingId: bookingId,
                  updatedAt: SERVER_TIMESTAMP_SENTINEL,
                },
              },
          {
            path: dedupePath,
            mode: 'create',
            data: {
              dedupeKey,
              bookingId,
              visitDate,
              session,
              createdAt: SERVER_TIMESTAMP_SENTINEL,
            },
          },
          {
            path: `bookings/${bookingId}`,
            mode: 'create',
            data: bookingPayload as unknown as Record<string, unknown>,
          },
          {
            path: `bookingTrackers/${trackerKey}`,
            mode: 'create',
            data: trackerPayload as unknown as Record<string, unknown>,
          },
          {
            path: `auditLogs/${logId}`,
            mode: 'create',
            data: {
              logId,
              action:
                bookingType === 'offline_sync'
                  ? 'OFFLINE_SYNC_ALLOCATED'
                  : 'WALKIN_ALLOCATED',
              entityType: 'booking',
              entityId: bookingId,
              actorUid: verifiedStaff.uid,
              actorName: verifiedStaff.displayName.slice(0, 120),
              actorRole: verifiedStaff.role,
              details: `${bookingType} allocated ${capacityUnits} unit(s) at ${liveGhat.ghatId} (${cand.arrivalWindow})`.slice(0, 500),
              createdAt: SERVER_TIMESTAMP_SENTINEL,
            },
          },
          createBookingEventSpec({
            bookingId,
            actionType:
              bookingType === 'offline_sync'
                ? 'OFFLINE_SYNCED'
                : 'AUTOMATIC_ALLOCATION',
            previousState: bookingType === 'offline_sync' ? 'Pending Sync' : 'Request Submitted',
            newState: bookingPayload.status,
            actorUid: verifiedStaff.uid,
            actorName: verifiedStaff.displayName,
            actorRole: verifiedStaff.role,
            ghatId: liveGhat.ghatId,
            zoneId: liveGhat.zoneId,
            reason: `${bookingType} allocated ${capacityUnits} unit(s) at ${liveGhat.name} (${cand.arrivalWindow})${bookingPayload.qrToken ? ' with signed QR pass.' : '.'}`,
            sourceChannel: channel,
            resourceRefs: `slot:${cand.slotKey}${offlineStationId ? `|station:${offlineStationId}` : ''}`,
          }).spec,
        ];

        if (bookingType === 'offline_sync' && stationPath) {
          writes.push(
            existingStationDoc
              ? {
                  path: stationPath,
                  mode: 'update',
                  data: {
                    syncedCount: existingStationDoc.syncedCount + 1,
                    lastBookingId: bookingId,
                    updatedByUid: verifiedStaff.uid,
                    updatedAt: SERVER_TIMESTAMP_SENTINEL,
                  },
                }
              : {
                  path: stationPath,
                  mode: 'create',
                  data: {
                    stationQuotaKey,
                    stationId: offlineStationId,
                    ghatId: liveGhat.ghatId,
                    zoneId: liveGhat.zoneId,
                    visitDate,
                    session,
                    quotaLimit: settings.offlineStationQuotaLimit,
                    syncedCount: 1,
                    lastBookingId: bookingId,
                    updatedByUid: verifiedStaff.uid,
                    updatedAt: SERVER_TIMESTAMP_SENTINEL,
                  },
                }
          );
        }

        const commitRes = await firestoreRestCommit(
          writes,
          verifiedStaff.idToken,
          txStart.transaction
        );
        if (commitRes.ok) {
          const okRes: ServerBookingResult = {
            ok: true,
            httpStatus: 200,
            booking: {
              ...bookingPayload,
              createdAt: submittedIso,
              updatedAt: new Date().toISOString(),
            },
            tracker: {
              ...trackerPayload,
              updatedAt: new Date().toISOString(),
            },
          };
          if (cacheScopeKey) {
            idempotencyCache.set(cacheScopeKey, {
              expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
              result: okRes,
            });
          }
          return okRes;
        }

        await firestoreRestRollback(txStart.transaction, verifiedStaff.idToken);
        if (commitRes.conflict && retry < 2) {
          continue; // Retry transaction on concurrent contention
        }
        return {
          ok: false,
          httpStatus: commitRes.status === 403 ? 403 : 500,
          reason: `Staff allocation transaction rejected: ${commitRes.error}`,
        };
      }
    }
  } else {
    // =========================================================================
    // PATH B: PUBLIC ADVANCE / IVR BOOKING (No Staff Login Required)
    // Strictly consumes advanceQuota only, accounting for pilgrimsCount units.
    // =========================================================================
    const dedupeRef = doc(serverDb, 'bookingDedupe', dedupeKey);
    const bookingRef = doc(serverDb, 'bookings', bookingId);
    const trackerRef = doc(serverDb, 'bookingTrackers', trackerKey);

    for (const cand of candidates.slice(0, 6)) {
      const ghatRef = doc(serverDb, 'ghats', cand.ghat.ghatId);
      const slotRef = doc(serverDb, 'slotCapacities', cand.slotKey);

      for (let retry = 0; retry < 4; retry++) {
        let sawMissingSlot = false;
        let sawSlotAdvanceUsed = -1;
        try {
          const attempt = await runTransaction(serverDb, async (tx) => {
            const dedupeSnap = await tx.get(dedupeRef);
            if (dedupeSnap.exists()) {
              return { status: 'duplicate' as const };
            }

            const ghatSnap = await tx.get(ghatRef);
            const liveGhat: Ghat = ghatSnap.exists()
              ? (ghatSnap.data() as Ghat)
              : cand.ghat;

            if (
              liveGhat.bookingsSuspended ||
              liveGhat.status === 'Closed' ||
              liveGhat.status === 'Restricted' ||
              liveGhat.status === 'Safety Alert'
            ) {
              return { status: 'retry_next' as const };
            }

            const slotSnap = await tx.get(slotRef);
            sawMissingSlot = !slotSnap.exists();
            const slotData: SlotCapacity = slotSnap.exists()
              ? (slotSnap.data() as SlotCapacity)
              : {
                  slotKey: cand.slotKey,
                  ghatId: liveGhat.ghatId,
                  visitDate,
                  session,
                  windowIndex: cand.windowIndex,
                  arrivalWindow: cand.arrivalWindow,
                  approvedMaxCapacity: liveGhat.approvedMaxCapacityPerWindow,
                  advanceQuota: liveGhat.advanceQuotaPerWindow,
                  advanceUsed: 0,
                  walkInQuota: liveGhat.walkInQuotaPerWindow,
                  walkInUsed: 0,
                  wheelchairPool: liveGhat.wheelchairPoolSize,
                  wheelchairReserved: 0,
                  volunteerPool: liveGhat.volunteerPoolSize,
                  volunteerReserved: 0,
                  suspended: liveGhat.bookingsSuspended,
                };
            sawSlotAdvanceUsed = slotData.advanceUsed;

            if (slotData.suspended) return { status: 'retry_next' as const };

            const totalUsed = slotData.advanceUsed + slotData.walkInUsed;
            const quotaOk =
              slotData.advanceUsed + capacityUnits <= slotData.advanceQuota;
            const capOk =
              totalUsed + capacityUnits <= slotData.approvedMaxCapacity;
            const wcOk =
              !wheelchairRequired ||
              slotData.wheelchairReserved + 1 <= slotData.wheelchairPool;
            const volOk =
              companionPreference !== 'sahaya_volunteer' ||
              slotData.volunteerReserved + 1 <= slotData.volunteerPool;

            if (!quotaOk || !capOk || !wcOk || !volOk) {
              return { status: 'retry_next' as const };
            }

            const newAdvanceUsed = slotData.advanceUsed + capacityUnits;
            const newWcReserved = wheelchairRequired
              ? slotData.wheelchairReserved + 1
              : slotData.wheelchairReserved;
            const newVolReserved =
              companionPreference === 'sahaya_volunteer'
                ? slotData.volunteerReserved + 1
                : slotData.volunteerReserved;

            if (!slotSnap.exists()) {
              tx.set(slotRef, {
                ...slotData,
                advanceUsed: newAdvanceUsed,
                walkInUsed: 0,
                wheelchairReserved: newWcReserved,
                volunteerReserved: newVolReserved,
                lastBookingId: bookingId,
                updatedAt: serverTimestamp(),
              });
            } else {
              const updateFields: Record<string, unknown> = {
                advanceUsed: increment(capacityUnits),
                lastBookingId: bookingId,
                updatedAt: serverTimestamp(),
              };
              if (wheelchairRequired) {
                updateFields.wheelchairReserved = increment(1);
              }
              if (companionPreference === 'sahaya_volunteer') {
                updateFields.volunteerReserved = increment(1);
              }
              tx.update(slotRef, updateFields);
            }

            const { bookingPayload, trackerPayload } = buildAllocatedPayloads(
              liveGhat,
              cand,
              slotData,
              newWcReserved,
              newVolReserved,
              serverTimestamp()
            );

            tx.set(dedupeRef, {
              dedupeKey,
              bookingId,
              visitDate,
              session,
              createdAt: serverTimestamp(),
            });
            tx.set(bookingRef, bookingPayload);
            tx.set(trackerRef, trackerPayload);
            const pubEvt = createBookingEventSpec({
              bookingId,
              actionType:
                channel === 'ivr' ? 'IVR_BOOKING_CREATED' : 'PUBLIC_BOOKING_CREATED',
              previousState: 'none',
              newState: bookingPayload.status,
              actorUid: 'public_pilgrim',
              actorName: channel === 'ivr' ? 'Voice IVR Caller' : 'Public Pilgrim Portal',
              actorRole: 'public',
              ghatId: liveGhat.ghatId,
              zoneId: liveGhat.zoneId,
              reason: `${channel.toUpperCase()} booking reserved ${capacityUnits} unit(s) at ${liveGhat.name} (${cand.arrivalWindow})${bookingPayload.confirmationState === 'pending_3day_confirmation' ? ' — held under 3-day advance policy' : ' — confirmed with signed QR'}`,
              sourceChannel: channel,
              resourceRefs: `slot:${cand.slotKey}`,
            });
            tx.set(doc(serverDb, 'bookingEvents', pubEvt.eventId), {
              ...pubEvt.record,
              createdAt: serverTimestamp(),
            });

            return {
              status: 'allocated' as const,
              booking: bookingPayload,
              tracker: trackerPayload,
            };
          });

          if (attempt.status === 'duplicate') {
            return {
              ok: false,
              httpStatus: 409,
              duplicateFound: true,
              reason:
                'A booking already exists for this mobile number on the selected date and session. Use Track My Booking with your Booking ID and PIN, or contact Help Desk.',
            };
          }

          if (attempt.status === 'retry_next') {
            break; // Move on to next candidate window
          }

          if (attempt.status === 'allocated') {
            const okRes: ServerBookingResult = {
              ok: true,
              httpStatus: 200,
              booking: {
                ...attempt.booking,
                createdAt: submittedIso,
                updatedAt: new Date().toISOString(),
              },
              tracker: {
                ...attempt.tracker,
                updatedAt: new Date().toISOString(),
              },
            };
            if (cacheScopeKey) {
              idempotencyCache.set(cacheScopeKey, {
                expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
                result: okRes,
              });
            }
            return okRes;
          }
        } catch (err) {
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: unknown }).code)
              : '';
          const msg = err instanceof Error ? err.message : String(err);
          const isContentionCode =
            code === 'aborted' ||
            code === 'failed-precondition' ||
            msg.includes('ABORTED') ||
            msg.includes('FAILED_PRECONDITION');

          // During concurrent bursts on a newly created or filling slot, Firestore evaluates
          // security rules against the newly committed state before returning ABORTED.
          // Verify whether the slot actually mutated concurrently; if so, retry cleanly.
          let slotMutatedConcurrently = false;
          if (!isContentionCode && (code === 'permission-denied' || msg.includes('PERMISSION_DENIED'))) {
            try {
              const latestSlot = await getDoc(slotRef);
              if (sawMissingSlot && latestSlot.exists()) {
                slotMutatedConcurrently = true;
              } else if (
                latestSlot.exists() &&
                Number((latestSlot.data() as SlotCapacity).advanceUsed ?? -1) !==
                  sawSlotAdvanceUsed
              ) {
                slotMutatedConcurrently = true;
              }
            } catch {
              slotMutatedConcurrently = false;
            }
          }

          if ((isContentionCode || slotMutatedConcurrently) && retry < 3) {
            const jitterMs = 45 + Math.floor(Math.random() * 90) * (retry + 1);
            await new Promise((r) => setTimeout(r, jitterMs));
            continue;
          }

          return {
            ok: false,
            httpStatus: 500,
            reason: `Central allocation transaction rejected: ${msg}`,
          };
        }
      }
    }
  }

  // 5. No eligible Ghat/window had verifiable capacity & resources
  const allSuspended = eligibleGhats.length === 0;
  const fallbackGhat =
    scopedGhats.find((g) => g.ghatId === preferredGhatId) ||
    scopedGhats[0] ||
    liveGhats[0];
  const alternateSession: SessionType =
    session === 'morning' ? 'afternoon' : 'morning';

  if (!allowWaitlist) {
    return {
      ok: false,
      httpStatus: 200,
      capacityUnavailable: true,
      ghatSuspended: allSuspended,
      alternateSession,
      reason: allSuspended
        ? 'All accessible Ghats in scope currently have allocations suspended for safety. Your request cannot be confirmed right now.'
        : `All eligible ${session} reporting windows on ${visitDate} lack ${capacityUnits} available capacity unit(s) or mandatory wheelchair/volunteer pools. You may try the ${alternateSession} session or join the waitlist.`,
    };
  }

  // Waitlist or Staff Review Required record (NEVER falsely confirmed; 0 capacity reserved)
  const fallbackStatus: BookingStatus = allSuspended
    ? 'Allocation Failed / Staff Review Required'
    : 'Waitlisted';
  const fallbackReason = (
    allSuspended
      ? 'Allocation halted because all eligible accessible Ghats are closed, restricted, or under safety suspension.'
      : `All eligible ${session} windows on ${visitDate} were full for ${capacityUnits} pilgrim unit(s) or mandatory resources. Waitlisted without reserving capacity.`
  ).slice(0, 480);

  const fallbackHistory: StatusHistoryEntry[] = [
    {
      status: 'Request Submitted',
      timestampIso: submittedIso,
      note: `Received via ${channel}.`,
    },
    {
      status: 'Pending Allocation',
      timestampIso: submittedIso,
      note: 'Server checked all eligible accessible Ghats and 30-minute reporting windows.',
    },
    {
      status: fallbackStatus,
      timestampIso: new Date().toISOString(),
      note: fallbackReason,
    },
  ];

  const fallbackNextSteps = buildNextStepsMessage(
    fallbackStatus,
    fallbackGhat.name,
    fallbackGhat.reportingLocation,
    'Pending Assignment',
    wheelchairRequired
  );

  const buildWaitlistPayloads = (tsValue: unknown) => {
    const bookingPayload: BookingRecord = {
      bookingId,
      bookingPin,
      dedupeKey,
      idempotencyKey: (idempotencyKey || bookingId).slice(0, 128),
      bookingType,
      channel,
      offlineRequestId,
      offlineStationId,
      pilgrimName,
      mobile: cleanMobile,
      age,
      preferredLanguage,
      visitDate,
      session,
      windowIndex: 0,
      arrivalWindow: 'Pending Assignment',
      slotKey: buildSlotKey(fallbackGhat.ghatId, visitDate, session, 0),
      preferredGhatId,
      ghatId: fallbackGhat.ghatId,
      ghatName: fallbackGhat.name,
      zoneId: fallbackGhat.zoneId,
      reportingLocation: fallbackGhat.reportingLocation,
      pilgrimsCount,
      capacityUnitsReserved: 0,
      capacityReleased: true,
      mobilityRequirements,
      wheelchairRequired,
      companionPreference,
      companionName,
      emergencyContactName,
      emergencyContactPhone: cleanEmergPhone,
      emergencyContactConsent: true,
      status: fallbackStatus,
      statusHistory: fallbackHistory,
      allocationReason: fallbackReason,
      checkinStatus: 'Not Checked In',
      wheelchairStatus: wheelchairRequired ? 'Pending' : 'Not Required',
      wheelchairAssetId: '',
      assignedVolunteerUid: '',
      assignedVolunteerName: '',
      volunteerTaskStatus: 'Unassigned',
      priority: complexityScore >= 2 ? 'High' : 'Standard',
      notes: '',
      createdAt: tsValue,
      updatedAt: tsValue,
    };

    const trackerPayload: BookingTrackerRecord = {
      trackerKey,
      bookingId,
      bookingType,
      status: fallbackStatus,
      statusHistory: fallbackHistory,
      nextSteps: fallbackNextSteps,
      visitDate,
      ghatId: fallbackGhat.ghatId,
      ghatName: fallbackGhat.name,
      preferredGhatMatched: false,
      session,
      arrivalWindow: 'Pending Assignment',
      reportingLocation: fallbackGhat.reportingLocation,
      companionPreference,
      wheelchairRequired,
      wheelchairStatus: wheelchairRequired ? 'Pending' : 'Not Required',
      wheelchairAssetId: '',
      checkinStatus: 'Not Checked In',
      updatedAt: tsValue,
    };
    return { bookingPayload, trackerPayload };
  };

  if (verifiedStaff) {
    const txStart = await firestoreRestBeginTransaction(verifiedStaff.idToken);
    if (!txStart.ok) {
      return {
        ok: false,
        httpStatus: 500,
        reason: `Waitlist transaction error: ${txStart.error}`,
      };
    }
    const dedupePath = `bookingDedupe/${dedupeKey}`;
    const batch = await firestoreRestBatchGet(
      [dedupePath],
      txStart.transaction,
      verifiedStaff.idToken
    );
    if (!batch.ok || batch.docs.get(dedupePath)) {
      await firestoreRestRollback(txStart.transaction, verifiedStaff.idToken);
      return {
        ok: false,
        httpStatus: 409,
        duplicateFound: true,
        reason:
          'A booking already exists for this mobile number on the selected date and session.',
      };
    }
    const { bookingPayload, trackerPayload } = buildWaitlistPayloads(
      SERVER_TIMESTAMP_SENTINEL
    );
    const commitRes = await firestoreRestCommit(
      [
        {
          path: dedupePath,
          mode: 'create',
          data: {
            dedupeKey,
            bookingId,
            visitDate,
            session,
            createdAt: SERVER_TIMESTAMP_SENTINEL,
          },
        },
        {
          path: `bookings/${bookingId}`,
          mode: 'create',
          data: bookingPayload as unknown as Record<string, unknown>,
        },
        {
          path: `bookingTrackers/${trackerKey}`,
          mode: 'create',
          data: trackerPayload as unknown as Record<string, unknown>,
        },
        createBookingEventSpec({
          bookingId,
          actionType: 'WAITLISTED',
          previousState: 'Request Submitted',
          newState: fallbackStatus,
          actorUid: verifiedStaff.uid,
          actorName: verifiedStaff.displayName,
          actorRole: verifiedStaff.role,
          ghatId: fallbackGhat.ghatId,
          zoneId: fallbackGhat.zoneId,
          reason: fallbackReason,
          sourceChannel: channel,
          resourceRefs: `ghat:${fallbackGhat.ghatId}`,
        }).spec,
      ],
      verifiedStaff.idToken,
      txStart.transaction
    );
    if (!commitRes.ok) {
      await firestoreRestRollback(txStart.transaction, verifiedStaff.idToken);
      return {
        ok: false,
        httpStatus: commitRes.status === 403 ? 403 : 500,
        reason: `Staff waitlist commit failed: ${commitRes.error}`,
      };
    }
    const okWait: ServerBookingResult = {
      ok: true,
      httpStatus: 200,
      booking: {
        ...bookingPayload,
        createdAt: submittedIso,
        updatedAt: new Date().toISOString(),
      },
      tracker: {
        ...trackerPayload,
        updatedAt: new Date().toISOString(),
      },
    };
    if (cacheScopeKey) {
      idempotencyCache.set(cacheScopeKey, {
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
        result: okWait,
      });
    }
    return okWait;
  }

  try {
    const dedupeRef = doc(serverDb, 'bookingDedupe', dedupeKey);
    const bookingRef = doc(serverDb, 'bookings', bookingId);
    const trackerRef = doc(serverDb, 'bookingTrackers', trackerKey);

    const waitResult = await runTransaction(serverDb, async (tx) => {
      const dedupeSnap = await tx.get(dedupeRef);
      if (dedupeSnap.exists()) {
        return { ok: false as const, duplicateFound: true };
      }
      const { bookingPayload, trackerPayload } = buildWaitlistPayloads(
        serverTimestamp()
      );
      tx.set(dedupeRef, {
        dedupeKey,
        bookingId,
        visitDate,
        session,
        createdAt: serverTimestamp(),
      });
      tx.set(bookingRef, bookingPayload);
      tx.set(trackerRef, trackerPayload);
      const waitEvt = createBookingEventSpec({
        bookingId,
        actionType: 'WAITLISTED',
        previousState: 'Request Submitted',
        newState: fallbackStatus,
        actorUid: 'public_pilgrim',
        actorName: channel === 'ivr' ? 'Voice IVR Caller' : 'Public Pilgrim Portal',
        actorRole: 'public',
        ghatId: fallbackGhat.ghatId,
        zoneId: fallbackGhat.zoneId,
        reason: fallbackReason,
        sourceChannel: channel,
        resourceRefs: `ghat:${fallbackGhat.ghatId}`,
      });
      tx.set(doc(serverDb, 'bookingEvents', waitEvt.eventId), {
        ...waitEvt.record,
        createdAt: serverTimestamp(),
      });
      return { ok: true as const, booking: bookingPayload, tracker: trackerPayload };
    });

    if (!waitResult.ok) {
      return {
        ok: false,
        httpStatus: 409,
        duplicateFound: true,
        reason:
          'A booking already exists for this mobile number on the selected date and session.',
      };
    }

    const okWait: ServerBookingResult = {
      ok: true,
      httpStatus: 200,
      booking: {
        ...waitResult.booking,
        createdAt: submittedIso,
        updatedAt: new Date().toISOString(),
      },
      tracker: {
        ...waitResult.tracker,
        updatedAt: new Date().toISOString(),
      },
    };
    if (cacheScopeKey) {
      idempotencyCache.set(cacheScopeKey, {
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
        result: okWait,
      });
    }
    return okWait;
  } catch (err) {
    return {
      ok: false,
      httpStatus: 500,
      reason: `Waitlist allocation failed: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}
