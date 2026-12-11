import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../firebase';
import {
  DEFAULT_EVENT_SETTINGS,
  DEFAULT_GHATS,
  DEFAULT_SAFETY_ADVISORIES,
} from '../data/defaultData';
import { TRANSLATIONS, type TranslationBundle } from '../i18n/translations';
import {
  createCentralBooking,
  emailToDirectoryKey,
  fetchPublicGhatsAndSettings,
} from '../services/bookingEngine';
import {
  getAllOfflineDrafts,
  updateOfflineDraft,
} from '../services/offlineStore';
import type {
  EventSettings,
  Ghat,
  LanguageCode,
  OfflineBookingDraft,
  SafetyAdvisory,
  StaffDirectoryInvite,
  StaffRole,
  StaffUserProfile,
} from '../types/sahaya';

interface SahayaContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: TranslationBundle;
  user: User | null;
  authReady: boolean;
  staffProfile: StaffUserProfile | null;
  effectiveRole: StaffRole;
  isMainAdmin: boolean;
  signInStaff: () => Promise<void>;
  signOutStaff: () => Promise<void>;
  ghats: Ghat[];
  advisories: SafetyAdvisory[];
  eventSettings: EventSettings;
  isFirestoreSeeded: boolean;
  refreshPublicData: () => Promise<void>;
  isOnline: boolean;
  offlineDrafts: OfflineBookingDraft[];
  refreshOfflineDrafts: () => Promise<void>;
  syncOfflineQueue: () => Promise<{ synced: number; conflicts: number; failed: number }>;
  isSyncingOffline: boolean;
  firestoreWarning: string | null;
}

const SahayaContext = createContext<SahayaContextValue | null>(null);

