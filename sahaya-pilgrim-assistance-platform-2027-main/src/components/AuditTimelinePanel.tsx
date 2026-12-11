import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Filter,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { fetchBookingEventsApi } from '../services/bookingEngine';
import type {
  BookingEventActionType,
  BookingEventRecord,
  Ghat,
} from '../types/sahaya';

interface AuditTimelinePanelProps {
  scope: 'helpdesk' | 'zoneCoordinator' | 'mainAdmin';
  ghats: Ghat[];
  initialBookingId?: string;
  assignedGhatId?: string;
  assignedZoneId?: string;
}

const ACTION_TYPE_OPTIONS: Array<{ value: '' | BookingEventActionType; label: string }> = [
  { value: '', label: 'All Actions' },
  { value: 'PUBLIC_BOOKING_CREATED', label: 'Booking Created (Web / Walk-In)' },
  { value: 'IVR_BOOKING_CREATED', label: 'IVR Booking Created' },
  { value: 'AUTOMATIC_ALLOCATION', label: 'Automatic Allocation' },
  { value: 'OFFLINE_SYNCED', label: 'Offline Synced' },
  { value: 'WAITLISTED', label: 'Waitlisted' },
  { value: 'WAITLIST_PROMOTED', label: 'Waitlist Promoted' },
  { value: 'BOOKING_CONFIRMED', label: 'Booking Confirmed (3-Day / Final)' },
  { value: 'QR_GENERATED', label: 'Signed QR Issued' },
  { value: 'QR_VERIFICATION_ATTEMPT', label: 'QR Verification Passed' },
  { value: 'QR_VERIFICATION_REJECTED', label: 'QR Verification Rejected' },
  { value: 'IDENTITY_VERIFIED', label: 'Identity / Eligibility Verified' },
  { value: 'PILGRIM_DETAILS_COMPLETED', label: 'IVR Details Completed' },
  { value: 'CHECK_IN_COMPLETED', label: 'Check-In Completed' },
  { value: 'VOLUNTEER_ASSIGNED', label: 'Volunteer Assigned' },
  { value: 'VOLUNTEER_REASSIGNED', label: 'Volunteer Reassigned' },
  { value: 'VOLUNTEER_RELEASED', label: 'Volunteer Released' },
  { value: 'VOLUNTEER_TASK_UPDATED', label: 'Volunteer Step Updated' },
  { value: 'VOLUNTEER_AVAILABILITY_CHANGED', label: 'Volunteer Duty Changed' },
  { value: 'WHEELCHAIR_RESERVED', label: 'Wheelchair Reserved' },
  { value: 'WHEELCHAIR_ISSUED', label: 'Wheelchair Issued' },
  { value: 'WHEELCHAIR_RETURNED', label: 'Wheelchair Returned' },
  { value: 'WHEELCHAIR_INSPECTED', label: 'Wheelchair Inspected' },
  { value: 'WHEELCHAIR_DAMAGED_OR_MISSING', label: 'Wheelchair Damaged / Missing' },
  { value: 'BOOKING_RESCHEDULED', label: 'Booking Rescheduled' },
  { value: 'BOOKING_CANCELLED', label: 'Booking Cancelled' },
  { value: 'BOOKING_NO_SHOW', label: 'No-Show Marked' },
  { value: 'INCIDENT_CREATED', label: 'Incident Created' },
  { value: 'INCIDENT_ESCALATED', label: 'Incident Escalated' },
  { value: 'INCIDENT_RESOLVED', label: 'Incident Resolved' },
  { value: 'ADMIN_CONFIG_UPDATED', label: 'Admin Config Updated' },
];

function formatEventTimestamp(raw: unknown): string {
  if (!raw) return 'Pending server time';
  if (typeof raw === 'string') {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    }
    return raw;
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw) {
    const secs = Number((raw as { seconds?: number }).seconds || 0);
    if (secs > 0) {
      return new Date(secs * 1000).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    }
  }
  return 'Recorded';
}

