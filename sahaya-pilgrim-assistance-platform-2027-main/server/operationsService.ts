import crypto from 'node:crypto';
import type {
  BookingEventActionType,
  BookingEventRecord,
  BookingRecord,
  BookingStatus,
  BookingWheelchairStatus,
  VerificationMethod,
  VerificationStatus,
  WheelchairAssetStatus,
} from '../src/types/sahaya';
import {
  firestoreRestBatchGet,
  firestoreRestBeginTransaction,
  firestoreRestCommit,
  firestoreRestGetDoc,
  firestoreRestRollback,
  firestoreRestRunQuery,
  SERVER_TIMESTAMP_SENTINEL,
  verifyStaffBearerToken,
  type RestWriteSpec,
  type VerifiedStaffCaller,
} from './firebaseAuthAndRest.ts';
import { createSignedQrToken, parseAndVerifyQrPayload } from './qrSecurity.ts';

function sanitizeId(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

export function createBookingEventSpec(input: {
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
}): { eventId: string; spec: RestWriteSpec; record: BookingEventRecord } {
  const rand = crypto.randomBytes(3).toString('hex');
  const eventId = `EVT-${Date.now()}-${rand}`;
  const record: BookingEventRecord = {
    eventId,
    bookingId: sanitizeId(input.bookingId || 'SYSTEM', 64) || 'SYSTEM',
    actionType: input.actionType,
    previousState: sanitizeText(input.previousState || 'none', 120),
    newState: sanitizeText(input.newState || 'none', 120),
    actorUid: sanitizeText(input.actorUid || 'system', 128),
    actorName: sanitizeText(input.actorName || 'System', 120),
    actorRole: sanitizeText(input.actorRole || 'system', 40),
    ghatId: sanitizeId(input.ghatId || 'global', 64) || 'global',
    zoneId: sanitizeId(input.zoneId || 'global', 64) || 'global',
    reason: sanitizeText(input.reason || input.actionType, 400),
    sourceChannel: sanitizeText(input.sourceChannel || 'system', 40),
    resourceRefs: sanitizeText(input.resourceRefs || '', 240),
    createdAt: SERVER_TIMESTAMP_SENTINEL,
  };
  return {
    eventId,
    record,
    spec: {
      path: `bookingEvents/${eventId}`,
      mode: 'create',
      data: record as unknown as Record<string, unknown>,
    },
  };
}

function assertBookingScope(
  caller: VerifiedStaffCaller,
  booking: Record<string, unknown>
): { ok: true } | { ok: false; reason: string } {
  if (caller.role === 'mainAdmin') return { ok: true };
  if (caller.role === 'zoneCoordinator') {
    if (String(booking.zoneId || '') !== caller.assignedZoneId) {
      return {
        ok: false,
        reason: 'Access denied: booking belongs to another zone.',
      };
    }
    return { ok: true };
  }
  if (caller.role === 'helpdesk') {
    if (String(booking.ghatId || '') !== caller.assignedGhatId) {
      return {
        ok: false,
        reason: 'Access denied: booking belongs to another Ghat.',
      };
    }
    return { ok: true };
  }
  return { ok: false, reason: 'Access denied for this role.' };
}

function getTrackerPathFromBooking(booking: Record<string, unknown>): string | null {
  const bId = sanitizeId(booking.bookingId, 64);
  const pin = sanitizeId(booking.bookingPin, 10);
  if (!bId || !pin) return null;
  return `bookingTrackers/${bId}_${pin}`;
}

function containsAadhaarOrImageData(text: string): boolean {
  if (!text) return false;
  if (/data:image\//i.test(text)) return true;
  // Block 12-digit Aadhaar numbers (formatted as 1234 5678 9012 or 123456789012)
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text)) return true;
  return false;
}

// =========================================================================
// 1. INDEXED BOOKING LOOKUP (Removes 100-booking browser cap; strictly scoped)
// =========================================================================
export async function lookupBookingsOnServer(
  rawBody: unknown,
  authHeader?: string
): Promise<{
  ok: boolean;
  httpStatus: number;
  bookings?: BookingRecord[];
  reason?: string;
}> {
  const auth = await verifyStaffBearerToken(authHeader, [
    'helpdesk',
    'zoneCoordinator',
    'mainAdmin',
  ]);
  if (!auth.ok) {
    return { ok: false, httpStatus: auth.httpStatus, reason: auth.reason };
  }
  const caller = auth.staff;
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    bookingId?: string;
    mobile?: string;
    visitDate?: string;
    incompleteIvrOnly?: boolean;
    limit?: number;
  };

  const bookingId = sanitizeId(body.bookingId, 64);
  if (bookingId) {
    const docRes = await firestoreRestGetDoc(`bookings/${bookingId}`, caller.idToken);
    if (!docRes.exists || !docRes.data) {
      return { ok: true, httpStatus: 200, bookings: [] };
    }
    const scope = assertBookingScope(caller, docRes.data);
    if (!scope.ok) {
      return { ok: false, httpStatus: 403, reason: scope.reason };
    }
    return {
      ok: true,
      httpStatus: 200,
      bookings: [docRes.data as unknown as BookingRecord],
    };
  }

  // Always enforce scope filter at query level for Help Desk & Zone Coordinator
  const filters: Array<Record<string, unknown>> = [];
  if (caller.role === 'helpdesk') {
    filters.push({
      fieldFilter: {
        field: { fieldPath: 'ghatId' },
        op: 'EQUAL',
        value: { stringValue: caller.assignedGhatId },
      },
    });
  } else if (caller.role === 'zoneCoordinator') {
    filters.push({
      fieldFilter: {
        field: { fieldPath: 'zoneId' },
        op: 'EQUAL',
        value: { stringValue: caller.assignedZoneId },
      },
    });
  }

  const cleanMobile =
    typeof body.mobile === 'string' ? body.mobile.replace(/\D/g, '').slice(0, 15) : '';
  const visitDate = sanitizeText(body.visitDate, 20);
  const incompleteOnly = body.incompleteIvrOnly === true;

  // Use a single primary filter beyond scope if needed to avoid unindexed composite requirements
  if (caller.role === 'mainAdmin') {
    if (cleanMobile.length >= 10) {
      filters.push({
        fieldFilter: {
          field: { fieldPath: 'mobile' },
          op: 'EQUAL',
          value: { stringValue: cleanMobile },
        },
      });
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) {
      filters.push({
        fieldFilter: {
          field: { fieldPath: 'visitDate' },
          op: 'EQUAL',
          value: { stringValue: visitDate },
        },
      });
    } else if (incompleteOnly) {
      filters.push({
        fieldFilter: {
          field: { fieldPath: 'profileIncomplete' },
          op: 'EQUAL',
          value: { booleanValue: true },
        },
      });
    }
  }

  const maxResults = Math.min(200, Math.max(10, Number(body.limit) || 100));
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: 'bookings' }],
    limit: maxResults,
  };
  if (filters.length === 1) {
    structuredQuery.where = filters[0];
  } else if (filters.length > 1) {
    structuredQuery.where = { compositeFilter: { op: 'AND', filters } };
  }

  const queryRes = await firestoreRestRunQuery(structuredQuery, caller.idToken);
  if (!queryRes.ok) {
    return {
      ok: false,
      httpStatus: queryRes.status === 403 ? 403 : 500,
      reason: `Booking lookup failed: ${queryRes.error}`,
    };
  }

  let list = queryRes.docs.map((d) => d.data as unknown as BookingRecord);
  if (cleanMobile.length >= 6) {
    list = list.filter((b) => String(b.mobile || '').includes(cleanMobile));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) {
    list = list.filter((b) => b.visitDate === visitDate);
  }
  if (incompleteOnly) {
    list = list.filter(
      (b) =>
        b.profileIncomplete === true ||
        String(b.pilgrimName || '').includes('Details Pending')
    );
  }
  list.sort((a, b) => String(b.visitDate || '').localeCompare(String(a.visitDate || '')));

  return { ok: true, httpStatus: 200, bookings: list };
}

