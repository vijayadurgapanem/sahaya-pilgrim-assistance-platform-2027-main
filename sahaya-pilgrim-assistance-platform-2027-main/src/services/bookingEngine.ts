import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_EVENT_SETTINGS,
  DEFAULT_GHATS,
  DEFAULT_SAFETY_ADVISORIES,
  INITIAL_WHEELCHAIR_FLEET,
} from '../data/defaultData';
import type {
  BookingEventActionType,
  BookingEventRecord,
  BookingRecord,
  BookingStatus,
  BookingSubmissionInput,
  BookingTrackerRecord,
  EventSettings,
  Ghat,
  GhatStatus,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  SafetyAdvisory,
  SessionType,
  SlotCapacity,
  StaffAvailability,
  StaffDirectoryInvite,
  StaffRole,
  StaffUserProfile,
  StatusHistoryEntry,
  VerificationMethod,
  VerificationStatus,
  VolunteerTaskStatus,
  WheelchairAsset,
  WheelchairAssetStatus,
} from '../types/sahaya';

export function buildSlotKey(
  ghatId: string,
  visitDate: string,
  session: SessionType,
  windowIndex: number
): string {
  const cleanDate = visitDate.replace(/[^0-9]/g, '');
  return `${ghatId}_${cleanDate}_${session}_${windowIndex}`;
}

export function buildDedupeKey(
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

export function emailToDirectoryKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .slice(0, 128);
}

export function generateBookingId(idempotencySeed?: string): string {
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

export function generateBookingPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function getWindowList(
  settings: EventSettings,
  session: SessionType
): string[] {
  return session === 'morning'
    ? settings.morningWindows
    : settings.afternoonWindows;
}

export function buildNextStepsMessage(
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
    case 'Checked In':
      return 'You are checked in at the Help Desk. Please wait in the shaded accessible seating bay for your assigned escort or ramp entry.';
    case 'Assistance In Progress':
    case 'In Service':
      return 'Your SAHAYA assistance service is currently in progress. Stay with your companion or assigned volunteer at all times.';
    case 'Completed':
      return 'Your pilgrimage assistance is complete. Please ensure any borrowed wheelchair has been returned to the station. Safe journey home.';
    case 'Waitlisted':
      return 'Your request is currently on the waitlist because requested session capacity or mandatory resources are full. Check back here or contact the Help Desk if a slot opens.';
    case 'Pending Allocation':
    case 'Request Submitted':
      return 'Your request has been received and is awaiting resource and capacity verification before confirmation.';
    case 'Pending Sync':
      return 'This registration was captured at an offline desk and will be validated automatically when connectivity resumes.';
    case 'Rescheduling Required':
      return 'Your previous arrival window could not be retained due to safety or operational changes. Please contact the Help Desk for re-allocation.';
    case 'Allocation Failed / Staff Review Required':
      return 'Automatic allocation could not verify safe Ghat capacity or mandatory resources. Staff review is required—please visit the Help Desk or call the official helpline.';
    case 'Cancelled':
    case 'No-Show':
      return 'This booking is closed and its reserved capacity has been released. Submit a new request if you wish to visit on another session.';
    default:
      return 'Check this page with your Booking ID and PIN for live updates.';
  }
}

export interface CentralBookingResult {
  ok: boolean;
  booking?: BookingRecord;
  tracker?: BookingTrackerRecord;
  capacityUnavailable?: boolean;
  duplicateFound?: boolean;
  ghatSuspended?: boolean;
  alternateSession?: SessionType;
  reason?: string;
}

