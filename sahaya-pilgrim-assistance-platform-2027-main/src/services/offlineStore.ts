import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { OfflineBookingDraft } from '../types/sahaya';

interface SahayaOfflineDB extends DBSchema {
  pending_registrations: {
    key: string;
    value: OfflineBookingDraft;
    indexes: { 'by-status': string; 'by-station': string };
  };
  station_meta: {
    key: string;
    value: {
      stationId: string;
      quotaLimit: number;
      registeredCount: number;
      updatedAtIso: string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<SahayaOfflineDB>> | null = null;

function getOfflineDb() {
  if (!dbPromise) {
    dbPromise = openDB<SahayaOfflineDB>('sahaya_offline_db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('pending_registrations')) {
          const store = db.createObjectStore('pending_registrations', {
            keyPath: 'offlineRequestId',
          });
          store.createIndex('by-status', 'syncStatus');
          store.createIndex('by-station', 'stationId');
        }
        if (!db.objectStoreNames.contains('station_meta')) {
          db.createObjectStore('station_meta', { keyPath: 'stationId' });
        }
      },
    });
  }
  return dbPromise;
}

export function generateOfflineRequestId(stationId: string): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const stamp = Date.now().toString(36).toUpperCase();
  return `OFF-${stationId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}-${stamp}-${rand}`;
}

export async function getAllOfflineDrafts(): Promise<OfflineBookingDraft[]> {
  const db = await getOfflineDb();
  const items = await db.getAll('pending_registrations');
  return items.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
}

export async function getPendingOfflineCountForStation(stationId: string): Promise<number> {
  const db = await getOfflineDb();
  const all = await db.getAllFromIndex('pending_registrations', 'by-station', stationId);
  return all.filter((d) => d.syncStatus === 'pending' || d.syncStatus === 'syncing').length;
}

export async function enqueueOfflineDraft(
  draft: OfflineBookingDraft,
  stationQuotaLimit: number
): Promise<{ ok: boolean; error?: string }> {
  const db = await getOfflineDb();
  const pendingForStation = await getPendingOfflineCountForStation(draft.stationId);
  if (pendingForStation >= stationQuotaLimit) {
    return {
      ok: false,
      error: `Offline station quota reached (${pendingForStation}/${stationQuotaLimit} pending records for ${draft.stationId}). Synchronise pending records before registering more offline pilgrims.`,
    };
  }

  await db.put('pending_registrations', draft);
  await db.put('station_meta', {
    stationId: draft.stationId,
    quotaLimit: stationQuotaLimit,
    registeredCount: pendingForStation + 1,
    updatedAtIso: new Date().toISOString(),
  });
  return { ok: true };
}

export async function updateOfflineDraft(draft: OfflineBookingDraft): Promise<void> {
  const db = await getOfflineDb();
  await db.put('pending_registrations', draft);
}

export async function removeOfflineDraft(offlineRequestId: string): Promise<void> {
  const db = await getOfflineDb();
  await db.delete('pending_registrations', offlineRequestId);
}