// =========================================================================
// 2. SERVER-SIDE TAMPER-EVIDENT QR VERIFICATION (Logs EVERY attempt)
// =========================================================================
export type QrVerdict =
  | 'valid'
  | 'already_used'
  | 'invalid'
  | 'suspicious'
  | 'wrong_ghat'
  | 'not_confirmed';

export async function verifyQrPassOnServer(
  rawBody: unknown,
  authHeader?: string
): Promise<{
  ok: boolean;
  httpStatus: number;
  verdict?: QrVerdict;
  legacyPass?: boolean;
  booking?: BookingRecord;
  reason?: string;
}> {
  const auth = await verifyStaffBearerToken(authHeader, [
    'helpdesk',
    'zoneCoordinator',
    'mainAdmin',
  ]);
  if (!auth.ok) {
    return { ok: false, httpStatus: auth.httpStatus, reason: auth.reason };
  }
  const caller = auth.staff;
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    qrPayload?: string;
    expectedVisitDate?: string;
  };
  const parsed = parseAndVerifyQrPayload(String(body.qrPayload || ''));

  const logVerificationEvent = async (
    bookingId: string,
    actionType: BookingEventActionType,
    newState: string,
    reason: string,
    ghatId: string,
    zoneId: string
  ) => {
    const evt = createBookingEventSpec({
      bookingId,
      actionType,
      previousState: 'qr_scan',
      newState,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      ghatId: ghatId || caller.assignedGhatId || 'global',
      zoneId: zoneId || caller.assignedZoneId || 'global',
      reason,
      sourceChannel: caller.role === 'helpdesk' ? 'helpdesk' : caller.role,
      resourceRefs: `booking:${bookingId}`,
    });
    const commit = await firestoreRestCommit([evt.spec], caller.idToken);
    if (!commit.ok) {
      throw new Error(`Audit log write failed: ${commit.error}`);
    }
  };

  if (parsed.kind === 'invalid') {
    await logVerificationEvent(
      'UNKNOWN-QR',
      'QR_VERIFICATION_REJECTED',
      'invalid',
      `QR rejected: ${parsed.reason}`,
      caller.assignedGhatId,
      caller.assignedZoneId
    );
    return {
      ok: true,
      httpStatus: 200,
      verdict: 'invalid',
      reason: parsed.reason,
    };
  }

  if (parsed.kind === 'signed_v2' && !parsed.signatureValid) {
    await logVerificationEvent(
      parsed.bookingId,
      'QR_VERIFICATION_REJECTED',
      'suspicious_signature',
      'Tampered or forged QR signature rejected by server HMAC check.',
      caller.assignedGhatId,
      caller.assignedZoneId
    );
    return {
      ok: true,
      httpStatus: 200,
      verdict: 'suspicious',
      reason:
        'SUSPICIOUS PASS: Cryptographic QR signature verification failed. This pass may have been tampered with.',
    };
  }

  const bookingRes = await firestoreRestGetDoc(
    `bookings/${parsed.bookingId}`,
    caller.idToken
  );
  if (bookingRes.status === 403) {
    await logVerificationEvent(
      parsed.bookingId,
      'QR_VERIFICATION_REJECTED',
      'wrong_ghat_or_zone',
      'Scanned booking belongs to another Ghat or Zone outside this officer scope.',
      caller.assignedGhatId,
      caller.assignedZoneId
    );
    return {
      ok: true,
      httpStatus: 200,
      verdict: 'wrong_ghat',
      reason:
        'This booking is assigned to a different Ghat or Zone than your authorised desk.',
    };
  }
  if (!bookingRes.exists || !bookingRes.data) {
    await logVerificationEvent(
      parsed.bookingId,
      'QR_VERIFICATION_REJECTED',
      'not_found',
      `Booking ${parsed.bookingId} not found in central database.`,
      caller.assignedGhatId,
      caller.assignedZoneId
    );
    return {
      ok: true,
      httpStatus: 200,
      verdict: 'invalid',
      reason: `Booking ${parsed.bookingId} does not exist.`,
    };
  }

  const b = bookingRes.data as unknown as BookingRecord;
  const scope = assertBookingScope(caller, bookingRes.data);
  if (!scope.ok) {
    await logVerificationEvent(
      b.bookingId,
      'QR_VERIFICATION_REJECTED',
      'wrong_ghat_or_zone',
      scope.reason,
      caller.assignedGhatId,
      caller.assignedZoneId
    );
    return {
      ok: true,
      httpStatus: 200,
      verdict: 'wrong_ghat',
      reason: scope.reason,
    };
  }

  // Nonce binding check for signed v2 tokens (catches replayed QR from before a reschedule!)
  if (parsed.kind === 'signed_v2' && b.qrNonce && parsed.nonce !== b.qrNonce) {
    await logVerificationEvent(
      b.bookingId,
      'QR_VERIFICATION_REJECTED',
      'stale_nonce',
      'QR nonce does not match current active booking token (superseded after reschedule).',
      b.ghatId,
      b.zoneId
    );
    return {
      ok: true,
      httpStatus: 200,
      verdict: 'suspicious',
      booking: b,
      reason:
        'EXPIRED / SUPERSEDED QR PASS: This booking was rescheduled and a newer QR pass was issued.',
    };
  }

  // Replay prevention check
  if (
    b.checkinStatus === 'Checked In' ||
    b.checkinStatus === 'Completed' ||
    b.status === 'Checked In' ||
    b.status === 'Assistance In Progress' ||
    b.status === 'Completed' ||
    Boolean(b.qrUsedAt)
  ) {
    await logVerificationEvent(
      b.bookingId,
      'QR_VERIFICATION_REJECTED',
      'already_used',
      `Replay attempt blocked: booking already ${b.status} (${b.checkinStatus}).`,
      b.ghatId,
      b.zoneId
    );
    return {
      ok: true,
      httpStatus: 200,
      verdict: 'already_used',
      legacyPass: parsed.kind === 'legacy_v1',
      booking: b,
      reason: `ALREADY USED: Pilgrim was already checked in (${b.status}${b.qrUsedAt ? ` at ${b.qrUsedAt}` : ''}).`,
    };
  }

  // Status validity check
  const allowedForCheckIn: BookingStatus[] = [
    'Ready for Arrival',
    'Booking Confirmed',
    'Confirmed',
    'Arrival Window Assigned',
  ];
  if (!allowedForCheckIn.includes(b.status)) {
    await logVerificationEvent(
      b.bookingId,
      'QR_VERIFICATION_REJECTED',
      `blocked_${b.status}`,
      `QR rejected because booking status is "${b.status}".`,
      b.ghatId,
      b.zoneId
    );
    return {
      ok: true,
      httpStatus: 200,
      verdict: 'not_confirmed',
      legacyPass: parsed.kind === 'legacy_v1',
      booking: b,
      reason: `Cannot check in: booking status is "${b.status}". Only confirmed bookings can be checked in.`,
    };
  }

  await logVerificationEvent(
    b.bookingId,
    'QR_VERIFICATION_ATTEMPT',
    'verified_ready_for_checkin',
    parsed.kind === 'legacy_v1'
      ? 'Controlled legacy QR verified against authoritative Firestore booking.'
      : parsed.kind === 'booking_id_only'
        ? 'Manual Booking ID verified against authoritative Firestore booking.'
        : 'Server-signed QR token verified successfully.',
    b.ghatId,
    b.zoneId
  );

  return {
    ok: true,
    httpStatus: 200,
    verdict: 'valid',
    legacyPass: parsed.kind === 'legacy_v1',
    booking: b,
    reason:
      parsed.kind === 'legacy_v1'
        ? 'Valid legacy booking verified against Firestore. Confirm pilgrim details below before check-in.'
        : 'Valid server-signed SAHAYA pass verified. Review details and confirm check-in.',
  };
}

