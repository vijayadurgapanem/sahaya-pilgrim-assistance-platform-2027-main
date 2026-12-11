# SAHAYA Security Specification (Phase 0)

## 1. Core Data Invariants
1. **Zero Public PII Exposure**: `bookings/{bookingId}` (mobile, emergency contact, name) is NEVER readable by unauthenticated users. Public tracking reads ONLY `bookingTrackers/{bookingId}_{bookingPin}` (zero PII, `allow list: if false`).
2. **No Self-Assigned Staff Roles**: Only `mainAdmin` (bootstrapped verified email `vijayadurgapanem76@gmail.com` or active `staffUsers` doc with `role == 'mainAdmin'`) can grant or modify `role` and `active` on `staffUsers/{uid}`.
3. **Capacity Ceiling Enforcement**: `zoneCoordinator` can update `advanceQuotaPerWindow` and `walkInQuotaPerWindow` on `ghats/{ghatId}` ONLY when `advance + walkIn <= approvedMaxCapacityPerWindow` and cannot raise `approvedMaxCapacityPerWindow`.
4. **Atomic Booking Creation**: Creating a `bookings/{bookingId}` document requires matching atomic writes to `bookingTrackers/{bookingId}_{bookingPin}` and `bookingDedupe/{dedupeKey}` via `existsAfter(...)`.
5. **Volunteer Least Privilege**: A `volunteer` can only `get` or `list` bookings where `assignedVolunteerUid == request.auth.uid` and may only update `volunteerTaskStatus`, `status`, `checkinStatus`, and `updatedAt`.
6. **Immutable Audit Logs**: `auditLogs` are append-only (`update: false, delete: false`) and readable strictly by `mainAdmin`.
7. **Terminal State Lock**: Once a booking reaches `Completed`, `Cancelled`, or `No-Show`, only `mainAdmin` can modify it.

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated `get` or `list` on `/bookings`.
2. Unauthenticated `list` on `/bookingTrackers` (scraping attempt).
3. Unauthenticated user creating `/staffUsers/{uid}` with `role: "mainAdmin"` and `active: true`.
4. `helpdesk` user attempting to update their own `/staffUsers/{uid}` to `role: "mainAdmin"`.
5. `zoneCoordinator` attempting to raise `approvedMaxCapacityPerWindow` or set `advanceQuotaPerWindow + walkInQuotaPerWindow > approvedMaxCapacityPerWindow`.
6. Unverified email spoofing bootstrapped admin email (`email_verified: false`).
7. Shadow update injecting ghost key `isSuperUser: true` into `/bookings/{id}` or `/wheelchairs/{id}`.
8. Oversized string payload (> 1000 chars) in `pilgrimName`, `ghatId`, or document ID.
9. Client-forged timestamp (`createdAt != request.time`) on `/bookings` or `/auditLogs`.
10. `volunteer` reading a booking assigned to another volunteer UID.
11. `helpdesk` updating a booking whose `status` is already `Completed`.
12. Any staff member attempting `update` or `delete` on `/auditLogs/{logId}`.
