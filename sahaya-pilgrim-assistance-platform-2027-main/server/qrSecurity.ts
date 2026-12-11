import crypto from 'node:crypto';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const QR_PREFIX_V2 = 'SAHAYA2';

function getSigningSecret(): string {
  const envSecret = process.env.QR_SIGNING_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  // Deterministic project-bound server fallback for preview environments where QR_SIGNING_SECRET is not yet set
  return crypto
    .createHash('sha256')
    .update(
      `${firebaseConfig.projectId}:${firebaseConfig.firestoreDatabaseId}:sahaya-qr-v2-signing-key`
    )
    .digest('hex');
}

function computeSignature(bookingId: string, nonce: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${QR_PREFIX_V2}.${bookingId}.${nonce}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Generates an opaque, server-signed QR verification token bound strictly to
 * bookingId + per-booking nonce. Contains ZERO PII, ZERO PIN, and ZERO trusted
 * Ghat/date/window claims (all operational details are loaded from Firestore on scan).
 */
export function createSignedQrToken(bookingId: string): {
  qrToken: string;
  qrNonce: string;
} {
  const qrNonce = crypto.randomBytes(8).toString('hex');
  const sig = computeSignature(bookingId, qrNonce);
  return {
    qrToken: `${QR_PREFIX_V2}.${bookingId}.${qrNonce}.${sig}`,
    qrNonce,
  };
}

export type ParsedQrToken =
  | {
      kind: 'signed_v2';
      bookingId: string;
      nonce: string;
      signatureValid: boolean;
    }
  | {
      kind: 'legacy_v1';
      bookingId: string;
    }
  | {
      kind: 'booking_id_only';
      bookingId: string;
    }
  | {
      kind: 'invalid';
      reason: string;
    };

/**
 * Parses and cryptographically verifies a scanned QR payload or manual reference.
 * Never trusts Ghat, date, or arrival window fields embedded in legacy QR strings.
 */
export function parseAndVerifyQrPayload(rawInput: string): ParsedQrToken {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed || trimmed.length > 300) {
    return { kind: 'invalid', reason: 'Empty or oversized QR payload.' };
  }

  // Signed v2 token: SAHAYA2.<bookingId>.<nonce>.<sig>
  if (trimmed.startsWith(`${QR_PREFIX_V2}.`)) {
    const parts = trimmed.split('.');
    if (parts.length !== 4) {
      return { kind: 'invalid', reason: 'Malformed signed QR token structure.' };
    }
    const [, bookingId, nonce, providedSig] = parts;
    if (
      !/^[A-Za-z0-9_-]{6,64}$/.test(bookingId) ||
      !/^[a-f0-9]{16}$/i.test(nonce) ||
      !/^[a-f0-9]{32}$/i.test(providedSig)
    ) {
      return { kind: 'invalid', reason: 'Corrupted QR token fields.' };
    }
    const expectedSig = computeSignature(bookingId, nonce);
    const a = Buffer.from(providedSig.toLowerCase(), 'utf8');
    const b = Buffer.from(expectedSig.toLowerCase(), 'utf8');
    const signatureValid = a.length === b.length && crypto.timingSafeEqual(a, b);
    return {
      kind: 'signed_v2',
      bookingId,
      nonce,
      signatureValid,
    };
  }

  // Controlled backward-compatible legacy format: SAHAYA|<bookingId>|...
  // Note: Any ghatId/date/window embedded in legacy QR strings is intentionally IGNORED.
  if (trimmed.startsWith('SAHAYA|')) {
    const parts = trimmed.split('|');
    const bookingId = (parts[1] || '').trim();
    if (!/^SHY-[A-Za-z0-9_-]{4,50}$/.test(bookingId)) {
      return { kind: 'invalid', reason: 'Invalid legacy SAHAYA QR booking reference.' };
    }
    return { kind: 'legacy_v1', bookingId };
  }

  // Plain manual Booking ID entry (e.g., SHY-2027-123456)
  if (/^SHY-[A-Za-z0-9_-]{4,50}$/i.test(trimmed)) {
    return { kind: 'booking_id_only', bookingId: trimmed.toUpperCase() };
  }

  return {
    kind: 'invalid',
    reason: 'Unrecognized QR format. Expected a valid SAHAYA pass or Booking ID.',
  };
}
