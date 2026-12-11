export type LanguageCode = 'en' | 'te' | 'hi';

export type StaffRole =
  | 'unassigned'
  | 'helpdesk'
  | 'zoneCoordinator'
  | 'volunteer'
  | 'mainAdmin';

export type StaffAvailability = 'Available' | 'On Task' | 'On Break' | 'Off Duty';

export type GhatStatus =
  | 'Open'
  | 'Busy'
  | 'Restricted'
  | 'Closed'
  | 'Safety Alert';

export type SessionType = 'morning' | 'afternoon';

export type CompanionPreference = 'family_companion' | 'sahaya_volunteer';

export type BookingType = 'advance' | 'walk_in' | 'ivr' | 'offline_sync';

export type BookingChannel = 'web' | 'ivr' | 'helpdesk' | 'offline_station';

export type BookingStatus =
  | 'Request Submitted'
  | 'Pending Allocation'
  | 'Resources Verified'
  | 'Arrival Window Assigned'
  | 'Booking Confirmed'
  | 'Ready for Arrival'
  | 'Checked In'
  | 'Assistance In Progress'
  | 'Completed'
  | 'Waitlisted'
  | 'Pending Sync'
  | 'Rescheduling Required'
  | 'Cancelled'
  | 'No-Show'
  | 'Allocation Failed / Staff Review Required'
  // Legacy compatibility statuses for existing records
  | 'Confirmed'
  | 'In Service'
  | 'Rescheduled';

export interface StatusHistoryEntry {
  status: BookingStatus;
  timestampIso: string;
  note: string;
  actorRole?: string;
}

export type CheckinStatus =
  | 'Not Checked In'
  | 'Checked In'
  | 'Late Arrival'
  | 'Completed'
  | 'No-Show';

export type BookingWheelchairStatus =
  | 'Not Required'
  | 'Pending'
  | 'Reserved'
  | 'Issued'
  | 'Returned';

export type VolunteerTaskStatus =
  | 'Unassigned'
  | 'Assigned'
  | 'Accepted'
  | 'On the Way'
  | 'Arrived'
  | 'In Service'
  | 'Completed';

export type WheelchairAssetStatus =
  | 'Available'
  | 'Reserved'
  | 'Issued'
  | 'Returned'
  | 'Inspection'
  | 'Damaged'
  | 'Missing'
  | 'Needs Cleaning'
  | 'Under Maintenance';

export type IncidentSeverity = 'Low' | 'Medium' | 'High' | 'Critical';
export type IncidentStatus = 'Open' | 'Acknowledged' | 'In Progress' | 'Resolved';

export interface GhatFacilities {
  accessibleEntrances: boolean;
  ramps: boolean;
  handrails: boolean;
  nonSlipPathways: boolean;
  wheelchairFriendlyRoutes: boolean;
  accessibleToilets: boolean;
  restingWaitingAreas: boolean;
  drinkingWater: boolean;
  changingFacilities: boolean;
  wheelchairStations: boolean;
  medicalCentres: boolean;
  emergencyExits: boolean;
}

export interface GhatEmergencyInfo {
  medicalCentreLocation: string;
  helpDeskLocation: string;
  firstAidStationLocation: string;
  emergencyExitLocation: string;
  emergencyContactNotice: string;
}