// =========================================================================
// 3. TRANSACTIONAL CHECK-IN (Replay-safe, refuses cancelled/waitlisted/repeat)
// =========================================================================
export async function confirmCheckInOnServer(
  rawBody: unknown,
  authHeader?: string
): Promise<{
  ok: boolean;
  httpStatus: number;
  booking?: BookingRecord;
  reason?: string;
}> {
  const auth = await verifyStaffBearerToken(authHeader, [
    'helpdesk',
    'zoneCoordinator',
    'mainAdmin',
  ]);
  if (!auth.ok) {
    return { ok: false, httpStatus: auth.httpStatus, reason: auth.reason };
  }
  const caller = auth.staff;
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    bookingId?: string;
    viaQr?: boolean;
    notes?: string;
  };
  const bookingId = sanitizeId(body.bookingId, 64);
  if (!bookingId) {
    return { ok: false, httpStatus: 400, reason: 'Valid bookingId is required.' };
  }

  const bookingPath = `bookings/${bookingId}`;
  const tx = await firestoreRestBeginTransaction(caller.idToken);
  if (!tx.ok) {
    return { ok: false, httpStatus: 500, reason: `Transaction error: ${tx.error}` };
  }

  try {
    const batch = await firestoreRestBatchGet([bookingPath], tx.transaction, caller.idToken);
    if (!batch.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: batch.status === 403 ? 403 : 500,
        reason: 'Unable to load booking for check-in.',
      };
    }
    const existing = batch.docs.get(bookingPath);
    if (!existing) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 404, reason: `Booking ${bookingId} not found.` };
    }
    const scope = assertBookingScope(caller, existing);
    if (!scope.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 403, reason: scope.reason };
    }

    const b = existing as unknown as BookingRecord;
    if (
      b.checkinStatus === 'Checked In' ||
      b.checkinStatus === 'Completed' ||
      b.status === 'Checked In' ||
      Boolean(b.qrUsedAt)
    ) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: 'Duplicate check-in blocked: pilgrim is already checked in.',
      };
    }
    const allowed: BookingStatus[] = [
      'Ready for Arrival',
      'Booking Confirmed',
      'Confirmed',
      'Arrival Window Assigned',
    ];
    if (!allowed.includes(b.status)) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: `Check-in not allowed for booking in status "${b.status}".`,
      };
    }

    const nowIso = new Date().toISOString();
    const prevHistory = Array.isArray(b.statusHistory) ? b.statusHistory.slice(-24) : [];
    const newHistory = [
      ...prevHistory,
      {
        status: 'Checked In' as BookingStatus,
        timestampIso: nowIso,
        note: body.viaQr
          ? `Verified QR check-in by ${caller.displayName}`
          : `Manual Help Desk check-in by ${caller.displayName}`,
        actorRole: caller.role,
      },
    ];

    const writes: RestWriteSpec[] = [
      {
        path: bookingPath,
        mode: 'update',
        data: {
          status: 'Checked In',
          checkinStatus: 'Checked In',
          qrUsedAt: nowIso,
          statusHistory: newHistory,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
    ];

    const trackerPath = getTrackerPathFromBooking(existing);
    if (trackerPath) {
      writes.push({
        path: trackerPath,
        mode: 'update',
        data: {
          status: 'Checked In',
          checkinStatus: 'Checked In',
          statusHistory: newHistory,
          nextSteps:
            'Checked in at Help Desk. Please proceed with your assigned volunteer or companion.',
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      });
    }

    const evt = createBookingEventSpec({
      bookingId,
      actionType: 'CHECK_IN_COMPLETED',
      previousState: b.status,
      newState: 'Checked In',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      ghatId: b.ghatId,
      zoneId: b.zoneId,
      reason: sanitizeText(
        body.notes || (body.viaQr ? 'Verified QR pass check-in' : 'Manual desk check-in'),
        300
      ),
      sourceChannel: caller.role === 'helpdesk' ? 'helpdesk' : caller.role,
      resourceRefs: `slot:${b.slotKey}`,
    });
    writes.push(evt.spec);

    const commitRes = await firestoreRestCommit(writes, caller.idToken, tx.transaction);
    if (!commitRes.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: commitRes.status === 403 ? 403 : 500,
        reason: `Check-in commit failed: ${commitRes.error}`,
      };
    }

    return {
      ok: true,
      httpStatus: 200,
      booking: {
        ...b,
        status: 'Checked In',
        checkinStatus: 'Checked In',
        qrUsedAt: nowIso,
        statusHistory: newHistory,
      },
    };
  } catch (err) {
    await firestoreRestRollback(tx.transaction, caller.idToken);
    return {
      ok: false,
      httpStatus: 500,
      reason: err instanceof Error ? err.message : 'Check-in failed.',
    };
  }
}