export async function writeAuditLog(params: {
  action: string;
  entityType: string;
  entityId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  details: string;
}): Promise<void> {
  const logId = `LOG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
  const ref = doc(db, 'auditLogs', logId);
  try {
    await setDoc(ref, {
      logId,
      action: params.action.slice(0, 100),
      entityType: params.entityType.slice(0, 60),
      entityId: params.entityId.slice(0, 80),
      actorUid: params.actorUid.slice(0, 128),
      actorName: params.actorName.slice(0, 120),
      actorRole: params.actorRole.slice(0, 40),
      details: params.details.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Public unauthenticated booking calls do not write staff audit logs directly
  }
}

export function buildBookingEventData(params: {
  bookingId: string;
  actionType: BookingEventActionType;
  previousState: string;
  newState: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  ghatId: string;
  zoneId: string;
  reason: string;
  sourceChannel: string;
  resourceRefs?: string;
}) {
  const eventId = `EVT-${Date.now()}-${Math.floor(100000 + Math.random() * 900000)}`;
  const sanitizeId = (s: string, max: number) =>
    s.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, max);
  return {
    eventId,
    data: {
      eventId,
      bookingId: sanitizeId(params.bookingId || 'SYSTEM', 64) || 'SYSTEM',
      actionType: params.actionType,
      previousState: (params.previousState || 'none').slice(0, 120),
      newState: (params.newState || 'none').slice(0, 120),
      actorUid: (params.actorUid || 'system').slice(0, 128),
      actorName: (params.actorName || 'System').slice(0, 120),
      actorRole: (params.actorRole || 'system').slice(0, 40),
      ghatId: sanitizeId(params.ghatId || 'global', 64) || 'global',
      zoneId: sanitizeId(params.zoneId || 'global', 64) || 'global',
      reason: (params.reason || params.actionType).slice(0, 400),
      sourceChannel: (params.sourceChannel || 'system').slice(0, 40),
      resourceRefs: (params.resourceRefs || '').slice(0, 240),
      createdAt: serverTimestamp(),
    },
  };
}

export async function appendBookingEventClient(params: {
  bookingId: string;
  actionType: BookingEventActionType;
  previousState: string;
  newState: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  ghatId: string;
  zoneId: string;
  reason: string;
  sourceChannel: string;
  resourceRefs?: string;
}): Promise<void> {
  const { eventId, data } = buildBookingEventData(params);
  await setDoc(doc(db, 'bookingEvents', eventId), data);
}

/**
 * Central Automatic Arrival-Window Allocation Client Bridge
 * Routes Pilgrim Portal, Voice IVR, Help Desk walk-ins, and Offline Sync
 * through the single trusted server endpoint POST /api/bookings/allocate.
 * Pilgrims NEVER need a staff login and NEVER select their own 30-minute window.
 */
export async function createCentralBooking(
  input: BookingSubmissionInput,
  _availableGhats: Ghat[],
  _settings: EventSettings,
  actor?: { uid: string; name: string; role: string }
): Promise<CentralBookingResult> {
  const cleanMobile = input.mobile.replace(/\D/g, '').slice(0, 15);
  if (cleanMobile.length < 10) {
    return { ok: false, reason: 'Please enter a valid 10-digit mobile number.' };
  }
  const isIvr = input.channel === 'ivr' || input.bookingType === 'ivr';
  if (!isIvr && !input.emergencyContactConsent) {
    return {
      ok: false,
      reason: 'Emergency contact consent is required before submitting.',
    };
  }

  // Strip any client-only fields and send strictly validated request parameters to server
  const requestPayload: BookingSubmissionInput = {
    bookingType: input.bookingType,
    channel: input.channel,
    idempotencyKey: input.offlineRequestId || input.idempotencyKey,
    offlineRequestId: input.offlineRequestId,
    offlineStationId: input.offlineStationId,
    pilgrimName: input.pilgrimName || '',
    mobile: cleanMobile,
    age: Number(input.age) || 65,
    preferredLanguage: input.preferredLanguage,
    visitDate: input.visitDate,
    session: input.session,
    preferredGhatId: input.preferredGhatId || input.ghatId || undefined,
    pilgrimsCount: Number(input.pilgrimsCount) || 1,
    mobilityRequirements: input.mobilityRequirements,
    wheelchairRequired: Boolean(input.wheelchairRequired),
    companionPreference: input.companionPreference,
    companionName: input.companionName,
    emergencyContactName: input.emergencyContactName || '',
    emergencyContactPhone: input.emergencyContactPhone || '',
    emergencyContactConsent: Boolean(input.emergencyContactConsent),
    allowWaitlist: Boolean(input.allowWaitlist),
    demoMode: Boolean(input.demoMode),
  };

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const requiresStaffAuth =
      requestPayload.bookingType === 'walk_in' ||
      requestPayload.bookingType === 'offline_sync' ||
      requestPayload.channel === 'helpdesk' ||
      requestPayload.channel === 'offline_station';
    if (requiresStaffAuth && auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    }

    const response = await fetch('/api/bookings/allocate', {
      method: 'POST',
      headers,
      body: JSON.stringify(requestPayload),
    });

    const data = (await response.json()) as CentralBookingResult;

    // Staff walk-in/offline allocations already log audit entries atomically on the server;
    // log only if a signed-in staff user submits an advance booking directly.
    if (data.ok && data.booking && actor && !requiresStaffAuth) {
      await writeAuditLog({
        action: 'AUTO_ALLOCATION_CONFIRMED',
        entityType: 'booking',
        entityId: data.booking.bookingId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        details: data.booking.allocationReason || 'Allocated via central server engine.',
      });
    }

    return data;
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error
          ? `Unable to reach SAHAYA central booking server: ${err.message}`
          : 'Unable to reach SAHAYA central booking server.',
    };
  }
}

export async function trackBookingByIdAndPin(
  bookingId: string,
  pin: string
): Promise<BookingTrackerRecord | null> {
  const cleanId = bookingId.trim().toUpperCase();
  const cleanPin = pin.trim();
  if (!/^[A-Z0-9_-]{4,64}$/.test(cleanId) || !/^[0-9]{4,6}$/.test(cleanPin)) {
    return null;
  }
  const trackerKey = `${cleanId}_${cleanPin}`;
  const path = `bookingTrackers/${trackerKey}`;
  try {
    const snap = await getDoc(doc(db, 'bookingTrackers', trackerKey));
    if (!snap.exists()) return null;
    const data = snap.data() as BookingTrackerRecord;
    // Normalize legacy records created before statusHistory existed
    if (!Array.isArray(data.statusHistory)) {
      data.statusHistory = [
        {
          status: data.status,
          timestampIso: new Date().toISOString(),
          note: 'Status loaded from central record.',
        },
      ];
    }
    if (!data.nextSteps) {
      data.nextSteps = buildNextStepsMessage(
        data.status,
        data.ghatName,
        data.reportingLocation,
        data.arrivalWindow,
        data.wheelchairRequired
      );
    }
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function appendHistory(
  existing: StatusHistoryEntry[] | undefined,
  entry: StatusHistoryEntry
): StatusHistoryEntry[] {
  const list = Array.isArray(existing) ? [...existing] : [];
  return [...list.slice(-19), entry];
}

export async function checkInBooking(
  booking: BookingRecord,
  options: { isLateArrival?: boolean; wheelchairAssetId?: string },
  actor: { uid: string; name: string; role: string }
): Promise<void> {
  const bookingRef = doc(db, 'bookings', booking.bookingId);
  const trackerRef = doc(
    db,
    'bookingTrackers',
    `${booking.bookingId}_${booking.bookingPin}`
  );
  const taskRef = doc(db, 'volunteerTasks', `TASK-${booking.bookingId}`);
  const checkinStatus = options.isLateArrival ? 'Late Arrival' : 'Checked In';

  try {
    await runTransaction(db, async (tx) => {
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists()) {
        throw new Error(`Booking ${booking.bookingId} not found.`);
      }
      const liveBooking = bookingSnap.data() as BookingRecord;
      if (
        liveBooking.status === 'Checked In' ||
        liveBooking.status === 'Assistance In Progress' ||
        liveBooking.status === 'In Service' ||
        liveBooking.status === 'Completed' ||
        liveBooking.status === 'Cancelled' ||
        liveBooking.status === 'No-Show' ||
        liveBooking.status === 'Waitlisted'
      ) {
        throw new Error(
          `Booking ${booking.bookingId} cannot be checked in from status "${liveBooking.status}".`
        );
      }

      const nextWheelchairStatus = options.wheelchairAssetId
        ? 'Issued'
        : liveBooking.wheelchairStatus;

      const updatedHistory = appendHistory(liveBooking.statusHistory, {
        status: 'Checked In',
        timestampIso: new Date().toISOString(),
        note: `${checkinStatus} by ${actor.name}${
          options.wheelchairAssetId
            ? ` · Wheelchair ${options.wheelchairAssetId} issued`
            : ''
        }`,
        actorRole: actor.role,
      });

      const nextSteps = buildNextStepsMessage(
        'Checked In',
        liveBooking.ghatName,
        liveBooking.reportingLocation,
        liveBooking.arrivalWindow,
        liveBooking.wheelchairRequired
      );

      let assetRef = null;
      if (options.wheelchairAssetId) {
        assetRef = doc(db, 'wheelchairs', options.wheelchairAssetId);
        const assetSnap = await tx.get(assetRef);
        if (!assetSnap.exists()) {
          throw new Error(`Wheelchair asset ${options.wheelchairAssetId} not found.`);
        }
        const assetData = assetSnap.data() as WheelchairAsset;
        if (assetData.status !== 'Available' && assetData.status !== 'Reserved') {
          throw new Error(
            `Wheelchair ${options.wheelchairAssetId} is currently ${assetData.status} and cannot be issued.`
          );
        }
      }

      const taskSnap = liveBooking.assignedVolunteerUid
        ? await tx.get(taskRef)
        : null;

      tx.update(bookingRef, {
        status: 'Checked In',
        statusHistory: updatedHistory,
        checkinStatus,
        wheelchairStatus: nextWheelchairStatus,
        wheelchairAssetId:
          options.wheelchairAssetId || liveBooking.wheelchairAssetId || '',
        updatedAt: serverTimestamp(),
      });
      tx.update(trackerRef, {
        status: 'Checked In',
        statusHistory: updatedHistory,
        nextSteps,
        checkinStatus,
        wheelchairStatus: nextWheelchairStatus,
        wheelchairAssetId:
          options.wheelchairAssetId || liveBooking.wheelchairAssetId || '',
        updatedAt: serverTimestamp(),
      });

      if (assetRef) {
        tx.update(assetRef, {
          status: 'Issued',
          currentBookingId: liveBooking.bookingId,
          lastIssuedAt: new Date().toISOString(),
          responsibleStaffUid: actor.uid,
          responsibleStaffName: actor.name,
          updatedAt: serverTimestamp(),
        });
      }

      if (taskSnap && taskSnap.exists() && options.wheelchairAssetId) {
        tx.update(taskRef, {
          wheelchairStatus: 'Issued',
          wheelchairAssetId: options.wheelchairAssetId,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await writeAuditLog({
      action: options.isLateArrival ? 'BOOKING_LATE_CHECKIN' : 'BOOKING_CHECKIN',
      entityType: 'booking',
      entityId: booking.bookingId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Checked in (${checkinStatus})${options.wheelchairAssetId ? ` with wheelchair ${options.wheelchairAssetId}` : ''}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.bookingId}`);
  }
}

