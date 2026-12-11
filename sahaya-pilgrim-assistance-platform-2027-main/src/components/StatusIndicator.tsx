import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { GhatStatus } from '../types/sahaya';

export const GhatStatusLabel: React.FC<{ status: GhatStatus }> = ({ status }) => {
  switch (status) {
    case 'Open':
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803D]">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Open</span>
        </span>
      );
    case 'Busy':
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B45309]">
          <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Busy</span>
        </span>
      );
    case 'Restricted':
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#9A3412]">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Restricted</span>
        </span>
      );
    case 'Closed':
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#475569]">
          <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Closed</span>
        </span>
      );
    case 'Safety Alert':
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#B91C1C]">
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Safety Alert</span>
        </span>
      );
  }
};

export const BookingStatusLabel: React.FC<{ status: string }> = ({ status }) => {
  const isPositive =
    status === 'Confirmed' ||
    status === 'Booking Confirmed' ||
    status === 'Ready for Arrival' ||
    status === 'Resources Verified' ||
    status === 'Arrival Window Assigned' ||
    status === 'Completed' ||
    status === 'Checked In';
  const isWarning =
    status === 'Request Submitted' ||
    status === 'Pending Allocation' ||
    status === 'Pending Sync' ||
    status === 'Waitlisted' ||
    status === 'Assistance In Progress' ||
    status === 'In Service' ||
    status === 'Late Arrival' ||
    status === 'Rescheduling Required';
  const isNegative =
    status === 'Cancelled' ||
    status === 'No-Show' ||
    status === 'Safety Alert' ||
    status === 'Allocation Failed / Staff Review Required';

  if (isPositive) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803D]">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  if (isNegative) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B91C1C]">
        <AlertOctagon className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  if (isWarning) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B45309]">
        <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#334E68]">
      <span>{status}</span>
    </span>
  );
};