// =========================================================================
// 4. IDENTITY & ASSISTANCE ELIGIBILITY VERIFICATION (No Aadhaar / No ID Photos)
// =========================================================================
const VALID_VERIF_STATUS: VerificationStatus[] = ['Unverified', 'Verified', 'Flagged'];
const VALID_VERIF_METHODS: VerificationMethod[] = [
  'Verbal Confirmation',
  'Visual Mobility Assessment',
  'Companion Confirmation',
  'Existing Booking Reference',
  'Other',
];

export async function verifyPilgrimIdentityOnServer(
  rawBookingId: string,
  rawBody: unknown,
  authHeader?: string
): Promise<{ ok: boolean; httpStatus: number; reason?: string }> {
  const auth = await verifyStaffBearerToken(authHeader, [
    'helpdesk',
    'zoneCoordinator',
    'mainAdmin',
  ]);
  if (!auth.ok) {
    return { ok: false, httpStatus: auth.httpStatus, reason: auth.reason };
  }
  const caller = auth.staff;
  const bookingId = sanitizeId(rawBookingId, 64);
  if (!bookingId) {
    return { ok: false, httpStatus: 400, reason: 'Invalid bookingId.' };
  }
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    verificationStatus?: string;
    verificationMethod?: string;
    verificationNotes?: string;
    assistanceEligibilityConfirmed?: boolean;
    suspiciousFlag?: boolean;
  };

  const verificationStatus = VALID_VERIF_STATUS.includes(
    body.verificationStatus as VerificationStatus
  )
    ? (body.verificationStatus as VerificationStatus)
    : 'Verified';
  const verificationMethod = VALID_VERIF_METHODS.includes(
    body.verificationMethod as VerificationMethod
  )
    ? (body.verificationMethod as VerificationMethod)
    : 'Visual Mobility Assessment';
  const verificationNotes = sanitizeText(body.verificationNotes, 300);

  if (containsAadhaarOrImageData(verificationNotes)) {
    return {
      ok: false,
      httpStatus: 400,
      reason:
        'Policy enforcement: Do not enter Aadhaar numbers or identity document photographs in verification notes.',
    };
  }

  const bookingPath = `bookings/${bookingId}`;
  const docRes = await firestoreRestGetDoc(bookingPath, caller.idToken);
  if (!docRes.exists || !docRes.data) {
    return {
      ok: false,
      httpStatus: docRes.status === 403 ? 403 : 404,
      reason: 'Booking not found or outside your scope.',
    };
  }
  const scope = assertBookingScope(caller, docRes.data);
  if (!scope.ok) {
    return { ok: false, httpStatus: 403, reason: scope.reason };
  }

  const b = docRes.data as unknown as BookingRecord;
  const nowIso = new Date().toISOString();
  const evt = createBookingEventSpec({
    bookingId,
    actionType: 'IDENTITY_VERIFIED',
    previousState: b.verificationStatus || 'Unverified',
    newState: verificationStatus,
    actorUid: caller.uid,
    actorName: caller.displayName,
    actorRole: caller.role,
    ghatId: b.ghatId,
    zoneId: b.zoneId,
    reason: `Method: ${verificationMethod}. Eligibility confirmed: ${body.assistanceEligibilityConfirmed !== false}. ${verificationNotes}`.slice(
      0,
      400
    ),
    sourceChannel: caller.role === 'helpdesk' ? 'helpdesk' : caller.role,
    resourceRefs: body.suspiciousFlag ? 'flag:suspicious' : `booking:${bookingId}`,
  });

  const commit = await firestoreRestCommit(
    [
      {
        path: bookingPath,
        mode: 'update',
        data: {
          verificationStatus,
          verificationMethod,
          verifiedByUid: caller.uid,
          verifiedByName: caller.displayName.slice(0, 120),
          verifiedAt: nowIso,
          verificationNotes,
          assistanceEligibilityConfirmed: body.assistanceEligibilityConfirmed !== false,
          suspiciousFlag: body.suspiciousFlag === true,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
      evt.spec,
    ],
    caller.idToken
  );

  if (!commit.ok) {
    return {
      ok: false,
      httpStatus: commit.status === 403 ? 403 : 500,
      reason: `Verification save failed: ${commit.error}`,
    };
  }
  return { ok: true, httpStatus: 200 };
}

// =========================================================================
// 5. HELP DESK COMPLETION OF INCOMPLETE IVR PROFILES (Preserves Booking ID)
// =========================================================================
export async function completeIvrProfileOnServer(
  rawBookingId: string,
  rawBody: unknown,
  authHeader?: string
): Promise<{ ok: boolean; httpStatus: number; reason?: string }> {
  const auth = await verifyStaffBearerToken(authHeader, [
    'helpdesk',
    'zoneCoordinator',
    'mainAdmin',
  ]);
  if (!auth.ok) {
    return { ok: false, httpStatus: auth.httpStatus, reason: auth.reason };
  }
  const caller = auth.staff;
  const bookingId = sanitizeId(rawBookingId, 64);
  if (!bookingId) {
    return { ok: false, httpStatus: 400, reason: 'Invalid bookingId.' };
  }
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    pilgrimName?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    mobilityRequirements?: string;
    age?: number;
    consentConfirmed?: boolean;
  };

  const pilgrimName = sanitizeText(body.pilgrimName, 120);
  if (pilgrimName.length < 2) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Please enter the pilgrim full name (at least 2 characters).',
    };
  }
  const emergName = sanitizeText(body.emergencyContactName, 120);
  const emergPhone =
    typeof body.emergencyContactPhone === 'string'
      ? body.emergencyContactPhone.replace(/\D/g, '').slice(0, 15)
      : '';
  if (emergName.length < 2 || emergPhone.length < 10) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Valid emergency contact name and 10-digit phone number are required.',
    };
  }

  const bookingPath = `bookings/${bookingId}`;
  const docRes = await firestoreRestGetDoc(bookingPath, caller.idToken);
  if (!docRes.exists || !docRes.data) {
    return {
      ok: false,
      httpStatus: docRes.status === 403 ? 403 : 404,
      reason: 'IVR booking not found or outside your scope.',
    };
  }
  const scope = assertBookingScope(caller, docRes.data);
  if (!scope.ok) {
    return { ok: false, httpStatus: 403, reason: scope.reason };
  }

  const b = docRes.data as unknown as BookingRecord;
  const nowIso = new Date().toISOString();
  const updateData: Record<string, unknown> = {
    pilgrimName,
    profileIncomplete: false,
    emergencyContactName: emergName,
    emergencyContactPhone: emergPhone,
    emergencyContactConsent: body.consentConfirmed !== false,
    verificationStatus: 'Verified',
    verificationMethod: 'Verbal Confirmation',
    verifiedByUid: caller.uid,
    verifiedByName: caller.displayName.slice(0, 120),
    verifiedAt: nowIso,
    updatedAt: SERVER_TIMESTAMP_SENTINEL,
  };
  if (body.mobilityRequirements) {
    updateData.mobilityRequirements = sanitizeText(body.mobilityRequirements, 300);
  }
  if (Number.isFinite(Number(body.age)) && Number(body.age) >= 1 && Number(body.age) <= 120) {
    updateData.age = Math.round(Number(body.age));
  }

  const writes: RestWriteSpec[] = [
    { path: bookingPath, mode: 'update', data: updateData },
  ];

  const trackerPath = getTrackerPathFromBooking(docRes.data);
  if (trackerPath) {
    writes.push({
      path: trackerPath,
      mode: 'update',
      data: {
        profileIncomplete: false,
        updatedAt: SERVER_TIMESTAMP_SENTINEL,
      },
    });
  }

  const evt = createBookingEventSpec({
    bookingId,
    actionType: 'PILGRIM_DETAILS_COMPLETED',
    previousState: 'profile_incomplete',
    newState: 'profile_completed_and_verified',
    actorUid: caller.uid,
    actorName: caller.displayName,
    actorRole: caller.role,
    ghatId: b.ghatId,
    zoneId: b.zoneId,
    reason: 'Help Desk completed missing pilgrim profile details on original IVR booking.',
    sourceChannel: caller.role === 'helpdesk' ? 'helpdesk' : caller.role,
    resourceRefs: `booking:${bookingId}`,
  });
  writes.push(evt.spec);

  const commit = await firestoreRestCommit(writes, caller.idToken);
  if (!commit.ok) {
    return {
      ok: false,
      httpStatus: commit.status === 403 ? 403 : 500,
      reason: `Failed to complete IVR booking profile: ${commit.error}`,
    };
  }
  return { ok: true, httpStatus: 200 };
}