function isCapacityHoldingStatus(status: BookingStatus): boolean {
  return (
    status === 'Pending Allocation' ||
    status === 'Confirmed' ||
    status === 'Booking Confirmed' ||
    status === 'Ready for Arrival' ||
    status === 'Checked In' ||
    status === 'Rescheduled' ||
    status === 'Assistance In Progress' ||
    status === 'In Service'
  );
}

export async function cancelOrNoShowBooking(
  booking: BookingRecord,
  outcome: 'Cancelled' | 'No-Show' | 'Rescheduling Required',
  actor: { uid: string; name: string; role: string }
): Promise<void> {
  const bookingRef = doc(db, 'bookings', booking.bookingId);
  const trackerRef = doc(
    db,
    'bookingTrackers',
    `${booking.bookingId}_${booking.bookingPin}`
  );
  const dedupeRef = doc(db, 'bookingDedupe', booking.dedupeKey);

  try {
    await runTransaction(db, async (tx) => {
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists()) {
        throw new Error(`Booking ${booking.bookingId} not found.`);
      }
      const liveBooking = bookingSnap.data() as BookingRecord;
      if (
        liveBooking.status === 'Cancelled' ||
        liveBooking.status === 'No-Show' ||
        liveBooking.status === 'Completed'
      ) {
        throw new Error(
          `Booking ${booking.bookingId} is already in terminal status "${liveBooking.status}".`
        );
      }

      const slotRef = doc(db, 'slotCapacities', liveBooking.slotKey);
      const slotSnap = await tx.get(slotRef);

      const shouldReleaseCapacity =
        liveBooking.capacityReleased !== true &&
        isCapacityHoldingStatus(liveBooking.status);

      // Backward compatibility: pre-Stage-1 bookings without capacityUnitsReserved incremented slots by 1
      const unitsToRelease =
        typeof liveBooking.capacityUnitsReserved === 'number'
          ? Math.max(0, liveBooking.capacityUnitsReserved)
          : 1;

      if (slotSnap.exists() && shouldReleaseCapacity && unitsToRelease > 0) {
        const s = slotSnap.data() as SlotCapacity;
        const isWalkIn =
          liveBooking.bookingType === 'walk_in' ||
          liveBooking.bookingType === 'offline_sync';
        tx.update(slotRef, {
          advanceUsed: !isWalkIn
            ? Math.max(0, s.advanceUsed - unitsToRelease)
            : s.advanceUsed,
          walkInUsed: isWalkIn
            ? Math.max(0, s.walkInUsed - unitsToRelease)
            : s.walkInUsed,
          wheelchairReserved: liveBooking.wheelchairRequired
            ? Math.max(0, s.wheelchairReserved - 1)
            : s.wheelchairReserved,
          volunteerReserved:
            liveBooking.companionPreference === 'sahaya_volunteer'
              ? Math.max(0, s.volunteerReserved - 1)
              : s.volunteerReserved,
          updatedAt: serverTimestamp(),
        });
      }

      if (liveBooking.wheelchairAssetId) {
        const wcRef = doc(db, 'wheelchairs', liveBooking.wheelchairAssetId);
        const wcSnap = await tx.get(wcRef);
        if (wcSnap.exists()) {
          tx.update(wcRef, {
            status: 'Returned',
            currentBookingId: '',
            lastReturnedAt: new Date().toISOString(),
            responsibleStaffUid: actor.uid,
            responsibleStaffName: actor.name,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const updatedHistory = appendHistory(liveBooking.statusHistory, {
        status: outcome,
        timestampIso: new Date().toISOString(),
        note: `Marked ${outcome} by ${actor.name}; ${
          shouldReleaseCapacity
            ? `released ${unitsToRelease} reserved pilgrim capacity unit(s).`
            : 'no active capacity reservation to release.'
        }`,
        actorRole: actor.role,
      });
      const nextSteps = buildNextStepsMessage(
        outcome,
        liveBooking.ghatName,
        liveBooking.reportingLocation,
        liveBooking.arrivalWindow,
        liveBooking.wheelchairRequired
      );

      tx.update(bookingRef, {
        status: outcome,
        statusHistory: updatedHistory,
        capacityReleased: true,
        checkinStatus:
          outcome === 'No-Show' ? 'No-Show' : liveBooking.checkinStatus,
        wheelchairStatus: liveBooking.wheelchairRequired
          ? 'Returned'
          : 'Not Required',
        updatedAt: serverTimestamp(),
      });
      tx.update(trackerRef, {
        status: outcome,
        statusHistory: updatedHistory,
        nextSteps,
        checkinStatus:
          outcome === 'No-Show' ? 'No-Show' : liveBooking.checkinStatus,
        wheelchairStatus: liveBooking.wheelchairRequired
          ? 'Returned'
          : 'Not Required',
        updatedAt: serverTimestamp(),
      });
      if (outcome !== 'Rescheduling Required') {
        tx.delete(dedupeRef);
      }

      const evt = buildBookingEventData({
        bookingId: liveBooking.bookingId,
        actionType:
          outcome === 'Cancelled'
            ? 'BOOKING_CANCELLED'
            : outcome === 'No-Show'
              ? 'BOOKING_NO_SHOW'
              : 'BOOKING_RESCHEDULED',
        previousState: liveBooking.status,
        newState: outcome,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        ghatId: liveBooking.ghatId,
        zoneId: liveBooking.zoneId,
        reason: `Marked ${outcome}; ${shouldReleaseCapacity ? `released ${unitsToRelease} capacity unit(s)` : 'no active slot held'}.`,
        sourceChannel: actor.role,
        resourceRefs: `slot:${liveBooking.slotKey}`,
      });
      tx.set(doc(db, 'bookingEvents', evt.eventId), evt.data);
    });

    await writeAuditLog({
      action: `BOOKING_${outcome.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
      entityType: 'booking',
      entityId: booking.bookingId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Marked ${outcome} and released reserved capacity units & resources safely.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.bookingId}`);
  }
}

export async function rescheduleBooking(
  booking: BookingRecord,
  nextVisitDate: string,
  nextSession: SessionType,
  nextWindowIndex: number,
  nextArrivalWindow: string,
  ghat: Ghat,
  actor: { uid: string; name: string; role: string }
): Promise<{ ok: boolean; error?: string }> {
  const newSlotKey = buildSlotKey(
    ghat.ghatId,
    nextVisitDate,
    nextSession,
    nextWindowIndex
  );
  const newSlotRef = doc(db, 'slotCapacities', newSlotKey);
  const bookingRef = doc(db, 'bookings', booking.bookingId);
  const trackerRef = doc(
    db,
    'bookingTrackers',
    `${booking.bookingId}_${booking.bookingPin}`
  );

  try {
    const res = await runTransaction(db, async (tx) => {
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists()) {
        return { ok: false, error: `Booking ${booking.bookingId} not found.` };
      }
      const liveBooking = bookingSnap.data() as BookingRecord;
      if (
        liveBooking.status === 'Completed' ||
        liveBooking.status === 'Cancelled' ||
        liveBooking.status === 'No-Show'
      ) {
        return {
          ok: false,
          error: `Cannot reschedule booking in terminal status "${liveBooking.status}".`,
        };
      }

      const oldSlotRef = doc(db, 'slotCapacities', liveBooking.slotKey);
      const oldSlotSnap = await tx.get(oldSlotRef);
      const newSlotSnap =
        newSlotKey === liveBooking.slotKey
          ? oldSlotSnap
          : await tx.get(newSlotRef);

      const newDedupeKey = buildDedupeKey(
        liveBooking.mobile,
        nextVisitDate,
        nextSession
      );
      const oldDedupeRef = doc(db, 'bookingDedupe', liveBooking.dedupeKey);
      const newDedupeRef = doc(db, 'bookingDedupe', newDedupeKey);
      const dedupeChanged = newDedupeKey !== liveBooking.dedupeKey;
      if (dedupeChanged) {
        const existingNewDedupe = await tx.get(newDedupeRef);
        if (existingNewDedupe.exists()) {
          return {
            ok: false,
            error:
              'Pilgrim already has another active booking on the target date and session.',
          };
        }
      }

      const targetSlot: SlotCapacity = newSlotSnap.exists()
        ? (newSlotSnap.data() as SlotCapacity)
        : {
            slotKey: newSlotKey,
            ghatId: ghat.ghatId,
            visitDate: nextVisitDate,
            session: nextSession,
            windowIndex: nextWindowIndex,
            arrivalWindow: nextArrivalWindow,
            approvedMaxCapacity: ghat.approvedMaxCapacityPerWindow,
            advanceQuota: ghat.advanceQuotaPerWindow,
            advanceUsed: 0,
            walkInQuota: ghat.walkInQuotaPerWindow,
            walkInUsed: 0,
            wheelchairPool: ghat.wheelchairPoolSize,
            wheelchairReserved: 0,
            volunteerPool: ghat.volunteerPoolSize,
            volunteerReserved: 0,
            suspended: ghat.bookingsSuspended,
          };

      if (targetSlot.suspended || ghat.bookingsSuspended) {
        return { ok: false, error: 'Target arrival window or Ghat is suspended.' };
      }

      const isWalkIn =
        liveBooking.bookingType === 'walk_in' ||
        liveBooking.bookingType === 'offline_sync';
      const unitsNeeded = Math.max(
        1,
        Math.min(4, Math.round(Number(liveBooking.pilgrimsCount) || 1))
      );
      const wasReserved =
        liveBooking.capacityReleased !== true &&
        isCapacityHoldingStatus(liveBooking.status);
      const oldUnits =
        typeof liveBooking.capacityUnitsReserved === 'number'
          ? Math.max(0, liveBooking.capacityUnitsReserved)
          : 1;

      const sameSlot = newSlotKey === liveBooking.slotKey;
      const effectiveAdvUsed =
        sameSlot && wasReserved && !isWalkIn
          ? Math.max(0, targetSlot.advanceUsed - oldUnits)
          : targetSlot.advanceUsed;
      const effectiveWalkUsed =
        sameSlot && wasReserved && isWalkIn
          ? Math.max(0, targetSlot.walkInUsed - oldUnits)
          : targetSlot.walkInUsed;
      const effectiveWcReserved =
        sameSlot && wasReserved && liveBooking.wheelchairRequired
          ? Math.max(0, targetSlot.wheelchairReserved - 1)
          : targetSlot.wheelchairReserved;
      const effectiveVolReserved =
        sameSlot &&
        wasReserved &&
        liveBooking.companionPreference === 'sahaya_volunteer'
          ? Math.max(0, targetSlot.volunteerReserved - 1)
          : targetSlot.volunteerReserved;

      if (
        effectiveAdvUsed + effectiveWalkUsed + unitsNeeded >
        targetSlot.approvedMaxCapacity
      ) {
        return {
          ok: false,
          error: `Target arrival window lacks ${unitsNeeded} approved capacity unit(s).`,
        };
      }
      if (isWalkIn && effectiveWalkUsed + unitsNeeded > targetSlot.walkInQuota) {
        return {
          ok: false,
          error: `Target walk-in quota lacks ${unitsNeeded} unit(s).`,
        };
      }
      if (!isWalkIn && effectiveAdvUsed + unitsNeeded > targetSlot.advanceQuota) {
        return {
          ok: false,
          error: `Target advance quota lacks ${unitsNeeded} unit(s).`,
        };
      }
      if (
        liveBooking.wheelchairRequired &&
        effectiveWcReserved + 1 > targetSlot.wheelchairPool
      ) {
        return { ok: false, error: 'No wheelchair pool capacity in target window.' };
      }
      if (
        liveBooking.companionPreference === 'sahaya_volunteer' &&
        effectiveVolReserved + 1 > targetSlot.volunteerPool
      ) {
        return { ok: false, error: 'No volunteer squad pool capacity in target window.' };
      }

      if (oldSlotSnap.exists() && !sameSlot && wasReserved && oldUnits > 0) {
        const oldData = oldSlotSnap.data() as SlotCapacity;
        tx.update(oldSlotRef, {
          advanceUsed: !isWalkIn
            ? Math.max(0, oldData.advanceUsed - oldUnits)
            : oldData.advanceUsed,
          walkInUsed: isWalkIn
            ? Math.max(0, oldData.walkInUsed - oldUnits)
            : oldData.walkInUsed,
          wheelchairReserved: liveBooking.wheelchairRequired
            ? Math.max(0, oldData.wheelchairReserved - 1)
            : oldData.wheelchairReserved,
          volunteerReserved:
            liveBooking.companionPreference === 'sahaya_volunteer'
              ? Math.max(0, oldData.volunteerReserved - 1)
              : oldData.volunteerReserved,
          updatedAt: serverTimestamp(),
        });
      }

      const nextAdvUsed = !isWalkIn
        ? effectiveAdvUsed + unitsNeeded
        : effectiveAdvUsed;
      const nextWalkUsed = isWalkIn
        ? effectiveWalkUsed + unitsNeeded
        : effectiveWalkUsed;
      const nextWcReserved = liveBooking.wheelchairRequired
        ? effectiveWcReserved + 1
        : effectiveWcReserved;
      const nextVolReserved =
        liveBooking.companionPreference === 'sahaya_volunteer'
          ? effectiveVolReserved + 1
          : effectiveVolReserved;

      if (newSlotSnap.exists()) {
        tx.update(newSlotRef, {
          advanceUsed: nextAdvUsed,
          walkInUsed: nextWalkUsed,
          wheelchairReserved: nextWcReserved,
          volunteerReserved: nextVolReserved,
          lastBookingId: liveBooking.bookingId,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(newSlotRef, {
          ...targetSlot,
          advanceUsed: nextAdvUsed,
          walkInUsed: nextWalkUsed,
          wheelchairReserved: nextWcReserved,
          volunteerReserved: nextVolReserved,
          lastBookingId: liveBooking.bookingId,
          updatedAt: serverTimestamp(),
        });
      }

      if (dedupeChanged) {
        tx.delete(oldDedupeRef);
        tx.set(newDedupeRef, {
          dedupeKey: newDedupeKey,
          bookingId: liveBooking.bookingId,
          visitDate: nextVisitDate,
          session: nextSession,
          createdAt: serverTimestamp(),
        });
      }

      const nowIso = new Date().toISOString();
      const updatedHistory = appendHistory(
        appendHistory(liveBooking.statusHistory, {
          status: 'Arrival Window Assigned',
          timestampIso: nowIso,
          note: `Staff (${actor.name}) allocated ${nextVisitDate} ${nextArrivalWindow} at ${ghat.name} (${unitsNeeded} pilgrim unit${unitsNeeded > 1 ? 's' : ''}).`,
          actorRole: actor.role,
        }),
        {
          status: 'Ready for Arrival',
          timestampIso: nowIso,
          note: `Re-confirmed reporting window ${nextArrivalWindow} at ${ghat.reportingLocation}.`,
          actorRole: actor.role,
        }
      );
      const nextSteps = buildNextStepsMessage(
        'Ready for Arrival',
        ghat.name,
        ghat.reportingLocation,
        nextArrivalWindow,
        liveBooking.wheelchairRequired
      );

      tx.update(bookingRef, {
        dedupeKey: newDedupeKey,
        visitDate: nextVisitDate,
        session: nextSession,
        windowIndex: nextWindowIndex,
        arrivalWindow: nextArrivalWindow,
        slotKey: newSlotKey,
        ghatId: ghat.ghatId,
        ghatName: ghat.name,
        zoneId: ghat.zoneId,
        reportingLocation: ghat.reportingLocation,
        capacityUnitsReserved: unitsNeeded,
        capacityReleased: false,
        status: 'Ready for Arrival',
        statusHistory: updatedHistory,
        allocationReason: `Staff-verified allocation (${unitsNeeded} unit(s)) to ${ghat.name} on ${nextVisitDate} (${nextArrivalWindow}) by ${actor.name}.`,
        wheelchairStatus: liveBooking.wheelchairRequired
          ? 'Reserved'
          : 'Not Required',
        updatedAt: serverTimestamp(),
      });
      tx.update(trackerRef, {
        visitDate: nextVisitDate,
        session: nextSession,
        arrivalWindow: nextArrivalWindow,
        ghatId: ghat.ghatId,
        ghatName: ghat.name,
        reportingLocation: ghat.reportingLocation,
        status: 'Ready for Arrival',
        statusHistory: updatedHistory,
        nextSteps,
        wheelchairStatus: liveBooking.wheelchairRequired
          ? 'Reserved'
          : 'Not Required',
        updatedAt: serverTimestamp(),
      });

      const evt = buildBookingEventData({
        bookingId: liveBooking.bookingId,
        actionType:
          liveBooking.status === 'Waitlisted'
            ? 'WAITLIST_PROMOTED'
            : 'BOOKING_RESCHEDULED',
        previousState: `${liveBooking.status} (${liveBooking.visitDate} ${liveBooking.arrivalWindow})`,
        newState: `Ready for Arrival (${nextVisitDate} ${nextArrivalWindow})`,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        ghatId: ghat.ghatId,
        zoneId: ghat.zoneId,
        reason: `Staff (${actor.name}) allocated ${nextVisitDate} ${nextArrivalWindow} at ${ghat.name}.`,
        sourceChannel: actor.role,
        resourceRefs: `slot:${newSlotKey}`,
      });
      tx.set(doc(db, 'bookingEvents', evt.eventId), evt.data);
      return { ok: true };
    });

    if (res.ok) {
      await writeAuditLog({
        action: 'BOOKING_RESCHEDULED',
        entityType: 'booking',
        entityId: booking.bookingId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        details: `Allocated/rescheduled (${booking.pilgrimsCount} unit(s)) to ${ghat.name} on ${nextVisitDate} (${nextArrivalWindow})`,
      });
    }
    return res;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.bookingId}`);
  }
}

export async function assignVolunteerToBooking(
  booking: BookingRecord,
  volunteer: { uid: string; displayName: string },
  _actor: { uid: string; name: string; role: string }
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Staff authentication required to assign volunteers.');
  }
  const idToken = await auth.currentUser.getIdToken();
  const resp = await fetch('/api/volunteer-tasks/assign', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      bookingId: booking.bookingId,
      volunteerUid: volunteer.uid,
    }),
  });
  const data = (await resp.json()) as { ok: boolean; reason?: string };
  if (!resp.ok || !data.ok) {
    throw new Error(data.reason || 'Volunteer assignment rejected by server.');
  }
}

export const VOLUNTEER_LIFECYCLE: VolunteerTaskStatus[] = [
  'Assigned',
  'Accepted',
  'On the Way',
  'Arrived',
  'In Service',
  'Completed',
];

export async function advanceVolunteerTaskStatus(
  taskId: string,
  nextTaskStatus: VolunteerTaskStatus
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Volunteer authentication required to update task status.');
  }
  const idToken = await auth.currentUser.getIdToken();
  const resp = await fetch(`/api/volunteer-tasks/${encodeURIComponent(taskId)}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ nextStatus: nextTaskStatus }),
  });
  const data = (await resp.json()) as { ok: boolean; reason?: string };
  if (!resp.ok || !data.ok) {
    throw new Error(data.reason || 'Task status update rejected by server.');
  }
}

export async function updateWheelchairAsset(
  asset: WheelchairAsset,
  nextStatus: WheelchairAssetStatus,
  options: { bookingId?: string; notes?: string },
  actor: { uid: string; name: string; role: string }
): Promise<void> {
  const ref = doc(db, 'wheelchairs', asset.assetId);
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = {
    status: nextStatus,
    responsibleStaffUid: actor.uid,
    responsibleStaffName: actor.name,
    notes: (options.notes ?? asset.notes ?? '').slice(0, 300),
    updatedAt: serverTimestamp(),
  };

  if (nextStatus === 'Issued') {
    payload.lastIssuedAt = nowIso;
    payload.currentBookingId = options.bookingId ?? asset.currentBookingId ?? '';
  } else if (nextStatus === 'Returned') {
    payload.lastReturnedAt = nowIso;
    payload.currentBookingId = '';
  } else if (nextStatus === 'Available') {
    payload.currentBookingId = '';
  } else if (nextStatus === 'Reserved' && options.bookingId) {
    payload.currentBookingId = options.bookingId;
  }

  try {
    await updateDoc(ref, payload);
    await writeAuditLog({
      action: 'WHEELCHAIR_STATUS_UPDATED',
      entityType: 'wheelchair',
      entityId: asset.assetId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Wheelchair ${asset.assetId} moved from ${asset.status} to ${nextStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `wheelchairs/${asset.assetId}`);
  }
}

export async function addWheelchairAsset(
  asset: Omit<WheelchairAsset, 'updatedAt'>,
  actor: { uid: string; name: string; role: string }
): Promise<void> {
  const cleanId = asset.assetId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const ref = doc(db, 'wheelchairs', cleanId);
  try {
    await setDoc(ref, {
      ...asset,
      assetId: cleanId,
      currentBookingId: '',
      lastIssuedAt: '',
      lastReturnedAt: '',
      responsibleStaffUid: actor.uid,
      responsibleStaffName: actor.name,
      notes: (asset.notes || '').slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'WHEELCHAIR_ADDED',
      entityType: 'wheelchair',
      entityId: cleanId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Added wheelchair asset ${cleanId} at ${asset.ghatName}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wheelchairs/${cleanId}`);
  }
}

export async function reportIncident(
  params: {
    ghatId: string;
    ghatName: string;
    zoneId: string;
    bookingId?: string;
    category: string;
    severity: IncidentSeverity;
    description: string;
  },
  actor: { uid: string; name: string; role: string }
): Promise<string> {
  const incidentId = `INC-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
  const ref = doc(db, 'incidents', incidentId);
  try {
    await setDoc(ref, {
      incidentId,
      ghatId: params.ghatId,
      ghatName: params.ghatName,
      zoneId: params.zoneId,
      bookingId: (params.bookingId || '').slice(0, 64),
      category: params.category.slice(0, 80),
      severity: params.severity,
      description: params.description.trim().slice(0, 600),
      status: 'Open' as IncidentStatus,
      reportedByUid: actor.uid,
      reportedByName: actor.name,
      reportedByRole: actor.role,
      resolutionNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await appendBookingEventClient({
      bookingId: params.bookingId || incidentId,
      actionType: 'INCIDENT_CREATED',
      previousState: 'none',
      newState: 'Open',
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      ghatId: params.ghatId,
      zoneId: params.zoneId,
      reason: `${params.severity} ${params.category}: ${params.description.trim().slice(0, 260)}`,
      sourceChannel: actor.role,
      resourceRefs: `incident:${incidentId}`,
    });
    await writeAuditLog({
      action: 'INCIDENT_REPORTED',
      entityType: 'incident',
      entityId: incidentId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `${params.severity} incident (${params.category}) at ${params.ghatName}`,
    });
    return incidentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `incidents/${incidentId}`);
  }
}

export async function updateIncidentStatus(
  incident: IncidentRecord,
  status: IncidentStatus,
  resolutionNotes: string,
  actor: { uid: string; name: string; role: string }
): Promise<void> {
  const ref = doc(db, 'incidents', incident.incidentId);
  try {
    await updateDoc(ref, {
      status,
      resolutionNotes: resolutionNotes.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    await appendBookingEventClient({
      bookingId: incident.bookingId || incident.incidentId,
      actionType: status === 'Resolved' ? 'INCIDENT_RESOLVED' : 'INCIDENT_ESCALATED',
      previousState: incident.status,
      newState: status,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      ghatId: incident.ghatId,
      zoneId: incident.zoneId,
      reason: resolutionNotes.trim() || `Incident ${incident.incidentId} updated to ${status}`,
      sourceChannel: actor.role,
      resourceRefs: `incident:${incident.incidentId}`,
    });
    await writeAuditLog({
      action: 'INCIDENT_UPDATED',
      entityType: 'incident',
      entityId: incident.incidentId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Incident ${incident.incidentId} updated to ${status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `incidents/${incident.incidentId}`);
  }
}

export async function updateGhatOperationalState(
  ghat: Ghat,
  updates: {
    status?: GhatStatus;
    bookingsSuspended?: boolean;
    suspensionReason?: string;
    advanceQuotaPerWindow?: number;
    walkInQuotaPerWindow?: number;
    approvedMaxCapacityPerWindow?: number;
    wheelchairPoolSize?: number;
    volunteerPoolSize?: number;
    isSampleData?: boolean;
  },
  actor: { uid: string; name: string; role: string }
): Promise<{ ok: boolean; error?: string }> {
  if (actor.role !== 'mainAdmin' && actor.role !== 'zoneCoordinator') {
    return {
      ok: false,
      error: 'Only Main Admin or the assigned Zone Coordinator can modify Ghat operational status.',
    };
  }

  const ref = doc(db, 'ghats', ghat.ghatId);

  // Zone Coordinator may ONLY update local crowd/safety status and allocation suspension on assigned zone Ghats
  if (actor.role === 'zoneCoordinator') {
    try {
      await updateDoc(ref, {
        status: updates.status ?? ghat.status,
        bookingsSuspended: updates.bookingsSuspended ?? ghat.bookingsSuspended,
        suspensionReason: (
          updates.suspensionReason ??
          ghat.suspensionReason ??
          ''
        ).slice(0, 300),
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
      await writeAuditLog({
        action: 'GHAT_SAFETY_STATUS_UPDATED',
        entityType: 'ghat',
        entityId: ghat.ghatId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        details: `Zone Coordinator updated ${ghat.name}: status=${updates.status ?? ghat.status}, suspended=${updates.bookingsSuspended ?? ghat.bookingsSuspended}`,
      });
      return { ok: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `ghats/${ghat.ghatId}`);
    }
  }

  const approvedMax =
    updates.approvedMaxCapacityPerWindow ?? ghat.approvedMaxCapacityPerWindow;
  const adv = updates.advanceQuotaPerWindow ?? ghat.advanceQuotaPerWindow;
  const walk = updates.walkInQuotaPerWindow ?? ghat.walkInQuotaPerWindow;

  if (adv + walk > approvedMax) {
    return {
      ok: false,
      error: `Advance (${adv}) + Walk-in (${walk}) cannot exceed approved safe capacity (${approvedMax}).`,
    };
  }

  try {
    await updateDoc(ref, {
      ...updates,
      approvedMaxCapacityPerWindow: approvedMax,
      advanceQuotaPerWindow: adv,
      walkInQuotaPerWindow: walk,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await writeAuditLog({
      action: 'GHAT_CONFIG_UPDATED',
      entityType: 'ghat',
      entityId: ghat.ghatId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Updated ${ghat.name}: status=${updates.status ?? ghat.status}, suspended=${updates.bookingsSuspended ?? ghat.bookingsSuspended}, quotas=${adv}/${walk} (max ${approvedMax})`,
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `ghats/${ghat.ghatId}`);
  }
}

export async function publishSafetyAdvisory(
  advisory: SafetyAdvisory,
  actor: { uid: string; name: string; role: string }
): Promise<void> {
  if (actor.role !== 'mainAdmin') {
    throw new Error('Only Main Admin may publish official safety advisories.');
  }
  const ref = doc(db, 'safetyAdvisories', advisory.advisoryId);
  try {
    await setDoc(ref, {
      ...advisory,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await writeAuditLog({
      action: 'SAFETY_ADVISORY_PUBLISHED',
      entityType: 'safetyAdvisory',
      entityId: advisory.advisoryId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Published advisory for ${advisory.ghatName} (status: ${advisory.status}, sample=${advisory.isSampleData})`,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `safetyAdvisories/${advisory.advisoryId}`
    );
  }
}

export async function saveEventSettings(
  settings: EventSettings,
  actor: { uid: string; name: string; role: string }
): Promise<void> {
  if (actor.role !== 'mainAdmin') {
    throw new Error('Only Main Admin may modify event configuration and helpline.');
  }
  const ref = doc(db, 'eventSettings', settings.settingId);
  const cleanHelpline = (settings.helplineNumber || '').trim().slice(0, 32);
  const verified = Boolean(settings.helplineVerified && cleanHelpline.length >= 3);
  try {
    await setDoc(ref, {
      ...settings,
      helplineNumber: cleanHelpline,
      helplineVerified: verified,
      helplineAuthorityNote: (
        settings.helplineAuthorityNote ||
        'Official helpline number will be published by event organisers.'
      ).slice(0, 240),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await writeAuditLog({
      action: 'EVENT_SETTINGS_UPDATED',
      entityType: 'eventSettings',
      entityId: settings.settingId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Updated dates (${settings.startDate} to ${settings.endDate}), helplineVerified=${verified}, offlineQuota=${settings.offlineStationQuotaLimit}`,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `eventSettings/${settings.settingId}`
    );
  }
}

export async function updateStaffUserRole(
  targetUser: StaffUserProfile,
  updates: {
    role: StaffRole;
    active: boolean;
    assignedZoneId: string;
    assignedGhatId: string;
    skills?: string;
  },
  actor: { uid: string; name: string; role: string }
): Promise<void> {
  if (actor.role !== 'mainAdmin') {
    throw new Error('Only Main Admin can grant, disable, or modify staff roles.');
  }
  if (targetUser.uid === actor.uid) {
    throw new Error('Staff members cannot modify their own role or active status.');
  }
  const ref = doc(db, 'staffUsers', targetUser.uid);
  try {
    await updateDoc(ref, {
      ...updates,
      skills: (updates.skills ?? targetUser.skills ?? '').slice(0, 200),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'STAFF_ROLE_UPDATED',
      entityType: 'staffUser',
      entityId: targetUser.uid,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Assigned role=${updates.role}, active=${updates.active}, zone=${updates.assignedZoneId}, ghat=${updates.assignedGhatId} to ${targetUser.email}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staffUsers/${targetUser.uid}`);
  }
}

export async function upsertStaffDirectoryInvite(
  invite: {
    email: string;
    displayName: string;
    role: Exclude<StaffRole, 'unassigned'>;
    active: boolean;
    assignedZoneId: string;
    assignedGhatId: string;
    skills?: string;
  },
  actor: { uid: string; name: string; role: string }
): Promise<void> {
  if (actor.role !== 'mainAdmin') {
    throw new Error('Only Main Admin can pre-provision staff accounts.');
  }
  const normalizedEmail = invite.email.trim().toLowerCase().slice(0, 160);
  const emailKey = emailToDirectoryKey(normalizedEmail);
  const ref = doc(db, 'staffDirectory', emailKey);
  try {
    await setDoc(ref, {
      emailKey,
      email: normalizedEmail,
      displayName: invite.displayName.trim().slice(0, 120),
      role: invite.role,
      active: invite.active,
      assignedZoneId: invite.assignedZoneId,
      assignedGhatId: invite.assignedGhatId,
      skills: (invite.skills || '').slice(0, 200),
      createdBy: actor.uid,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    } satisfies StaffDirectoryInvite);

    await writeAuditLog({
      action: 'STAFF_PROVISIONED',
      entityType: 'staffDirectory',
      entityId: emailKey,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Pre-provisioned ${normalizedEmail} as ${invite.role} (zone=${invite.assignedZoneId}, ghat=${invite.assignedGhatId}, active=${invite.active})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staffDirectory/${emailKey}`);
  }
}

/**
 * Safe non-destructive capacity reconciliation for Main Admin.
 * Compares live slotCapacities counters against active capacity-holding bookings
 * without modifying any historical booking records.
 */
export async function reconcileSlotCapacities(
  visitDate: string,
  session: SessionType,
  actor: { uid: string; name: string; role: string },
  applyUpdates = false
): Promise<{
  checkedSlots: number;
  mismatches: Array<{
    slotKey: string;
    recordedAdvance: number;
    expectedAdvance: number;
    recordedWalkIn: number;
    expectedWalkIn: number;
  }>;
  reconciledCount: number;
}> {
  if (actor.role !== 'mainAdmin') {
    throw new Error('Only Main Admin may run slot capacity reconciliation.');
  }
  const [slotsSnap, bookingsSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'slotCapacities'),
        where('visitDate', '==', visitDate),
        where('session', '==', session),
        limit(120)
      )
    ),
    getDocs(
      query(
        collection(db, 'bookings'),
        where('visitDate', '==', visitDate),
        where('session', '==', session),
        limit(500)
      )
    ),
  ]);

  const expectedMap = new Map<
    string,
    { adv: number; walk: number; wc: number; vol: number }
  >();
  for (const d of bookingsSnap.docs) {
    const b = d.data() as BookingRecord;
    if (b.capacityReleased === true || !isCapacityHoldingStatus(b.status)) {
      continue;
    }
    const units =
      typeof b.capacityUnitsReserved === 'number'
        ? Math.max(0, b.capacityUnitsReserved)
        : 1;
    const isWalkIn =
      b.bookingType === 'walk_in' || b.bookingType === 'offline_sync';
    const cur = expectedMap.get(b.slotKey) || { adv: 0, walk: 0, wc: 0, vol: 0 };
    if (isWalkIn) cur.walk += units;
    else cur.adv += units;
    if (b.wheelchairRequired) cur.wc += 1;
    if (b.companionPreference === 'sahaya_volunteer') cur.vol += 1;
    expectedMap.set(b.slotKey, cur);
  }

  const mismatches: Array<{
    slotKey: string;
    recordedAdvance: number;
    expectedAdvance: number;
    recordedWalkIn: number;
    expectedWalkIn: number;
  }> = [];
  let reconciledCount = 0;

  for (const sDoc of slotsSnap.docs) {
    const s = sDoc.data() as SlotCapacity;
    const exp = expectedMap.get(s.slotKey) || { adv: 0, walk: 0, wc: 0, vol: 0 };
    const clampedAdv = Math.min(s.advanceQuota, exp.adv);
    const clampedWalk = Math.min(s.walkInQuota, exp.walk);
    if (s.advanceUsed !== clampedAdv || s.walkInUsed !== clampedWalk) {
      mismatches.push({
        slotKey: s.slotKey,
        recordedAdvance: s.advanceUsed,
        expectedAdvance: clampedAdv,
        recordedWalkIn: s.walkInUsed,
        expectedWalkIn: clampedWalk,
      });
      if (applyUpdates) {
        await updateDoc(doc(db, 'slotCapacities', s.slotKey), {
          advanceUsed: clampedAdv,
          walkInUsed: clampedWalk,
          wheelchairReserved: Math.min(s.wheelchairPool, exp.wc),
          volunteerReserved: Math.min(s.volunteerPool, exp.vol),
          updatedAt: serverTimestamp(),
        });
        reconciledCount += 1;
      }
    }
  }

  if (applyUpdates && reconciledCount > 0) {
    await writeAuditLog({
      action: 'SLOT_CAPACITY_RECONCILED',
      entityType: 'slotCapacity',
      entityId: `${visitDate}_${session}`,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Reconciled ${reconciledCount} slot(s) for ${visitDate} (${session}) without altering historical booking records.`,
    });
  }

  return {
    checkedSlots: slotsSnap.size,
    mismatches,
    reconciledCount,
  };
}

export async function initializePushkaraluFirestore(actor: {
  uid: string;
  name: string;
  role: string;
}): Promise<{ alreadyInitialized: boolean }> {
  const sentinelRef = doc(db, 'systemMeta', 'initialized');
  try {
    const sentinel = await getDoc(sentinelRef);
    if (sentinel.exists() && sentinel.data()?.initialized) {
      return { alreadyInitialized: true };
    }

    const batch = writeBatch(db);
    batch.set(doc(db, 'eventSettings', DEFAULT_EVENT_SETTINGS.settingId), {
      ...DEFAULT_EVENT_SETTINGS,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });

    for (const ghat of DEFAULT_GHATS) {
      batch.set(doc(db, 'ghats', ghat.ghatId), {
        ...ghat,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    }

    for (const adv of DEFAULT_SAFETY_ADVISORIES) {
      batch.set(doc(db, 'safetyAdvisories', adv.advisoryId), {
        ...adv,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    }

    for (const wc of INITIAL_WHEELCHAIR_FLEET) {
      batch.set(doc(db, 'wheelchairs', wc.assetId), {
        ...wc,
        currentBookingId: '',
        lastIssuedAt: '',
        lastReturnedAt: '',
        responsibleStaffUid: actor.uid,
        responsibleStaffName: actor.name,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(sentinelRef, {
      initialized: true,
      initializedAt: serverTimestamp(),
      initializedBy: actor.uid,
    });

    await batch.commit();
    await writeAuditLog({
      action: 'SYSTEM_INITIALIZED',
      entityType: 'systemMeta',
      entityId: 'initialized',
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: 'Initialized Pushkaralu 2027 Ghats, Event Settings, Sample Safety Advisories, and Wheelchair Fleet.',
    });
    return { alreadyInitialized: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'systemMeta/initialized');
  }
}

export async function fetchPublicGhatsAndSettings(): Promise<{
  ghats: Ghat[];
  advisories: SafetyAdvisory[];
  settings: EventSettings;
  isFromFirestore: boolean;
}> {
  try {
    const [ghatsSnap, advSnap, settingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'ghats'), limit(20))),
      getDocs(query(collection(db, 'safetyAdvisories'), limit(20))),
      getDoc(doc(db, 'eventSettings', 'pushkaralu_2027')),
    ]);

    const ghats = ghatsSnap.empty
      ? DEFAULT_GHATS
      : ghatsSnap.docs.map((d) => d.data() as Ghat);
    const advisories = advSnap.empty
      ? DEFAULT_SAFETY_ADVISORIES
      : advSnap.docs.map((d) => d.data() as SafetyAdvisory);
    const rawSettings = settingsSnap.exists()
      ? (settingsSnap.data() as Partial<EventSettings>)
      : {};
    const settings: EventSettings = {
      ...DEFAULT_EVENT_SETTINGS,
      ...rawSettings,
    };

    return {
      ghats,
      advisories,
      settings,
      isFromFirestore: !ghatsSnap.empty,
    };
  } catch {
    return {
      ghats: DEFAULT_GHATS,
      advisories: DEFAULT_SAFETY_ADVISORIES,
      settings: DEFAULT_EVENT_SETTINGS,
      isFromFirestore: false,
    };
  }
}

export async function fetchRecentAuditLogs(): Promise<
  Array<{
    logId: string;
    action: string;
    entityType: string;
    entityId: string;
    actorName: string;
    actorRole: string;
    details: string;
    createdAt?: unknown;
  }>
> {
  try {
    const q = query(
      collection(db, 'auditLogs'),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as never);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

// =========================================================================
// STAGE 2, 3 & 4 TRUSTED BACKEND API WRAPPERS
// =========================================================================

async function authedPost<T>(path: string, body: Record<string, unknown>): Promise<T> {
  if (!auth.currentUser) {
    throw new Error('Staff authentication required for this operation.');
  }
  const idToken = await auth.currentUser.getIdToken();
  const resp = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });
  const data = (await resp.json()) as T & { ok?: boolean; reason?: string };
  if (!resp.ok && data && typeof data === 'object' && !('ok' in data)) {
    throw new Error(`Request failed (${resp.status}).`);
  }
  return data;
}

export async function lookupBookingsApi(filters: {
  bookingId?: string;
  mobile?: string;
  visitDate?: string;
  incompleteIvrOnly?: boolean;
  limit?: number;
}): Promise<{ ok: boolean; bookings?: BookingRecord[]; reason?: string }> {
  return authedPost('/api/bookings/lookup', filters as Record<string, unknown>);
}

export type QrVerificationVerdict =
  | 'valid'
  | 'already_used'
  | 'invalid'
  | 'suspicious'
  | 'wrong_ghat'
  | 'not_confirmed';

export async function verifyQrPassApi(qrPayload: string): Promise<{
  ok: boolean;
  verdict?: QrVerificationVerdict;
  legacyPass?: boolean;
  booking?: BookingRecord;
  reason?: string;
}> {
  return authedPost('/api/qr/verify', { qrPayload });
}

export async function confirmCheckInApi(params: {
  bookingId: string;
  viaQr?: boolean;
  notes?: string;
}): Promise<{ ok: boolean; booking?: BookingRecord; reason?: string }> {
  return authedPost('/api/qr/checkin', params as Record<string, unknown>);
}

export async function verifyPilgrimIdentityApi(
  bookingId: string,
  params: {
    verificationStatus: VerificationStatus;
    verificationMethod: VerificationMethod;
    verificationNotes: string;
    assistanceEligibilityConfirmed: boolean;
    suspiciousFlag?: boolean;
  }
): Promise<{ ok: boolean; reason?: string }> {
  return authedPost(
    `/api/bookings/${encodeURIComponent(bookingId)}/verify-identity`,
    params as Record<string, unknown>
  );
}

export async function completeIvrProfileApi(
  bookingId: string,
  params: {
    pilgrimName: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    mobilityRequirements?: string;
    age?: number;
    consentConfirmed?: boolean;
  }
): Promise<{ ok: boolean; reason?: string }> {
  return authedPost(
    `/api/bookings/${encodeURIComponent(bookingId)}/complete-ivr`,
    params as Record<string, unknown>
  );
}

export async function confirmAdvanceThreeDayApi(
  bookingId: string,
  demoOverride = false
): Promise<{ ok: boolean; qrToken?: string; reason?: string }> {
  return authedPost(
    `/api/bookings/${encodeURIComponent(bookingId)}/confirm-3day`,
    { demoOverride }
  );
}

export async function releaseVolunteerTaskApi(
  taskId: string
): Promise<{ ok: boolean; reason?: string }> {
  return authedPost(`/api/volunteer-tasks/${encodeURIComponent(taskId)}/release`, {});
}

export async function updateWheelchairCustodyApi(
  assetId: string,
  params: {
    nextStatus: WheelchairAssetStatus;
    bookingId?: string;
    notes?: string;
  }
): Promise<{ ok: boolean; reason?: string }> {
  return authedPost(
    `/api/wheelchairs/${encodeURIComponent(assetId)}/custody`,
    params as Record<string, unknown>
  );
}

export async function fetchBookingEventsApi(filters: {
  bookingId?: string;
  ghatId?: string;
  actionType?: string;
  actorUid?: string;
  date?: string;
  limit?: number;
}): Promise<{ ok: boolean; events?: BookingEventRecord[]; reason?: string }> {
  return authedPost('/api/audit/events', filters as Record<string, unknown>);
}

export async function updateVolunteerAvailability(
  staff: StaffUserProfile,
  nextAvailability: StaffAvailability
): Promise<void> {
  const ref = doc(db, 'staffUsers', staff.uid);
  await updateDoc(ref, {
    availability: nextAvailability,
    updatedAt: serverTimestamp(),
  });
  await appendBookingEventClient({
    bookingId: 'VOLUNTEER-DUTY',
    actionType: 'VOLUNTEER_AVAILABILITY_CHANGED',
    previousState: staff.availability || 'Available',
    newState: nextAvailability,
    actorUid: staff.uid,
    actorName: staff.displayName,
    actorRole: staff.role,
    ghatId: staff.assignedGhatId || 'global',
    zoneId: staff.assignedZoneId || 'global',
    reason: `Volunteer updated duty availability to ${nextAvailability}.`,
    sourceChannel: 'volunteer',
    resourceRefs: `volunteer:${staff.uid}`,
  });
}

/**
 * Safely cancels ONLY demo-flagged (`isDemo === true`) active bookings and releases
 * their reserved capacity units. Never deletes or modifies production bookings.
 */
export async function clearDemoBookingsSafely(
  bookings: BookingRecord[],
  actor: { uid: string; name: string; role: string }
): Promise<{ cancelledCount: number; skippedCount: number }> {
  if (actor.role !== 'mainAdmin') {
    throw new Error('Only Main Admin may clear Demo Mode bookings.');
  }
  const activeDemoBookings = bookings.filter(
    (b) =>
      b.isDemo === true &&
      b.status !== 'Cancelled' &&
      b.status !== 'No-Show' &&
      b.status !== 'Completed'
  );
  let cancelledCount = 0;
  let skippedCount = 0;
  for (const b of activeDemoBookings) {
    try {
      await cancelOrNoShowBooking(b, 'Cancelled', actor);
      cancelledCount += 1;
    } catch {
      skippedCount += 1;
    }
  }
  return { cancelledCount, skippedCount };
}

