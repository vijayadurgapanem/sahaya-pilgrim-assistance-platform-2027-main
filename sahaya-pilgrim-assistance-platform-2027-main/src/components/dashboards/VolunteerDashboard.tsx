import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  MapPin,
  Shield,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { useSahaya } from '../../context/SahayaContext';
import {
  advanceVolunteerTaskStatus,
  reportIncident,
  updateVolunteerAvailability,
  VOLUNTEER_LIFECYCLE,
} from '../../services/bookingEngine';
import type {
  IncidentSeverity,
  VolunteerTaskRecord,
  VolunteerTaskStatus,
} from '../../types/sahaya';
import { BookingStatusLabel } from '../StatusIndicator';

export const VolunteerDashboard: React.FC = () => {
  const { user, authReady, staffProfile, ghats } = useSahaya();
  const [tasks, setTasks] = useState<VolunteerTaskRecord[]>([]);
  const [availability, setAvailability] = useState(
    staffProfile?.availability || 'Available'
  );
  const [reportingFor, setReportingFor] = useState<VolunteerTaskRecord | null>(null);
  const [incCategory, setIncCategory] = useState('Pilgrim Discomfort / Medical');
  const [incSeverity, setIncSeverity] = useState<IncidentSeverity>('High');
  const [incDesc, setIncDesc] = useState('');
  const [feedback, setFeedback] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [busyId, setBusyId] = useState<string>('');

  const actor = useMemo(
    () => ({
      uid: user?.uid || 'volunteer',
      name: staffProfile?.displayName || user?.displayName || 'SAHAYA Volunteer',
      role: 'volunteer',
    }),
    [user, staffProfile]
  );

  useEffect(() => {
    if (!authReady || !user) return;
    // Strict least-privilege query: Volunteers ONLY read sanitized volunteerTasks assigned to their own UID (Zero PII)
    const q = query(
      collection(db, 'volunteerTasks'),
      where('assignedVolunteerUid', '==', user.uid),
      limit(50)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setTasks(snap.docs.map((d) => d.data() as VolunteerTaskRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'volunteerTasks')
    );
    return unsub;
  }, [authReady, user]);

  const handleAvailabilityChange = async (
    next: 'Available' | 'On Task' | 'On Break' | 'Off Duty'
  ) => {
    setAvailability(next);
    if (!user || !staffProfile) return;
    setErrorMsg('');
    try {
      await updateVolunteerAvailability(staffProfile, next);
      setFeedback(`Duty availability updated to "${next}" (logged).`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to update duty availability.'
      );
    }
  };

  const getNextLifecycleStep = (
    current: VolunteerTaskStatus
  ): VolunteerTaskStatus | null => {
    if (current === 'Unassigned') return 'Assigned';
    const idx = VOLUNTEER_LIFECYCLE.indexOf(current);
    if (idx === -1 || idx >= VOLUNTEER_LIFECYCLE.length - 1) return null;
    return VOLUNTEER_LIFECYCLE[idx + 1];
  };

  const handleAdvance = async (task: VolunteerTaskRecord) => {
    const next = getNextLifecycleStep(task.status);
    if (!next) return;
    setBusyId(task.taskId);
    setFeedback('');
    setErrorMsg('');
    try {
      await advanceVolunteerTaskStatus(task.taskId, next);
      setFeedback(`Task ${task.taskId} (${task.bookingId}) updated to "${next}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update task status.');
    } finally {
      setBusyId('');
    }
  };

  const handleReportProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incDesc.trim()) return;
    const ghat =
      ghats.find((g) => g.ghatId === reportingFor?.ghatId) || ghats[0];
    const id = await reportIncident(
      {
        ghatId: ghat.ghatId,
        ghatName: ghat.name,
        zoneId: ghat.zoneId,
        bookingId: reportingFor?.bookingId || '',
        category: incCategory,
        severity: incSeverity,
        description: incDesc,
      },
      actor
    );
    setFeedback(`Incident ${id} escalated immediately to your Zone Coordinator.`);
    setReportingFor(null);
    setIncDesc('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#0D6E6E]">
            Interface 4 · Field Escort &amp; Assistance Squad
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2B46]">
            Volunteer Dashboard
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[#486581]">
            Duty Status:
          </span>
          <select
            value={availability}
            onChange={(e) =>
              handleAvailabilityChange(
                e.target.value as 'Available' | 'On Task' | 'On Break' | 'Off Duty'
              )
            }
            className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm font-semibold bg-white text-[#0F2B46]"
          >
            <option value="Available">Available</option>
            <option value="On Task">On Task</option>
            <option value="On Break">On Break</option>
            <option value="Off Duty">Off Duty</option>
          </select>
        </div>
      </div>

      {/* Privacy & Scope Banner */}
      <div className="p-3.5 rounded-xl bg-[#F0F7FF] border border-[#BFDBFE] flex items-center gap-2.5 text-xs sm:text-sm text-[#1E3A8A]">
        <Shield className="w-4 h-4 text-[#1D4ED8] shrink-0" />
        <span>
          Privacy-protected task access: You receive only sanitized assistance tasks assigned to your account. Pilgrim phone numbers, emergency contacts, booking PINs, and unrestricted booking records are blocked at the database layer.
        </span>
      </div>

      {/* Lifecycle Legend */}
      <div className="bg-white border border-[#D8E2EC] rounded-xl p-4 flex flex-wrap items-center gap-2 text-xs font-semibold text-[#334E68]">
        <span className="text-[#0D6E6E] mr-1">Task Lifecycle:</span>
        {VOLUNTEER_LIFECYCLE.map((step, idx) => (
          <React.Fragment key={step}>
            <span>{step}</span>
            {idx < VOLUNTEER_LIFECYCLE.length - 1 && (
              <ArrowRight className="w-3.5 h-3.5 text-[#829AB1]" />
            )}
          </React.Fragment>
        ))}
      </div>

      {feedback && (
        <div
          role="status"
          className="p-4 rounded-lg bg-[#F0FDF4] border border-[#86EFAC] text-sm font-semibold text-[#166534]"
        >
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-[#FEF2F2] border border-[#FCA5A5] text-sm font-semibold text-[#991B1B]"
        >
          {errorMsg}
        </div>
      )}

      {tasks.length === 0 ? (
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-10 text-center space-y-2">
          <ClipboardList className="w-10 h-10 text-[#829AB1] mx-auto" />
          <h2 className="text-lg font-bold text-[#0F2B46]">
            No Assigned Pilgrim Tasks Yet
          </h2>
          <p className="text-sm text-[#486581] max-w-md mx-auto">
            When your Zone Coordinator or Main Admin assigns a SAHAYA Volunteer Squad task to you, it will appear here in real time.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {tasks.map((task) => {
            const nextStep = getNextLifecycleStep(task.status);
            const stepIndex = VOLUNTEER_LIFECYCLE.indexOf(task.status);
            return (
              <article
                key={task.taskId}
                className="bg-white border border-[#D8E2EC] rounded-xl p-6 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-bold text-[#0D6E6E]">
                        {task.taskId} · Priority: {task.priority}
                      </p>
                      <h3 className="text-xl font-bold text-[#0F2B46] mt-0.5">
                        Booking Ref: {task.bookingId}
                      </h3>
                    </div>
                    <BookingStatusLabel status={task.status} />
                  </div>

                  {/* Strictly sanitized assistance fields only — zero pilgrim PII */}
                  <div className="text-sm text-[#334E68] space-y-1.5">
                    <p className="flex items-center gap-1.5 font-medium">
                      <MapPin className="w-4 h-4 text-[#0D6E6E] shrink-0" />
                      <span>
                        {task.ghatName} — {task.reportingLocation}
                      </span>
                    </p>
                    <p className="tabular-nums">
                      Reporting Window:{' '}
                      <strong>
                        {task.visitDate} · {task.arrivalWindow}
                      </strong>
                    </p>
                    <p>
                      Pilgrims Needing Support: <strong>{task.pilgrimsCount}</strong> · Language:{' '}
                      <strong className="uppercase">{task.preferredLanguage}</strong>
                    </p>
                    <p>
                      Accessibility &amp; Mobility Instructions:{' '}
                      <strong>{task.mobilityRequirements}</strong>
                    </p>
                    <p>
                      Wheelchair: <strong>{task.wheelchairRequired ? task.wheelchairStatus : 'Not Required'}</strong>
                      {task.wheelchairAssetId ? ` (${task.wheelchairAssetId})` : ''}
                    </p>
                  </div>

                  {/* Visual progress strip */}
                  <div className="grid grid-cols-6 gap-1 pt-2">
                    {VOLUNTEER_LIFECYCLE.map((stage, i) => (
                      <div
                        key={stage}
                        title={stage}
                        className={`h-2 rounded-sm ${
                          i <= stepIndex ? 'bg-[#0D6E6E]' : 'bg-[#E2E8F0]'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#E6EDF3] flex flex-wrap items-center justify-between gap-2">
                  {nextStep ? (
                    <button
                      type="button"
                      disabled={busyId === task.taskId}
                      onClick={() => handleAdvance(task)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#0F2B46] text-white text-sm font-bold hover:bg-[#173D63] cursor-pointer"
                    >
                      <span>Move to: {nextStep}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#15803D]">
                      <CheckCircle2 className="w-4 h-4" /> Service Completed
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setReportingFor(task)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#FCA5A5] text-[#B91C1C] text-sm font-semibold hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    <span>Report Issue / Unavailable</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Incident / Delay / Unavailability Reporting Panel */}
      {reportingFor && (
        <form
          onSubmit={handleReportProblem}
          className="bg-white border-2 border-[#B91C1C] rounded-xl p-6 space-y-4 max-w-2xl"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-[#B91C1C]">
              Report Field Issue or Reassignment for {reportingFor.bookingId}
            </h3>
            <button
              type="button"
              onClick={() => setReportingFor(null)}
              className="text-sm font-semibold text-[#486581] cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={incCategory}
              onChange={(e) => setIncCategory(e.target.value)}
              className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
            >
              <option>Volunteer Unavailable / Reassignment Needed</option>
              <option>Delayed Arrival / Schedule Issue</option>
              <option>Pilgrim Discomfort / Medical</option>
              <option>Wheelchair Mechanical Issue</option>
              <option>Ramp Obstruction / Crowd Congestion</option>
              <option>Water Current Safety Hazard</option>
            </select>
            <select
              value={incSeverity}
              onChange={(e) => setIncSeverity(e.target.value as IncidentSeverity)}
              className="min-h-[42px] px-3 py-2 border border-[#BCCCDC] rounded-lg text-sm bg-white"
            >
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>
          <textarea
            required
            rows={3}
            value={incDesc}
            onChange={(e) => setIncDesc(e.target.value)}
            placeholder="Describe immediate assistance or reassignment needed..."
            className="w-full p-3 border border-[#BCCCDC] rounded-lg text-sm"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-[#B91C1C] text-white font-bold text-sm hover:bg-[#991B1B] cursor-pointer"
          >
            Send Urgent Alert to Zone Coordinator
          </button>
        </form>
      )}
    </div>
  );
};