// =========================================================================
// 6. THREE-DAY ADVANCE CONFIRMATION REVALIDATION & QR ISSUANCE
// =========================================================================
export async function confirmAdvanceThreeDayOnServer(
  rawBookingId: string,
  rawBody: unknown,
  authHeader?: string
): Promise<{
  ok: boolean;
  httpStatus: number;
  qrToken?: string;
  reason?: string;
}> {
  const auth = await verifyStaffBearerToken(authHeader, [
    'helpdesk',
    'zoneCoordinator',
    'mainAdmin',
  ]);
  if (!auth.ok) {
    return { ok: false, httpStatus: auth.httpStatus, reason: auth.reason };
  }
  const caller = auth.staff;
  const bookingId = sanitizeId(rawBookingId, 64);
  if (!bookingId) {
    return { ok: false, httpStatus: 400, reason: 'Invalid bookingId.' };
  }
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    demoOverride?: boolean;
  };

  const bookingPath = `bookings/${bookingId}`;
  const tx = await firestoreRestBeginTransaction(caller.idToken);
  if (!tx.ok) {
    return { ok: false, httpStatus: 500, reason: tx.error };
  }

  try {
    const firstBatch = await firestoreRestBatchGet(
      [bookingPath],
      tx.transaction,
      caller.idToken
    );
    if (!firstBatch.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: firstBatch.status === 403 ? 403 : 500, reason: firstBatch.error };
    }
    const existing = firstBatch.docs.get(bookingPath);
    if (!existing) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 404, reason: 'Booking not found.' };
    }
    const scope = assertBookingScope(caller, existing);
    if (!scope.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 403, reason: scope.reason };
    }

    const b = existing as unknown as BookingRecord;
    if (b.status !== 'Pending Allocation' && b.status !== 'Request Submitted') {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: `Booking is in status "${b.status}" and does not require 3-day confirmation.`,
      };
    }

    // Revalidate 3-day window unless this is an explicit demo booking override
    const visitMs = Date.parse(`${b.visitDate}T00:00:00Z`);
    const todayMs = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
    const daysUntilVisit = Math.ceil((visitMs - todayMs) / (1000 * 60 * 60 * 24));
    const allowDemoOverride = body.demoOverride === true && (b.isDemo === true || caller.role === 'mainAdmin');
    if (daysUntilVisit > 3 && !allowDemoOverride) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: `3-day advance confirmation policy: visit date ${b.visitDate} is ${daysUntilVisit} days away. Final confirmation runs 3 days before visit date.`,
      };
    }

    // Revalidate Ghat safety status
    const ghatRes = await firestoreRestBatchGet(
      [`ghats/${b.ghatId}`],
      tx.transaction,
      caller.idToken
    );
    const liveGhat = ghatRes.ok ? ghatRes.docs.get(`ghats/${b.ghatId}`) : null;
    if (
      liveGhat &&
      (liveGhat.bookingsSuspended === true ||
        liveGhat.status === 'Closed' ||
        liveGhat.status === 'Restricted' ||
        liveGhat.status === 'Safety Alert')
    ) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: `Ghat ${b.ghatName} is currently ${String(liveGhat.status)} / suspended. Reallocate before confirming.`,
      };
    }

    const { qrToken, qrNonce } = createSignedQrToken(bookingId);
    const nowIso = new Date().toISOString();
    const prevHistory = Array.isArray(b.statusHistory) ? b.statusHistory.slice(-23) : [];
    const newHistory = [
      ...prevHistory,
      {
        status: 'Ready for Arrival' as BookingStatus,
        timestampIso: nowIso,
        note: allowDemoOverride
          ? 'Demo confirmation revalidation complete; signed QR pass issued.'
          : '3-day advance capacity & safety revalidation complete; signed QR pass issued.',
        actorRole: caller.role,
      },
    ];

    const writes: RestWriteSpec[] = [
      {
        path: bookingPath,
        mode: 'update',
        data: {
          status: 'Ready for Arrival',
          confirmationState: allowDemoOverride ? 'demo_accelerated' : 'confirmed',
          qrToken,
          qrNonce,
          statusHistory: newHistory,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
    ];

    const trackerPath = getTrackerPathFromBooking(existing);
    if (trackerPath) {
      writes.push({
        path: trackerPath,
        mode: 'update',
        data: {
          status: 'Ready for Arrival',
          confirmationState: allowDemoOverride ? 'demo_accelerated' : 'confirmed',
          qrToken,
          statusHistory: newHistory,
          nextSteps: `Confirmed! Report to ${b.reportingLocation} during ${b.arrivalWindow} with your signed QR pass.`,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      });
    }

    const confirmEvt = createBookingEventSpec({
      bookingId,
      actionType: 'BOOKING_CONFIRMED',
      previousState: b.status,
      newState: 'Ready for Arrival',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      ghatId: b.ghatId,
      zoneId: b.zoneId,
      reason: allowDemoOverride
        ? 'Demo accelerated confirmation after Ghat revalidation.'
        : '3-day advance policy confirmation after server-side capacity & safety revalidation.',
      sourceChannel: caller.role,
      resourceRefs: `slot:${b.slotKey}`,
    });
    const qrEvt = createBookingEventSpec({
      bookingId,
      actionType: 'QR_GENERATED',
      previousState: 'no_qr',
      newState: 'signed_qr_v2_issued',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      ghatId: b.ghatId,
      zoneId: b.zoneId,
      reason: 'Server-signed HMAC QR pass generated and bound to booking nonce.',
      sourceChannel: caller.role,
      resourceRefs: `booking:${bookingId}`,
    });
    writes.push(confirmEvt.spec, qrEvt.spec);

    const commit = await firestoreRestCommit(writes, caller.idToken, tx.transaction);
    if (!commit.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 500, reason: `Confirmation failed: ${commit.error}` };
    }

    return { ok: true, httpStatus: 200, qrToken };
  } catch (err) {
    await firestoreRestRollback(tx.transaction, caller.idToken);
    return {
      ok: false,
      httpStatus: 500,
      reason: err instanceof Error ? err.message : 'Confirmation error.',
    };
  }
}