export interface Ghat {
  ghatId: string;
  name: string;
  teluguName: string;
  hindiName: string;
  zoneId: string;
  zoneName: string;
  locationCity: string;
  reportingLocation: string;
  status: GhatStatus;
  bookingsSuspended: boolean;
  suspensionReason: string;
  approvedMaxCapacityPerWindow: number;
  advanceQuotaPerWindow: number;
  walkInQuotaPerWindow: number;
  wheelchairPoolSize: number;
  volunteerPoolSize: number;
  facilities: GhatFacilities;
  emergencyInfo: GhatEmergencyInfo;
  isSampleData: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface SafetyAdvisory {
  advisoryId: string;
  ghatId: string;
  ghatName: string;
  status: GhatStatus;
  waterLevelAdvisory: string;
  riverCurrentWarning: string;
  restrictedBathingAreas: string;
  crowdStatus: string;
  sourceAuthority: string;
  isSampleData: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface EventSettings {
  settingId: string;
  eventName: string;
  startDate: string;
  endDate: string;
  morningWindows: string[];
  afternoonWindows: string[];
  gracePeriodMinutes: number;
  offlineStationQuotaLimit: number;
  helplineNumber: string;
  helplineVerified: boolean;
  helplineAuthorityNote: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface SlotCapacity {
  slotKey: string;
  ghatId: string;
  visitDate: string;
  session: SessionType;
  windowIndex: number;
  arrivalWindow: string;
  approvedMaxCapacity: number;
  advanceQuota: number;
  advanceUsed: number;
  walkInQuota: number;
  walkInUsed: number;
  wheelchairPool: number;
  wheelchairReserved: number;
  volunteerPool: number;
  volunteerReserved: number;
  suspended: boolean;
  lastBookingId?: string;
  updatedAt?: unknown;
}

export type VerificationStatus = 'Unverified' | 'Verified' | 'Flagged';

export type VerificationMethod =
  | 'Verbal Confirmation'
  | 'Visual Mobility Assessment'
  | 'Companion Confirmation'
  | 'Existing Booking Reference'
  | 'Other';

export type ConfirmationPolicyState =
  | 'pending_3day_confirmation'
  | 'confirmed'
  | 'waitlisted'
  | 'staff_review'
  | 'same_day_walk_in'
  | 'demo_accelerated';

export type BookingEventActionType =
  | 'PUBLIC_BOOKING_CREATED'
  | 'IVR_BOOKING_CREATED'
  | 'AUTOMATIC_ALLOCATION'
  | 'WAITLISTED'
  | 'WAITLIST_PROMOTED'
  | 'BOOKING_CONFIRMED'
  | 'PILGRIM_DETAILS_COMPLETED'
  | 'IDENTITY_VERIFIED'
  | 'QR_GENERATED'
  | 'QR_VERIFICATION_ATTEMPT'
  | 'QR_VERIFICATION_REJECTED'
  | 'CHECK_IN_COMPLETED'
  | 'BOOKING_RESCHEDULED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_NO_SHOW'
  | 'VOLUNTEER_ASSIGNED'
  | 'VOLUNTEER_REASSIGNED'
  | 'VOLUNTEER_RELEASED'
  | 'VOLUNTEER_TASK_UPDATED'
  | 'VOLUNTEER_AVAILABILITY_CHANGED'
  | 'WHEELCHAIR_RESERVED'
  | 'WHEELCHAIR_ISSUED'
  | 'WHEELCHAIR_RETURNED'
  | 'WHEELCHAIR_INSPECTED'
  | 'WHEELCHAIR_DAMAGED_OR_MISSING'
  | 'INCIDENT_CREATED'
  | 'INCIDENT_ESCALATED'
  | 'INCIDENT_RESOLVED'
  | 'ASSISTANCE_STARTED'
  | 'ASSISTANCE_COMPLETED'
  | 'OFFLINE_REGISTERED'
  | 'OFFLINE_SYNCED'
  | 'ADMIN_CONFIG_UPDATED';

export interface BookingEventRecord {
  eventId: string;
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
  createdAt?: unknown;
}

export interface BookingRecord {
  bookingId: string;
  bookingPin: string;
  dedupeKey: string;
  idempotencyKey?: string;
  bookingType: BookingType;
  channel: BookingChannel;
  offlineRequestId?: string;
  offlineStationId?: string;
  pilgrimName: string;
  profileIncomplete?: boolean;
  mobile: string;
  age: number;
  preferredLanguage: LanguageCode;
  visitDate: string;
  session: SessionType;
  windowIndex: number;
  arrivalWindow: string;
  slotKey: string;
  preferredGhatId?: string;
  ghatId: string;
  ghatName: string;
  zoneId: string;
  reportingLocation: string;
  pilgrimsCount: number;
  capacityUnitsReserved?: number;
  capacityReleased?: boolean;
  mobilityRequirements: string;
  wheelchairRequired: boolean;
  companionPreference: CompanionPreference;
  companionName?: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactConsent: boolean;
  status: BookingStatus;
  confirmationState?: ConfirmationPolicyState;
  isDemo?: boolean;
  qrToken?: string;
  qrNonce?: string;
  qrUsedAt?: string;
  verificationStatus?: VerificationStatus;
  verificationMethod?: VerificationMethod;
  verifiedByUid?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  verificationNotes?: string;
  assistanceEligibilityConfirmed?: boolean;
  suspiciousFlag?: boolean;
  statusHistory: StatusHistoryEntry[];
  allocationReason: string;
  checkinStatus: CheckinStatus;
  wheelchairStatus: BookingWheelchairStatus;
  wheelchairAssetId?: string;
  assignedVolunteerUid?: string;
  assignedVolunteerName?: string;
  volunteerTaskStatus: VolunteerTaskStatus;
  priority: 'Standard' | 'High' | 'Urgent';
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

/**
 * Strictly sanitized Volunteer Task representation (Zero PII).
 * Contains only operational escort/assistance fields; never contains
 * pilgrim mobile numbers, emergency contacts, booking PINs, or full personal profiles.
 */
export interface VolunteerTaskRecord {
  taskId: string;
  bookingId: string;
  assignedVolunteerUid: string;
  assignedVolunteerName: string;
  assignedByUid: string;
  ghatId: string;
  ghatName: string;
  zoneId: string;
  reportingLocation: string;
  visitDate: string;
  session: SessionType;
  arrivalWindow: string;
  pilgrimsCount: number;
  preferredLanguage: LanguageCode;
  mobilityRequirements: string;
  wheelchairRequired: boolean;
  wheelchairStatus: BookingWheelchairStatus;
  wheelchairAssetId?: string;
  priority: 'Standard' | 'High' | 'Urgent';
  status: VolunteerTaskStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OfflineStationQuota {
  stationQuotaKey: string;
  stationId: string;
  ghatId: string;
  zoneId: string;
  visitDate: string;
  session: SessionType;
  quotaLimit: number;
  syncedCount: number;
  lastBookingId?: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface BookingTrackerRecord {
  trackerKey: string;
  bookingId: string;
  bookingType: BookingType;
  status: BookingStatus;
  confirmationState?: ConfirmationPolicyState;
  isDemo?: boolean;
  qrToken?: string;
  profileIncomplete?: boolean;
  statusHistory: StatusHistoryEntry[];
  nextSteps: string;
  visitDate: string;
  ghatId: string;
  ghatName: string;
  preferredGhatMatched: boolean;
  session: SessionType;
  arrivalWindow: string;
  reportingLocation: string;
  companionPreference: CompanionPreference;
  wheelchairRequired: boolean;
  wheelchairStatus: BookingWheelchairStatus;
  wheelchairAssetId?: string;
  checkinStatus: CheckinStatus;
  updatedAt?: unknown;
}

export interface WheelchairAsset {
  assetId: string;
  ghatId: string;
  ghatName: string;
  zoneId: string;
  status: WheelchairAssetStatus;
  currentBookingId?: string;
  lastIssuedAt?: string;
  lastReturnedAt?: string;
  responsibleStaffUid?: string;
  responsibleStaffName?: string;
  notes?: string;
  updatedAt?: unknown;
}

export interface IncidentRecord {
  incidentId: string;
  ghatId: string;
  ghatName: string;
  zoneId: string;
  bookingId?: string;
  category: string;
  severity: IncidentSeverity;
  description: string;
  status: IncidentStatus;
  reportedByUid: string;
  reportedByName: string;
  reportedByRole: string;
  resolutionNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffUserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: StaffRole;
  active: boolean;
  assignedZoneId: string;
  assignedGhatId: string;
  skills?: string;
  availability: StaffAvailability;
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffDirectoryInvite {
  emailKey: string;
  email: string;
  displayName: string;
  role: Exclude<StaffRole, 'unassigned'>;
  active: boolean;
  assignedZoneId: string;
  assignedGhatId: string;
  skills?: string;
  createdBy?: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface AuditLogRecord {
  logId: string;
  action: string;
  entityType: string;
  entityId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  details: string;
  createdAt?: unknown;
}

export interface OfflineBookingDraft {
  offlineRequestId: string;
  stationId: string;
  createdAtIso: string;
  syncStatus: 'pending' | 'syncing' | 'synced' | 'conflict' | 'failed';
  retryCount: number;
  lastError?: string;
  syncedBookingId?: string;
  syncedBookingPin?: string;
  syncedStatus?: BookingStatus;
  syncedGhatName?: string;
  syncedArrivalWindow?: string;
  payload: BookingSubmissionInput;
}

export interface BookingSubmissionInput {
  bookingType: BookingType;
  channel: BookingChannel;
  idempotencyKey?: string;
  offlineRequestId?: string;
  offlineStationId?: string;
  pilgrimName: string;
  mobile: string;
  age: number;
  preferredLanguage: LanguageCode;
  visitDate: string;
  session: SessionType;
  preferredGhatId?: string;
  ghatId?: string;
  pilgrimsCount: number;
  mobilityRequirements: string;
  wheelchairRequired: boolean;
  companionPreference: CompanionPreference;
  companionName?: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactConsent: boolean;
  priority?: 'Standard' | 'High' | 'Urgent';
  allowWaitlist?: boolean;
  demoMode?: boolean;
}
