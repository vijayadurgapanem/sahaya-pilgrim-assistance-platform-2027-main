import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import type { StaffRole } from '../src/types/sahaya';

const ADMIN_APP_NAME = 'sahaya-token-verifier';
const BOOTSTRAPPED_ADMIN_EMAIL = 'vijayadurgapanem76@gmail.com';

// Initialize Firebase Admin SDK strictly for cryptographic ID token verification (requires no IAM).
const adminApp = getApps().some((a) => a.name === ADMIN_APP_NAME)
  ? getApp(ADMIN_APP_NAME)
  : initializeApp({ projectId: firebaseConfig.projectId }, ADMIN_APP_NAME);

const adminAuth = getAuth(adminApp);

const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
const DOC_PATH_PREFIX = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;

export interface VerifiedStaffCaller {
  uid: string;
  email: string;
  displayName: string;
  role: Exclude<StaffRole, 'unassigned'>;
  active: true;
  assignedZoneId: string;
  assignedGhatId: string;
  idToken: string;
}

export type StaffAuthResult =
  | { ok: true; staff: VerifiedStaffCaller }
  | { ok: false; httpStatus: 401 | 403; reason: string };

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1].trim() : null;
}

export function fullDocName(relativePath: string): string {
  return `${DOC_PATH_PREFIX}/${relativePath.replace(/^\/+/, '')}`;
}

// Firestore REST v1 Value Encoding / Decoding
export type FirestoreRestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreRestValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreRestValue> } };

export const SERVER_TIMESTAMP_SENTINEL = { __sahayaServerTimestamp: true } as const;

export function toFirestoreValue(val: unknown): FirestoreRestValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (
        v &&
        typeof v === 'object' &&
        '__sahayaServerTimestamp' in (v as Record<string, unknown>)
      ) {
        continue;
      }
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function toFirestoreFields(
  obj: Record<string, unknown>
): {
  fields: Record<string, FirestoreRestValue>;
  serverTimestampFields: string[];
} {
  const fields: Record<string, FirestoreRestValue> = {};
  const serverTimestampFields: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (
      v &&
      typeof v === 'object' &&
      '__sahayaServerTimestamp' in (v as Record<string, unknown>)
    ) {
      serverTimestampFields.push(k);
      continue;
    }
    fields[k] = toFirestoreValue(v);
  }
  return { fields, serverTimestampFields };
}

export function fromFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map((v) => fromFirestoreValue(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function fromFirestoreDoc(docObj: {
  fields?: Record<string, FirestoreRestValue>;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(docObj.fields || {})) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

export interface RestWriteSpec {
  path: string;
  data: Record<string, unknown>;
  mode: 'create' | 'set' | 'update';
}

export function buildRestCommitWrites(specs: RestWriteSpec[]): unknown[] {
  const writes: unknown[] = [];
  for (const spec of specs) {
    const name = fullDocName(spec.path);
    const { fields, serverTimestampFields } = toFirestoreFields(spec.data);
    const fieldTransforms = serverTimestampFields.map((fieldPath) => ({
      fieldPath,
      setToServerValue: 'REQUEST_TIME',
    }));

    const writeObj: Record<string, unknown> = {
      update: {
        name,
        fields,
      },
    };

    if (spec.mode === 'update') {
      writeObj.updateMask = {
        fieldPaths: Object.keys(fields),
      };
      writeObj.currentDocument = { exists: true };
    } else if (spec.mode === 'create') {
      writeObj.currentDocument = { exists: false };
    }

    if (fieldTransforms.length > 0) {
      writeObj.updateTransforms = fieldTransforms;
    }

    writes.push(writeObj);
  }
  return writes;
}

export async function firestoreRestGetDoc(
  relativePath: string,
  idToken?: string
): Promise<{ exists: boolean; data?: Record<string, unknown>; status: number; error?: string }> {
  const url = `${FIRESTORE_BASE_URL}/${relativePath.replace(/^\/+/, '')}`;
  const headers: Record<string, string> = {};
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const resp = await fetch(url, { method: 'GET', headers });
  if (resp.status === 404) {
    return { exists: false, status: 404 };
  }
  if (!resp.ok) {
    const errText = await resp.text();
    return { exists: false, status: resp.status, error: errText };
  }
  const json = (await resp.json()) as { fields?: Record<string, FirestoreRestValue> };
  return { exists: true, data: fromFirestoreDoc(json), status: 200 };
}

export async function firestoreRestBeginTransaction(
  idToken: string
): Promise<{ ok: true; transaction: string } | { ok: false; status: number; error: string }> {
  const resp = await fetch(`${FIRESTORE_BASE_URL}:beginTransaction`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ options: { readWrite: {} } }),
  });
  if (!resp.ok) {
    return { ok: false, status: resp.status, error: await resp.text() };
  }
  const json = (await resp.json()) as { transaction: string };
  return { ok: true, transaction: json.transaction };
}

export async function firestoreRestBatchGet(
  relativePaths: string[],
  transaction: string,
  idToken: string
): Promise<
  | { ok: true; docs: Map<string, Record<string, unknown> | null> }
  | { ok: false; status: number; error: string }