// =========================================================================
// 7. TRANSACTIONAL WHEELCHAIR CUSTODY STATE MACHINE (Stage 3H)
// =========================================================================
const VALID_WC_STATUSES: WheelchairAssetStatus[] = [
  'Available',
  'Reserved',
  'Issued',
  'Returned',
  'Inspection',
  'Damaged',
  'Missing',
  'Needs Cleaning',
  'Under Maintenance',
];

export async function updateWheelchairCustodyOnServer(
  rawAssetId: string,
  rawBody: unknown,
  authHeader?: string
): Promise<{ ok: boolean; httpStatus: number; reason?: string }> {
  const auth = await verifyStaffBearerToken(authHeader, [
    'helpdesk',
    'zoneCoordinator',
    'mainAdmin',
  ]);
  if (!auth.ok) {
    return { ok: false, httpStatus: auth.httpStatus, reason: auth.reason };
  }
  const caller = auth.staff;
  const assetId = sanitizeId(rawAssetId, 64);
  if (!assetId) {
    return { ok: false, httpStatus: 400, reason: 'Invalid wheelchair assetId.' };
  }
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    nextStatus?: string;
    bookingId?: string;
    notes?: string;
  };
  const nextStatus = body.nextStatus as WheelchairAssetStatus;
  if (!VALID_WC_STATUSES.includes(nextStatus)) {
    return { ok: false, httpStatus: 400, reason: `Invalid wheelchair status "${String(body.nextStatus)}".` };
  }
  const requestedBookingId = sanitizeId(body.bookingId, 64);
  const notes = sanitizeText(body.notes, 300);

  const wcPath = `wheelchairs/${assetId}`;
  const tx = await firestoreRestBeginTransaction(caller.idToken);
  if (!tx.ok) {
    return { ok: false, httpStatus: 500, reason: tx.error };
  }

  try {
    const wcBatch = await firestoreRestBatchGet([wcPath], tx.transaction, caller.idToken);
    if (!wcBatch.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: wcBatch.status === 403 ? 403 : 500, reason: wcBatch.error };
    }
    const wc = wcBatch.docs.get(wcPath);
    if (!wc) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 404, reason: `Wheelchair ${assetId} not found.` };
    }

    // Scope check
    if (caller.role === 'helpdesk' && String(wc.ghatId || '') !== caller.assignedGhatId) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 403, reason: 'Wheelchair belongs to another Ghat.' };
    }
    if (caller.role === 'zoneCoordinator' && String(wc.zoneId || '') !== caller.assignedZoneId) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 403, reason: 'Wheelchair belongs to another Zone.' };
    }

    const prevStatus = String(wc.status || 'Available') as WheelchairAssetStatus;
    const prevBookingId = sanitizeId(wc.currentBookingId, 64);

    // SAFETY RULE: Never automatically mark Damaged or Missing wheelchair directly as Available!
    // Must pass through Inspection or Under Maintenance first.
    if ((prevStatus === 'Damaged' || prevStatus === 'Missing') && nextStatus === 'Available') {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: `Safety rule: A "${prevStatus}" wheelchair cannot jump directly to Available. Move it to Inspection or Under Maintenance first.`,
      };
    }

    if ((nextStatus === 'Reserved' || nextStatus === 'Issued') && prevStatus !== 'Available' && prevStatus !== 'Reserved') {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: `Cannot ${nextStatus.toLowerCase()} wheelchair currently in "${prevStatus}" state.`,
      };
    }

    const linkedBookingId =
      nextStatus === 'Reserved' || nextStatus === 'Issued'
        ? requestedBookingId || prevBookingId
        : nextStatus === 'Returned'
          ? prevBookingId || requestedBookingId
          : '';

    if ((nextStatus === 'Reserved' || nextStatus === 'Issued') && !linkedBookingId) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 400,
        reason: `A valid Booking ID is required to mark a wheelchair as ${nextStatus}.`,
      };
    }

    let linkedBooking: Record<string, unknown> | null = null;
    let linkedTask: Record<string, unknown> | null = null;
    if (linkedBookingId) {
      const bBatch = await firestoreRestBatchGet(
        [`bookings/${linkedBookingId}`, `volunteerTasks/TASK-${linkedBookingId}`],
        tx.transaction,
        caller.idToken
      );
      if (bBatch.ok) {
        linkedBooking = bBatch.docs.get(`bookings/${linkedBookingId}`) || null;
        linkedTask = bBatch.docs.get(`volunteerTasks/TASK-${linkedBookingId}`) || null;
      }
      if (!linkedBooking) {
        await firestoreRestRollback(tx.transaction, caller.idToken);
        return {
          ok: false,
          httpStatus: 404,
          reason: `Linked booking ${linkedBookingId} not found.`,
        };
      }
      // Prevent double release when returning
      if (nextStatus === 'Returned' && String(linkedBooking.wheelchairStatus || '') === 'Returned') {
        await firestoreRestRollback(tx.transaction, caller.idToken);
        return {
          ok: false,
          httpStatus: 409,
          reason: 'Wheelchair return already recorded for this booking.',
        };
      }
    }

    const nowIso = new Date().toISOString();
    const wcUpdate: Record<string, unknown> = {
      status: nextStatus,
      currentBookingId:
        nextStatus === 'Reserved' || nextStatus === 'Issued' ? linkedBookingId : '',
      responsibleStaffUid: caller.uid,
      responsibleStaffName: caller.displayName.slice(0, 120),
      notes,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    if (nextStatus === 'Issued') wcUpdate.lastIssuedAt = nowIso;
    if (nextStatus === 'Returned') wcUpdate.lastReturnedAt = nowIso;

    const writes: RestWriteSpec[] = [
      { path: wcPath, mode: 'update', data: wcUpdate },
    ];

    if (linkedBooking && linkedBookingId) {
      let bookingWcStatus: BookingWheelchairStatus | null = null;
      if (nextStatus === 'Reserved') bookingWcStatus = 'Reserved';
      else if (nextStatus === 'Issued') bookingWcStatus = 'Issued';
      else if (nextStatus === 'Returned') bookingWcStatus = 'Returned';

      if (bookingWcStatus) {
        writes.push({
          path: `bookings/${linkedBookingId}`,
          mode: 'update',
          data: {
            wheelchairStatus: bookingWcStatus,
            wheelchairAssetId: assetId,
            updatedAt: SERVER_TIMESTAMP_SENTINEL,
          },
        });
        const trackerPath = getTrackerPathFromBooking(linkedBooking);
        if (trackerPath) {
          writes.push({
            path: trackerPath,
            mode: 'update',
            data: {
              wheelchairStatus: bookingWcStatus,
              wheelchairAssetId: assetId,
              updatedAt: SERVER_TIMESTAMP_SENTINEL,
            },
          });
        }
        if (linkedTask) {
          writes.push({
            path: `volunteerTasks/TASK-${linkedBookingId}`,
            mode: 'update',
            data: {
              wheelchairStatus: bookingWcStatus,
              wheelchairAssetId: assetId,
              updatedAt: SERVER_TIMESTAMP_SENTINEL,
            },
          });
        }
      }
    }

    const actionType: BookingEventActionType =
      nextStatus === 'Reserved'
        ? 'WHEELCHAIR_RESERVED'
        : nextStatus === 'Issued'
          ? 'WHEELCHAIR_ISSUED'
          : nextStatus === 'Returned'
            ? 'WHEELCHAIR_RETURNED'
            : nextStatus === 'Inspection' || nextStatus === 'Available'
              ? 'WHEELCHAIR_INSPECTED'
              : 'WHEELCHAIR_DAMAGED_OR_MISSING';

    const evt = createBookingEventSpec({
      bookingId: linkedBookingId || prevBookingId || 'WHEELCHAIR-FLEET',
      actionType,
      previousState: prevStatus,
      newState: nextStatus,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      ghatId: String(wc.ghatId || caller.assignedGhatId || 'global'),
      zoneId: String(wc.zoneId || caller.assignedZoneId || 'global'),
      reason:
        notes ||
        `Wheelchair ${assetId} transitioned from ${prevStatus} to ${nextStatus}`,
      sourceChannel: caller.role === 'helpdesk' ? 'helpdesk' : caller.role,
      resourceRefs: `wheelchair:${assetId}${linkedBookingId ? `|booking:${linkedBookingId}` : ''}`,
    });
    writes.push(evt.spec);

    const commit = await firestoreRestCommit(writes, caller.idToken, tx.transaction);
    if (!commit.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: commit.status === 403 ? 403 : 500,
        reason: `Wheelchair custody update failed: ${commit.error}`,
      };
    }
    return { ok: true, httpStatus: 200 };
  } catch (err) {
    await firestoreRestRollback(tx.transaction, caller.idToken);
    return {
      ok: false,
      httpStatus: 500,
      reason: err instanceof Error ? err.message : 'Wheelchair custody error.',
    };
  }
}

