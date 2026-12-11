import {
  firestoreRestBeginTransaction,
  firestoreRestBatchGet,
  firestoreRestCommit,
  firestoreRestRollback,
  firestoreRestRunQuery,
  SERVER_TIMESTAMP_SENTINEL,
  verifyStaffBearerToken,
  type RestWriteSpec,
} from './firebaseAuthAndRest.ts';
import { createBookingEventSpec } from './operationsService.ts';
import type {
  BookingStatus,
  LanguageCode,
  SessionType,
  VolunteerTaskRecord,
  VolunteerTaskStatus,
} from '../src/types/sahaya';

const VOLUNTEER_LIFECYCLE: VolunteerTaskStatus[] = [
  'Assigned',
  'Accepted',
  'On the Way',
  'Arrived',
  'In Service',
  'Completed',
];

function sanitizeId(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
}

export interface VolunteerTaskApiResult {
  ok: boolean;
  httpStatus: number;
  task?: VolunteerTaskRecord;
  reason?: string;
}

/**
 * Trusted backend endpoint to assign an active, available volunteer to a booking and generate
 * a strictly sanitized volunteerTasks/{taskId} record (zero pilgrim PII / phone / PIN).
 * Prevents overlapping double-assignments transactionally and appends immutable bookingEvents.
 */