> {
  const resp = await fetch(`${FIRESTORE_BASE_URL}:batchGet`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      documents: relativePaths.map((p) => fullDocName(p)),
      transaction,
    }),
  });
  if (!resp.ok) {
    return { ok: false, status: resp.status, error: await resp.text() };
  }
  const entries = (await resp.json()) as Array<{
    found?: { name: string; fields?: Record<string, FirestoreRestValue> };
    missing?: string;
  }>;
  const docs = new Map<string, Record<string, unknown> | null>();
  for (const item of entries) {
    if (item.found) {
      const rel = item.found.name.replace(`${DOC_PATH_PREFIX}/`, '');
      docs.set(rel, fromFirestoreDoc(item.found));
    } else if (item.missing) {
      const rel = item.missing.replace(`${DOC_PATH_PREFIX}/`, '');
      docs.set(rel, null);
    }
  }
  return { ok: true, docs };
}

export async function firestoreRestCommit(
  specs: RestWriteSpec[],
  idToken: string,
  transaction?: string
): Promise<{ ok: true } | { ok: false; status: number; error: string; conflict?: boolean }> {
  const body: Record<string, unknown> = {
    writes: buildRestCommitWrites(specs),
  };
  if (transaction) {
    body.transaction = transaction;
  }
  const resp = await fetch(`${FIRESTORE_BASE_URL}:commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    const isConflict =
      resp.status === 409 ||
      errText.includes('ABORTED') ||
      errText.includes('FAILED_PRECONDITION');
    return { ok: false, status: resp.status, error: errText, conflict: isConflict };
  }
  return { ok: true };
}

export async function firestoreRestRollback(
  transaction: string,
  idToken: string
): Promise<void> {
  try {
    await fetch(`${FIRESTORE_BASE_URL}:rollback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ transaction }),
    });
  } catch {
    // Best-effort rollback
  }
}

export async function firestoreRestRunQuery(
  structuredQuery: Record<string, unknown>,
  idToken: string
): Promise<
  | { ok: true; docs: Array<{ id: string; data: Record<string, unknown> }> }
  | { ok: false; status: number; error: string }
> {
  const resp = await fetch(`${FIRESTORE_BASE_URL}:runQuery`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ structuredQuery }),
  });
  if (!resp.ok) {
    return { ok: false, status: resp.status, error: await resp.text() };
  }
  const rows = (await resp.json()) as Array<{
    document?: { name: string; fields?: Record<string, FirestoreRestValue> };
  }>;
  const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const row of rows) {
    if (row.document && row.document.name) {
      const id = row.document.name.split('/').pop() || '';
      docs.push({ id, data: fromFirestoreDoc(row.document) });
    }
  }
  return { ok: true, docs };
}

/**
 * Verifies a Firebase ID token via Firebase Admin SDK (`verifyIdToken`) and resolves the
 * authoritative staff role, active status, and assigned Ghat/Zone directly from Firestore.
 * Never trusts client-supplied roles, UIDs, or assignments.
 */
export async function verifyStaffBearerToken(
  authHeader: string | undefined,
  allowedRoles: Array<Exclude<StaffRole, 'unassigned'>>
): Promise<StaffAuthResult> {
  const idToken = extractBearerToken(authHeader);
  if (!idToken) {
    return {
      ok: false,
      httpStatus: 401,
      reason: 'Authentication required. Please sign in with an authorised staff account.',
    };
  }

  let decoded: { uid: string; email?: string; email_verified?: boolean; name?: string };
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch {
    return {
      ok: false,
      httpStatus: 401,
      reason: 'Invalid or expired Firebase authentication token.',
    };
  }

  if (!decoded.email || decoded.email_verified !== true) {
    return {
      ok: false,
      httpStatus: 403,
      reason: 'Verified staff email is required for operational access.',
    };
  }

  const isBootstrappedAdmin =
    decoded.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  // Read authoritative staffUsers/{uid} document using the caller's verified token
  const staffRes = await firestoreRestGetDoc(`staffUsers/${decoded.uid}`, idToken);

  if (staffRes.exists && staffRes.data) {
    const d = staffRes.data;
    const active = d.active === true;
    const role = String(d.role || 'unassigned') as StaffRole;
    if (!active && !isBootstrappedAdmin) {
      return {
        ok: false,
        httpStatus: 403,
        reason: 'Your staff account is disabled. Contact Main Admin.',
      };
    }
    const effectiveRole: StaffRole =
      isBootstrappedAdmin ? 'mainAdmin' : role;
    if (
      effectiveRole === 'unassigned' ||
      !allowedRoles.includes(effectiveRole)
    ) {
      return {
        ok: false,
        httpStatus: 403,
        reason: `Role "${effectiveRole}" is not authorised for this operation.`,
      };
    }
    return {
      ok: true,
      staff: {
        uid: decoded.uid,
        email: decoded.email,
        displayName: String(d.displayName || decoded.name || decoded.email),
        role: effectiveRole,
        active: true,
        assignedZoneId: String(d.assignedZoneId || ''),
        assignedGhatId: String(d.assignedGhatId || ''),
        idToken,
      },
    };
  }

  if (isBootstrappedAdmin && allowedRoles.includes('mainAdmin')) {
    return {
      ok: true,
      staff: {
        uid: decoded.uid,
        email: decoded.email,
        displayName: String(decoded.name || 'Main Admin'),
        role: 'mainAdmin',
        active: true,
        assignedZoneId: 'zone-rajamahendravaram',
        assignedGhatId: 'ghat-pushkar',
        idToken,
      },
    };
  }

  return {
    ok: false,
    httpStatus: 403,
    reason: 'No active staff profile found for this account.',
  };
}