// =========================================================================
// 8. SCOPED IMMUTABLE BOOKING EVENTS QUERY (Stage 2 Audit UI)
// =========================================================================
export async function fetchBookingEventsOnServer(
  rawBody: unknown,
  authHeader?: string
): Promise<{
  ok: boolean;
  httpStatus: number;
  events?: BookingEventRecord[];
  reason?: string;
}> {
  const auth = await verifyStaffBearerToken(authHeader, [
    'helpdesk',
    'zoneCoordinator',
    'mainAdmin',
  ]);
  if (!auth.ok) {
    return { ok: false, httpStatus: auth.httpStatus, reason: auth.reason };
  }
  const caller = auth.staff;
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    bookingId?: string;
    ghatId?: string;
    actionType?: string;
    actorUid?: string;
    date?: string;
    limit?: number;
  };

  const bookingId = sanitizeId(body.bookingId, 64);
  const ghatFilter = sanitizeId(body.ghatId, 64);
  const actionFilter = sanitizeId(body.actionType, 64);
  const actorFilter = sanitizeId(body.actorUid, 128);
  const dateFilter = sanitizeText(body.date, 20);

  // Enforce strict role scoping at Firestore query level
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: 'bookingEvents' }],
    limit: Math.min(250, Math.max(20, Number(body.limit) || 150)),
  };

  if (caller.role === 'helpdesk') {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: 'ghatId' },
        op: 'EQUAL',
        value: { stringValue: caller.assignedGhatId },
      },
    };
  } else if (caller.role === 'zoneCoordinator') {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: 'zoneId' },
        op: 'EQUAL',
        value: { stringValue: caller.assignedZoneId },
      },
    };
  } else if (bookingId) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: 'bookingId' },
        op: 'EQUAL',
        value: { stringValue: bookingId },
      },
    };
  } else if (ghatFilter) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: 'ghatId' },
        op: 'EQUAL',
        value: { stringValue: ghatFilter },
      },
    };
  } else {
    structuredQuery.orderBy = [
      { field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' },
    ];
  }

  const queryRes = await firestoreRestRunQuery(structuredQuery, caller.idToken);
  if (!queryRes.ok) {
    return {
      ok: false,
      httpStatus: queryRes.status === 403 ? 403 : 500,
      reason: `Audit query failed: ${queryRes.error}`,
    };
  }

  let events = queryRes.docs.map((d) => d.data as unknown as BookingEventRecord);
  if (bookingId) {
    events = events.filter((e) =>
      e.bookingId.toLowerCase().includes(bookingId.toLowerCase())
    );
  }
  if (ghatFilter) {
    events = events.filter((e) => e.ghatId === ghatFilter);
  }
  if (actionFilter) {
    events = events.filter((e) => e.actionType === actionFilter);
  }
  if (actorFilter) {
    events = events.filter(
      (e) =>
        e.actorUid === actorFilter ||
        e.actorName.toLowerCase().includes(actorFilter.toLowerCase())
    );
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
    events = events.filter((e) =>
      String(e.createdAt || '').startsWith(dateFilter)
    );
  }

  // Chronological newest-first sort (or oldest-first when viewing a single booking timeline)
  events.sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );

  return { ok: true, httpStatus: 200, events };
}