function getActionBadgeStyle(action: string): string {
  if (action.includes('REJECTED') || action.includes('DAMAGED') || action.includes('CANCELLED') || action.includes('NO_SHOW')) {
    return 'bg-red-50 text-red-800 border-red-200';
  }
  if (action.includes('INCIDENT')) {
    return 'bg-amber-50 text-amber-900 border-amber-200';
  }
  if (action.includes('CONFIRMED') || action.includes('CHECK_IN') || action.includes('VERIFIED') || action.includes('COMPLETED')) {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  return 'bg-slate-100 text-slate-800 border-slate-200';
}

export const AuditTimelinePanel: React.FC<AuditTimelinePanelProps> = ({
  scope,
  ghats,
  initialBookingId = '',
  assignedGhatId,
  assignedZoneId,
}) => {
  const [bookingIdFilter, setBookingIdFilter] = useState(initialBookingId);
  const [ghatFilter, setGhatFilter] = useState(
    scope === 'helpdesk' && assignedGhatId ? assignedGhatId : ''
  );
  const [actionFilter, setActionFilter] = useState<string>('');
  const [staffFilter, setStaffFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const [events, setEvents] = useState<BookingEventRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const visibleGhats =
    scope === 'zoneCoordinator' && assignedZoneId
      ? ghats.filter((g) => g.zoneId === assignedZoneId)
      : scope === 'helpdesk' && assignedGhatId
        ? ghats.filter((g) => g.ghatId === assignedGhatId)
        : ghats;

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchBookingEventsApi({
        bookingId: bookingIdFilter.trim() || undefined,
        ghatId: scope === 'helpdesk' ? assignedGhatId : ghatFilter || undefined,
        actionType: actionFilter || undefined,
        actorUid: staffFilter.trim() || undefined,
        date: dateFilter || undefined,
        limit: 150,
      });
      if (!res.ok) {
        setError(res.reason || 'Unable to load audit timeline.');
        setEvents([]);
      } else {
        setEvents(res.events || []);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load immutable audit events.'
      );
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [bookingIdFilter, ghatFilter, actionFilter, staffFilter, dateFilter, scope, assignedGhatId]);

  useEffect(() => {
    setBookingIdFilter(initialBookingId);
  }, [initialBookingId]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const scopeLabel =
    scope === 'mainAdmin'
      ? 'Global Event Audit Trail (All Ghats & Zones)'
      : scope === 'zoneCoordinator'
        ? `Zone-Scoped Audit Trail (${assignedZoneId || 'Assigned Zone'})`
        : `Ghat-Scoped Audit Trail (${assignedGhatId || 'Assigned Ghat'})`;

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-teal-700" />
            <h3 className="text-base font-bold text-slate-900">
              Immutable Booking &amp; Operations Audit Trail
            </h3>
          </div>
          <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
            {scopeLabel} · Append-only, zero-PII records
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadEvents()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadEvents();
        }}
        className="p-4 border-b border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Booking ID
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={bookingIdFilter}
              onChange={(e) => setBookingIdFilter(e.target.value)}
              placeholder="SHY-2027-..."
              className="w-full pl-8 pr-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
            />
          </div>
        </div>

        {scope !== 'helpdesk' && (
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Ghat
            </label>
            <select
              value={ghatFilter}
              onChange={(e) => setGhatFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-teal-500"
            >
              <option value="">All Accessible Ghats</option>
              {visibleGhats.map((g) => (
                <option key={g.ghatId} value={g.ghatId}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Action Type
          </label>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-teal-500"
          >
            {ACTION_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Event Date (UTC)
          </label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Staff Name / UID
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              placeholder="Officer name"
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 inline-flex items-center gap-1 shrink-0"
              title="Apply Filters"
            >
              <Filter className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div className="m-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Timeline list */}
      <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
        {loading && events.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading immutable audit events...
          </div>
        ) : events.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No audit events matched the selected filters.
          </div>
        ) : (
          events.map((evt) => (
            <div key={evt.eventId} className="px-5 py-3.5 hover:bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold border rounded ${getActionBadgeStyle(
                      evt.actionType
                    )}`}
                  >
                    {evt.actionType.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {evt.bookingId}
                  </span>
                  <span className="text-xs text-slate-500">
                    {evt.previousState} → <strong className="text-slate-800">{evt.newState}</strong>
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Clock className="w-3.5 h-3.5" />
                  {formatEventTimestamp(evt.createdAt)}
                </span>
              </div>

              <p className="text-sm text-slate-700 mt-1.5">{evt.reason}</p>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                  <strong className="text-slate-700">{evt.actorName}</strong> ({evt.actorRole})
                </span>
                <span>Channel: {evt.sourceChannel}</span>
                <span>Ghat: {evt.ghatId}</span>
                {evt.resourceRefs && (
                  <span className="font-mono text-[11px] text-slate-500">
                    Ref: {evt.resourceRefs}
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