export const SahayaProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [staffProfile, setStaffProfile] = useState<StaffUserProfile | null>(null);
  const [ghats, setGhats] = useState<Ghat[]>(DEFAULT_GHATS);
  const [advisories, setAdvisories] = useState<SafetyAdvisory[]>(
    DEFAULT_SAFETY_ADVISORIES
  );
  const [eventSettings, setEventSettings] = useState<EventSettings>(
    DEFAULT_EVENT_SETTINGS
  );
  const [isFirestoreSeeded, setIsFirestoreSeeded] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineBookingDraft[]>([]);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [firestoreWarning, setFirestoreWarning] = useState<string | null>(null);

  const refreshPublicData = useCallback(async () => {
    const res = await fetchPublicGhatsAndSettings();
    setGhats(res.ghats);
    setAdvisories(res.advisories);
    setEventSettings(res.settings);
    setIsFirestoreSeeded(res.isFromFirestore);
  }, []);

  const refreshOfflineDrafts = useCallback(async () => {
    try {
      const drafts = await getAllOfflineDrafts();
      setOfflineDrafts(drafts);
    } catch {
      // IndexedDB unavailable in restricted environments
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection().then((res) => {
      if (!res.ok && res.error) {
        setFirestoreWarning(res.error);
      }
    });
    refreshPublicData();
    refreshOfflineDrafts();
  }, [refreshPublicData, refreshOfflineDrafts]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setStaffProfile(null);
        setAuthReady(true);
        return;
      }

      const isBootstrappedAdmin =
        firebaseUser.email?.toLowerCase() ===
          BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
        firebaseUser.emailVerified;

      try {
        const ref = doc(db, 'staffUsers', firebaseUser.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const existing = snap.data() as StaffUserProfile;
          // Preserve all legitimate SAHAYA roles including restored zoneCoordinator accounts
          const sanitizedRole: StaffRole =
            existing.role === 'helpdesk' ||
            existing.role === 'zoneCoordinator' ||
            existing.role === 'volunteer' ||
            existing.role === 'mainAdmin'
              ? existing.role
              : 'unassigned';
          if (isBootstrappedAdmin && sanitizedRole !== 'mainAdmin') {
            const promoted: StaffUserProfile = {
              ...existing,
              role: 'mainAdmin',
              active: true,
            };
            await setDoc(
              ref,
              { ...promoted, updatedAt: serverTimestamp() },
              { merge: true }
            );
            setStaffProfile(promoted);
          } else {
            setStaffProfile({ ...existing, role: sanitizedRole });
          }
        } else {
          // Check if Main Admin pre-provisioned this verified email in staffDirectory
          let provisionedRole: StaffRole = isBootstrappedAdmin
            ? 'mainAdmin'
            : 'unassigned';
          let provisionedActive = isBootstrappedAdmin;
          // Unassigned self-registrations must keep empty zone/ghat strings to comply with Firestore security rules
          let assignedZoneId = isBootstrappedAdmin ? 'zone-rajamahendravaram' : '';
          let assignedGhatId = isBootstrappedAdmin ? 'ghat-pushkar' : '';
          let skills = '';
          let createdBy = firebaseUser.uid;

          if (!isBootstrappedAdmin && firebaseUser.email && firebaseUser.emailVerified) {
            try {
              const dirKey = emailToDirectoryKey(firebaseUser.email);
              const dirSnap = await getDoc(doc(db, 'staffDirectory', dirKey));
              if (dirSnap.exists()) {
                const invite = dirSnap.data() as StaffDirectoryInvite;
                if (
                  invite.active &&
                  invite.email.toLowerCase() === firebaseUser.email.toLowerCase()
                ) {
                  provisionedRole = invite.role;
                  provisionedActive = true;
                  assignedZoneId = invite.assignedZoneId || '';
                  assignedGhatId = invite.assignedGhatId || '';
                  skills = invite.skills || '';
                  createdBy = invite.updatedBy || invite.createdBy || firebaseUser.uid;
                }
              }
            } catch {
              // No directory invite exists; keep unassigned
            }
          }

          const newProfile: StaffUserProfile = {
            uid: firebaseUser.uid,
            email: (firebaseUser.email || '').slice(0, 160),
            displayName: (
              firebaseUser.displayName ||
              firebaseUser.email?.split('@')[0] ||
              'Staff Member'
            ).slice(0, 120),
            role: provisionedRole,
            active: provisionedActive,
            assignedZoneId,
            assignedGhatId,
            skills,
            availability: 'Available',
            createdBy,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(ref, newProfile);
          setStaffProfile(newProfile);
        }
      } catch (error) {
        console.error('Staff profile fetch error:', error);
        if (isBootstrappedAdmin) {
          setStaffProfile({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            displayName: firebaseUser.displayName || 'Main Admin',
            role: 'mainAdmin',
            active: true,
            assignedZoneId: 'zone-rajamahendravaram',
            assignedGhatId: 'ghat-pushkar',
            availability: 'Available',
          });
        }
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    if (!navigator.onLine) {
      return { synced: 0, conflicts: 0, failed: 0 };
    }
    setIsSyncingOffline(true);
    let synced = 0;
    let conflicts = 0;
    let failed = 0;
    try {
      const drafts = await getAllOfflineDrafts();
      const pending = drafts.filter(
        (d) => d.syncStatus === 'pending' || d.syncStatus === 'failed'
      );
      for (const draft of pending) {
        await updateOfflineDraft({ ...draft, syncStatus: 'syncing' });
        try {
          const result = await createCentralBooking(
            {
              ...draft.payload,
              bookingType: 'offline_sync',
              channel: 'offline_station',
              idempotencyKey: draft.offlineRequestId,
              offlineRequestId: draft.offlineRequestId,
              offlineStationId: draft.stationId,
              allowWaitlist: true,
            },
            ghats,
            eventSettings,
            staffProfile
              ? {
                  uid: staffProfile.uid,
                  name: staffProfile.displayName,
                  role: staffProfile.role,
                }
              : undefined
          );
          if (result.ok && result.booking) {
            synced += 1;
            await updateOfflineDraft({
              ...draft,
              syncStatus: 'synced',
              syncedBookingId: result.booking.bookingId,
              syncedBookingPin: result.booking.bookingPin,
              syncedStatus: result.booking.status,
              syncedGhatName: result.booking.ghatName,
              syncedArrivalWindow: result.booking.arrivalWindow,
              lastError: undefined,
            });
          } else if (result.duplicateFound || result.ghatSuspended) {
            conflicts += 1;
            await updateOfflineDraft({
              ...draft,
              syncStatus: 'conflict',
              retryCount: draft.retryCount + 1,
              lastError: result.reason || 'Conflict during server validation.',
            });
          } else {
            failed += 1;
            await updateOfflineDraft({
              ...draft,
              syncStatus: 'failed',
              retryCount: draft.retryCount + 1,
              lastError: result.reason || 'Server capacity check failed.',
            });
          }
        } catch (err) {
          failed += 1;
          await updateOfflineDraft({
            ...draft,
            syncStatus: 'failed',
            retryCount: draft.retryCount + 1,
            lastError: err instanceof Error ? err.message : 'Sync failed',
          });
        }
      }
      await refreshOfflineDrafts();
    } finally {
      setIsSyncingOffline(false);
    }
    return { synced, conflicts, failed };
  }, [ghats, eventSettings, staffProfile, refreshOfflineDrafts]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineQueue]);

  const signInStaff = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'auth/google-popup');
    }
  }, []);

  const signOutStaff = useCallback(async () => {
    await signOut(auth);
    setStaffProfile(null);
  }, []);

  const isMainAdmin = useMemo(() => {
    if (!user) return false;
    if (
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
      user.emailVerified
    ) {
      return true;
    }
    return staffProfile?.role === 'mainAdmin' && staffProfile.active;
  }, [user, staffProfile]);

  const effectiveRole: StaffRole = useMemo(() => {
    if (isMainAdmin) return 'mainAdmin';
    if (staffProfile?.active) return staffProfile.role;
    return 'unassigned';
  }, [isMainAdmin, staffProfile]);

  const value: SahayaContextValue = {
    language,
    setLanguage,
    t: TRANSLATIONS[language],
    user,
    authReady,
    staffProfile,
    effectiveRole,
    isMainAdmin,
    signInStaff,
    signOutStaff,
    ghats,
    advisories,
    eventSettings,
    isFirestoreSeeded,
    refreshPublicData,
    isOnline,
    offlineDrafts,
    refreshOfflineDrafts,
    syncOfflineQueue,
    isSyncingOffline,
    firestoreWarning,
  };

  return (
    <SahayaContext.Provider value={value}>{children}</SahayaContext.Provider>
  );
};

export function useSahaya(): SahayaContextValue {
  const ctx = useContext(SahayaContext);
  if (!ctx) {
    throw new Error('useSahaya must be used inside SahayaProvider');
  }
  return ctx;
}