export async function assignVolunteerTaskOnServer(
  rawBody: unknown,
  authHeader?: string
): Promise<VolunteerTaskApiResult> {
  const authResult = await verifyStaffBearerToken(authHeader, [
    'mainAdmin',
    'zoneCoordinator',
  ]);
  if (!authResult.ok) {
    return {
      ok: false,
      httpStatus: authResult.httpStatus,
      reason: authResult.reason,
    };
  }
  const caller = authResult.staff;

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, httpStatus: 400, reason: 'Invalid assignment payload.' };
  }
  const body = rawBody as { bookingId?: string; volunteerUid?: string };
  const bookingId = sanitizeId(body.bookingId, 64);
  const volunteerUid = sanitizeId(body.volunteerUid, 128);
  if (!bookingId || !volunteerUid) {
    return {
      ok: false,
      httpStatus: 400,
      reason: 'Both bookingId and volunteerUid are required.',
    };
  }

  const taskId = `TASK-${bookingId}`.slice(0, 80);

  // Check for existing active overlapping tasks assigned to this volunteer
  const activeTasksCheck = await firestoreRestRunQuery(
    {
      from: [{ collectionId: 'volunteerTasks' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'assignedVolunteerUid' },
          op: 'EQUAL',
          value: { stringValue: volunteerUid },
        },
      },
      limit: 20,
    },
    caller.idToken
  );

  if (activeTasksCheck.ok) {
    const conflicting = activeTasksCheck.docs.find((d) => {
      const st = String(d.data.status || '');
      const tId = String(d.data.taskId || d.id);
      return tId !== taskId && st !== 'Completed';
    });
    if (conflicting) {
      return {
        ok: false,
        httpStatus: 409,
        reason: `Double-assignment blocked: volunteer already has active task ${String(conflicting.data.taskId || conflicting.id)} (${String(conflicting.data.status)}). Release or complete it first.`,
      };
    }
  }

  const bookingPath = `bookings/${bookingId}`;
  const volunteerPath = `staffUsers/${volunteerUid}`;
  const taskPath = `volunteerTasks/${taskId}`;

  const txStart = await firestoreRestBeginTransaction(caller.idToken);
  if (!txStart.ok) {
    return {
      ok: false,
      httpStatus: txStart.status === 403 ? 403 : 500,
      reason: `Unable to start assignment transaction: ${txStart.error}`,
    };
  }

  try {
    const batch = await firestoreRestBatchGet(
      [bookingPath, volunteerPath, taskPath],
      txStart.transaction,
      caller.idToken
    );
    if (!batch.ok) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: batch.status === 403 ? 403 : 500,
        reason: 'Access denied or unable to read booking/volunteer records.',
      };
    }

    const booking = batch.docs.get(bookingPath);
    const volunteer = batch.docs.get(volunteerPath);
    const existingTask = batch.docs.get(taskPath);

    if (!booking) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return { ok: false, httpStatus: 404, reason: `Booking ${bookingId} not found.` };
    }
    if (!volunteer) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 404,
        reason: `Volunteer account ${volunteerUid} not found.`,
      };
    }

    if (caller.role === 'zoneCoordinator') {
      if (String(booking.zoneId || '') !== caller.assignedZoneId) {
        await firestoreRestRollback(txStart.transaction, caller.idToken);
        return {
          ok: false,
          httpStatus: 403,
          reason: 'Zone Coordinator cannot assign bookings outside their assigned zone.',
        };
      }
      if (String(volunteer.assignedZoneId || '') !== caller.assignedZoneId) {
        await firestoreRestRollback(txStart.transaction, caller.idToken);
        return {
          ok: false,
          httpStatus: 403,
          reason: 'Zone Coordinator cannot dispatch volunteers outside their assigned zone.',
        };
      }
    }

    if (volunteer.active !== true || volunteer.role !== 'volunteer') {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 400,
        reason: 'Selected user is not an active SAHAYA volunteer.',
      };
    }

    const isSameVolunteerReconfirm =
      existingTask && String(existingTask.assignedVolunteerUid || '') === volunteerUid;

    if (volunteer.availability !== 'Available' && !isSameVolunteerReconfirm) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: `Volunteer ${String(volunteer.displayName || volunteerUid)} is currently "${String(volunteer.availability)}" and cannot be assigned.`,
      };
    }

    const bookingStatus = String(booking.status || '');
    if (
      bookingStatus === 'Completed' ||
      bookingStatus === 'Cancelled' ||
      bookingStatus === 'No-Show' ||
      bookingStatus === 'Waitlisted'
    ) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: `Cannot assign volunteer to a booking in status "${bookingStatus}".`,
      };
    }

    const previousVolunteerUid = sanitizeId(existingTask?.assignedVolunteerUid, 128);
    const isReassignment = Boolean(
      previousVolunteerUid && previousVolunteerUid !== volunteerUid
    );

    const volunteerDisplayName = String(volunteer.displayName || 'SAHAYA Volunteer').slice(0, 120);
    const nowIso = new Date().toISOString();

    const sanitizedTask: VolunteerTaskRecord = {
      taskId,
      bookingId,
      assignedVolunteerUid: volunteerUid,
      assignedVolunteerName: volunteerDisplayName,
      assignedByUid: caller.uid,
      ghatId: String(booking.ghatId || '').slice(0, 64),
      ghatName: String(booking.ghatName || '').slice(0, 120),
      zoneId: String(booking.zoneId || '').slice(0, 64),
      reportingLocation: String(booking.reportingLocation || '').slice(0, 200),
      visitDate: String(booking.visitDate || '').slice(0, 20),
      session: (booking.session === 'afternoon' ? 'afternoon' : 'morning') as SessionType,
      arrivalWindow: String(booking.arrivalWindow || '').slice(0, 60),
      pilgrimsCount: Math.max(1, Math.min(4, Number(booking.pilgrimsCount) || 1)),
      preferredLanguage: (['en', 'te', 'hi'].includes(String(booking.preferredLanguage))
        ? String(booking.preferredLanguage)
        : 'en') as LanguageCode,
      mobilityRequirements: String(
        booking.mobilityRequirements || 'Elderly / mobility assistance'
      ).slice(0, 300),
      wheelchairRequired: Boolean(booking.wheelchairRequired),
      wheelchairStatus: String(
        booking.wheelchairStatus || 'Not Required'
      ) as VolunteerTaskRecord['wheelchairStatus'],
      wheelchairAssetId: String(booking.wheelchairAssetId || '').slice(0, 64),
      priority: (['Standard', 'High', 'Urgent'].includes(String(booking.priority))
        ? String(booking.priority)
        : 'Standard') as VolunteerTaskRecord['priority'],
      status: 'Assigned',
      createdAt: existingTask?.createdAt || SERVER_TIMESTAMP_SENTINEL,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };

    const logId = `LOG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const evt = createBookingEventSpec({
      bookingId,
      actionType: isReassignment ? 'VOLUNTEER_REASSIGNED' : 'VOLUNTEER_ASSIGNED',
      previousState: previousVolunteerUid || 'Unassigned',
      newState: `${volunteerDisplayName} (${volunteerUid})`,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      ghatId: sanitizedTask.ghatId,
      zoneId: sanitizedTask.zoneId,
      reason: isReassignment
        ? `Reassigned volunteer from ${previousVolunteerUid} to ${volunteerDisplayName}`
        : `Assigned active available volunteer ${volunteerDisplayName}`,
      sourceChannel: caller.role,
      resourceRefs: `task:${taskId}|volunteer:${volunteerUid}`,
    });

    const writes: RestWriteSpec[] = [
      {
        path: taskPath,
        mode: existingTask ? 'update' : 'create',
        data: existingTask
          ? {
              assignedVolunteerUid: sanitizedTask.assignedVolunteerUid,
              assignedVolunteerName: sanitizedTask.assignedVolunteerName,
              assignedByUid: sanitizedTask.assignedByUid,
              wheelchairStatus: sanitizedTask.wheelchairStatus,
              wheelchairAssetId: sanitizedTask.wheelchairAssetId,
              status: 'Assigned',
              updatedAt: SERVER_TIMESTAMP_SENTINEL,
            }
          : (sanitizedTask as unknown as Record<string, unknown>),
      },
      {
        path: bookingPath,
        mode: 'update',
        data: {
          assignedVolunteerUid: volunteerUid,
          assignedVolunteerName: volunteerDisplayName,
          volunteerTaskStatus: 'Assigned',
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
      {
        path: volunteerPath,
        mode: 'update',
        data: {
          availability: 'On Task',
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
      {
        path: `auditLogs/${logId}`,
        mode: 'create',
        data: {
          logId,
          action: isReassignment ? 'VOLUNTEER_TASK_REASSIGNED' : 'VOLUNTEER_TASK_ASSIGNED',
          entityType: 'volunteerTask',
          entityId: taskId,
          actorUid: caller.uid,
          actorName: caller.displayName.slice(0, 120),
          actorRole: caller.role,
          details: `Assigned volunteer ${volunteerDisplayName} (${volunteerUid}) to ${bookingId} via sanitized task ${taskId}`.slice(
            0,
            500
          ),
          createdAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
      evt.spec,
    ];

    // If reassigning from a previous volunteer, release that volunteer back to Available
    if (isReassignment && previousVolunteerUid) {
      writes.push({
        path: `staffUsers/${previousVolunteerUid}`,
        mode: 'update',
        data: {
          availability: 'Available',
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      });
    }

    const commitRes = await firestoreRestCommit(
      writes,
      caller.idToken,
      txStart.transaction
    );
    if (!commitRes.ok) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: commitRes.status === 403 ? 403 : 500,
        reason: `Failed to commit volunteer assignment: ${commitRes.error}`,
      };
    }

    return {
      ok: true,
      httpStatus: 200,
      task: {
        ...sanitizedTask,
        createdAt:
          typeof sanitizedTask.createdAt === 'string' ? sanitizedTask.createdAt : nowIso,
        updatedAt: nowIso,
      },
    };
  } catch (err) {
    await firestoreRestRollback(txStart.transaction, caller.idToken);
    return {
      ok: false,
      httpStatus: 500,
      reason: err instanceof Error ? err.message : 'Unexpected assignment error.',
    };
  }
}

/**
 * Releases a volunteer assignment safely, resetting volunteer availability to Available
 * and recording an immutable VOLUNTEER_RELEASED audit event.
 */
export async function releaseVolunteerTaskOnServer(
  rawTaskId: string,
  authHeader?: string
): Promise<{ ok: boolean; httpStatus: number; reason?: string }> {
  const authResult = await verifyStaffBearerToken(authHeader, [
    'mainAdmin',
    'zoneCoordinator',
  ]);
  if (!authResult.ok) {
    return { ok: false, httpStatus: authResult.httpStatus, reason: authResult.reason };
  }
  const caller = authResult.staff;
  const taskId = sanitizeId(rawTaskId, 80);
  if (!taskId) {
    return { ok: false, httpStatus: 400, reason: 'Invalid taskId.' };
  }

  const taskPath = `volunteerTasks/${taskId}`;
  const tx = await firestoreRestBeginTransaction(caller.idToken);
  if (!tx.ok) {
    return { ok: false, httpStatus: 500, reason: tx.error };
  }

  try {
    const batch = await firestoreRestBatchGet([taskPath], tx.transaction, caller.idToken);
    if (!batch.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: batch.status === 403 ? 403 : 500, reason: batch.error };
    }
    const task = batch.docs.get(taskPath);
    if (!task) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 404, reason: 'Task not found.' };
    }
    if (
      caller.role === 'zoneCoordinator' &&
      String(task.zoneId || '') !== caller.assignedZoneId
    ) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 403, reason: 'Task belongs to another zone.' };
    }

    const bookingId = sanitizeId(task.bookingId, 64);
    const volUid = sanitizeId(task.assignedVolunteerUid, 128);
    const evt = createBookingEventSpec({
      bookingId,
      actionType: 'VOLUNTEER_RELEASED',
      previousState: String(task.status || 'Assigned'),
      newState: 'Unassigned',
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      ghatId: String(task.ghatId || ''),
      zoneId: String(task.zoneId || ''),
      reason: `Volunteer ${String(task.assignedVolunteerName || volUid)} released from ${bookingId}`,
      sourceChannel: caller.role,
      resourceRefs: `task:${taskId}|volunteer:${volUid}`,
    });

    const writes: RestWriteSpec[] = [
      {
        path: taskPath,
        mode: 'update',
        data: {
          status: 'Completed',
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
      {
        path: `bookings/${bookingId}`,
        mode: 'update',
        data: {
          assignedVolunteerUid: '',
          assignedVolunteerName: '',
          volunteerTaskStatus: 'Unassigned',
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
      evt.spec,
    ];
    if (volUid) {
      writes.push({
        path: `staffUsers/${volUid}`,
        mode: 'update',
        data: {
          availability: 'Available',
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      });
    }

    const commit = await firestoreRestCommit(writes, caller.idToken, tx.transaction);
    if (!commit.ok) {
      await firestoreRestRollback(tx.transaction, caller.idToken);
      return { ok: false, httpStatus: 500, reason: commit.error };
    }
    return { ok: true, httpStatus: 200 };
  } catch (err) {
    await firestoreRestRollback(tx.transaction, caller.idToken);
    return {
      ok: false,
      httpStatus: 500,
      reason: err instanceof Error ? err.message : 'Release error.',
    };
  }
}

/**
 * Trusted backend endpoint for advancing a volunteer task's status.
 * Strictly reads ONLY volunteerTasks/{taskId} for volunteers (zero PII exposure),
 * enforces sequential progression, frees volunteer availability upon completion,
 * and atomically appends immutable bookingEvents.
 */
export async function updateVolunteerTaskStatusOnServer(
  rawTaskId: string,
  rawBody: unknown,
  authHeader?: string
): Promise<VolunteerTaskApiResult> {
  const authResult = await verifyStaffBearerToken(authHeader, [
    'volunteer',
    'zoneCoordinator',
    'mainAdmin',
  ]);
  if (!authResult.ok) {
    return {
      ok: false,
      httpStatus: authResult.httpStatus,
      reason: authResult.reason,
    };
  }
  const caller = authResult.staff;

  const taskId = sanitizeId(rawTaskId, 80);
  if (!taskId) {
    return { ok: false, httpStatus: 400, reason: 'Invalid taskId.' };
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, httpStatus: 400, reason: 'Invalid task status payload.' };
  }
  const body = rawBody as { nextStatus?: string };
  const nextStatus = String(body.nextStatus || '') as VolunteerTaskStatus;
  if (!VOLUNTEER_LIFECYCLE.includes(nextStatus)) {
    return {
      ok: false,
      httpStatus: 400,
      reason: `Invalid task status "${nextStatus}".`,
    };
  }

  const taskPath = `volunteerTasks/${taskId}`;
  const txStart = await firestoreRestBeginTransaction(caller.idToken);
  if (!txStart.ok) {
    return {
      ok: false,
      httpStatus: txStart.status === 403 ? 403 : 500,
      reason: `Unable to start status update transaction: ${txStart.error}`,
    };
  }

  try {
    const batch = await firestoreRestBatchGet(
      [taskPath],
      txStart.transaction,
      caller.idToken
    );
    if (!batch.ok) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: batch.status === 403 ? 403 : 404,
        reason: 'Access denied or volunteer task not found.',
      };
    }

    const task = batch.docs.get(taskPath);
    if (!task) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return { ok: false, httpStatus: 404, reason: `Task ${taskId} not found.` };
    }

    if (
      caller.role === 'volunteer' &&
      String(task.assignedVolunteerUid || '') !== caller.uid
    ) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 403,
        reason: 'Volunteers can only update tasks assigned to their own UID.',
      };
    }

    if (
      caller.role === 'zoneCoordinator' &&
      String(task.zoneId || '') !== caller.assignedZoneId
    ) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 403,
        reason: 'Zone Coordinator cannot update tasks outside their assigned zone.',
      };
    }

    const currentStatus = String(task.status || 'Assigned') as VolunteerTaskStatus;
    if (currentStatus === 'Completed') {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 409,
        reason: 'This task is already completed and locked.',
      };
    }

    const currentIdx = VOLUNTEER_LIFECYCLE.indexOf(currentStatus);
    const nextIdx = VOLUNTEER_LIFECYCLE.indexOf(nextStatus);
    if (nextIdx !== currentIdx + 1) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: 400,
        reason: `Invalid transition from "${currentStatus}" to "${nextStatus}". Tasks must progress step-by-step.`,
      };
    }

    const bookingId = sanitizeId(task.bookingId, 64);
    const bookingUpdateData: Record<string, unknown> = {
      volunteerTaskStatus: nextStatus,
      updatedAt: SERVER_TIMESTAMP_SENTINEL,
    };
    if (nextStatus === 'In Service') {
      bookingUpdateData.status = 'Assistance In Progress' as BookingStatus;
    } else if (nextStatus === 'Completed') {
      bookingUpdateData.status = 'Completed' as BookingStatus;
      bookingUpdateData.checkinStatus = 'Completed';
    }

    const actionType =
      nextStatus === 'In Service'
        ? 'ASSISTANCE_STARTED'
        : nextStatus === 'Completed'
          ? 'ASSISTANCE_COMPLETED'
          : 'VOLUNTEER_TASK_UPDATED';

    const evt = createBookingEventSpec({
      bookingId,
      actionType,
      previousState: currentStatus,
      newState: nextStatus,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorRole: caller.role,
      ghatId: String(task.ghatId || ''),
      zoneId: String(task.zoneId || ''),
      reason: `Volunteer task ${taskId} progressed from ${currentStatus} to ${nextStatus}`,
      sourceChannel: caller.role,
      resourceRefs: `task:${taskId}|volunteer:${String(task.assignedVolunteerUid || '')}`,
    });

    const logId = `LOG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const writes: RestWriteSpec[] = [
      {
        path: taskPath,
        mode: 'update',
        data: {
          status: nextStatus,
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
      {
        path: `bookings/${bookingId}`,
        mode: 'update',
        data: bookingUpdateData,
      },
      {
        path: `auditLogs/${logId}`,
        mode: 'create',
        data: {
          logId,
          action: actionType,
          entityType: 'volunteerTask',
          entityId: taskId,
          actorUid: caller.uid,
          actorName: caller.displayName.slice(0, 120),
          actorRole: caller.role,
          details: `Task ${taskId} (${bookingId}) transitioned from ${currentStatus} to ${nextStatus}`.slice(
            0,
            500
          ),
          createdAt: SERVER_TIMESTAMP_SENTINEL,
        },
      },
      evt.spec,
    ];

    // Free volunteer availability upon completing the task
    if (nextStatus === 'Completed' && task.assignedVolunteerUid) {
      writes.push({
        path: `staffUsers/${sanitizeId(task.assignedVolunteerUid, 128)}`,
        mode: 'update',
        data: {
          availability: 'Available',
          updatedAt: SERVER_TIMESTAMP_SENTINEL,
        },
      });
    }

    const commitRes = await firestoreRestCommit(
      writes,
      caller.idToken,
      txStart.transaction
    );
    if (!commitRes.ok) {
      await firestoreRestRollback(txStart.transaction, caller.idToken);
      return {
        ok: false,
        httpStatus: commitRes.status === 403 ? 403 : 500,
        reason: `Failed to update task status: ${commitRes.error}`,
      };
    }

    return {
      ok: true,
      httpStatus: 200,
      task: {
        ...(task as unknown as VolunteerTaskRecord),
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    await firestoreRestRollback(txStart.transaction, caller.idToken);
    return {
      ok: false,
      httpStatus: 500,
      reason: err instanceof Error ? err.message : 'Unexpected task update error.',
    };
  }
}
