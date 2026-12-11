import React, { useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  Headphones,
  Lock,
  LogOut,
  MapPinned,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useSahaya } from '../context/SahayaContext';
import type { StaffRole } from '../types/sahaya';
import { HelpDeskDashboard } from './dashboards/HelpDeskDashboard';
import { MainAdminDashboard } from './dashboards/MainAdminDashboard';
import { VolunteerDashboard } from './dashboards/VolunteerDashboard';
import { ZoneCoordinatorDashboard } from './dashboards/ZoneCoordinatorDashboard';

type StaffPortalKey = 'helpdesk' | 'zoneCoordinator' | 'volunteer' | 'mainAdmin';

const PORTAL_META: Record<
  StaffPortalKey,
  {
    title: string;
    roleLabel: string;
    shortDesc: string;
    buttonLabel: string;
  }
> = {
  helpdesk: {
    title: 'Help Desk Staff Login',
    roleLabel: 'Help Desk Officer',
    shortDesc:
      'Assigned Ghat walk-in registration (auto-allocation), booking lookup, QR/manual check-in, offline IndexedDB queue & sync, and escalations to Zone Coordinator.',
    buttonLabel: 'Sign In as Help Desk Officer',
  },
  zoneCoordinator: {
    title: 'Zone / Ghat Coordinator Login',
    roleLabel: 'Zone / Ghat Coordinator',
    shortDesc:
      'Assigned zone & Ghat bookings, arrival-window capacity monitoring, volunteer dispatch, wheelchair custody, local crowd/safety suspension, and escalations to Main Admin.',
    buttonLabel: 'Sign In as Zone Coordinator',
  },
  volunteer: {
    title: 'Volunteer Login',
    roleLabel: 'SAHAYA Volunteer',
    shortDesc:
      'View only your assigned sanitized pilgrim tasks, accessibility needs, 6-step assistance lifecycle, duty availability, and field issue reports.',
    buttonLabel: 'Sign In as SAHAYA Volunteer',
  },
  mainAdmin: {
    title: 'Main Admin Login',
    roleLabel: 'Main Admin',
    shortDesc:
      'Event-wide governance: staff provisioning & roles, event dates, approved capacities, all-zone oversight, official safety & helpline settings, and audit history.',
    buttonLabel: 'Sign In as Main Admin',
  },
};

export const StaffPortalShell: React.FC = () => {
  const {
    user,
    authReady,
    staffProfile,
    effectiveRole,
    isMainAdmin,
    signInStaff,
    signOutStaff,
  } = useSahaya();

  const [selectedPortal, setSelectedPortal] = useState<StaffPortalKey | null>(
    null
  );
  const [authError, setAuthError] = useState('');

  const handlePortalLogin = async (portal: StaffPortalKey) => {
    setAuthError('');
    setSelectedPortal(portal);
    try {
      await signInStaff();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google sign-in popup was closed or blocked.'
      );
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center text-base text-[#486581]">
        Verifying staff authentication status...
      </div>
    );
  }

  // Separated login entry points for Help Desk, Zone Coordinator, Volunteer, and Main Admin
  if (!user) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-8 sm:p-10 space-y-8">
          <div className="space-y-3">
            <p className="text-sm font-semibold text-[#0D6E6E]">
              Firebase Authentication · Individual Staff Accounts &amp; Role-Based Access Control
            </p>
            <h1 className="text-3xl font-bold text-[#0F2B46]">
              SAHAYA Staff Operations Login
            </h1>
            <p className="text-base text-[#486581] max-w-3xl leading-relaxed">
              Pilgrims do not need to sign in here. Choose your authorised staff portal below and sign in with your individual Google account provisioned by the Main Admin. Self-registration cannot grant operational privileges.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="p-4 rounded-lg bg-[#FEF2F2] border border-[#FCA5A5] text-sm font-semibold text-[#991B1B]"
            >
              {authError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {(
              [
                'helpdesk',
                'zoneCoordinator',
                'volunteer',
                'mainAdmin',
              ] as StaffPortalKey[]
            ).map((portal) => {
              const meta = PORTAL_META[portal];
              const Icon =
                portal === 'helpdesk'
                  ? Headphones
                  : portal === 'zoneCoordinator'
                    ? MapPinned
                    : portal === 'volunteer'
                      ? UserCheck
                      : ShieldCheck;
              return (
                <div
                  key={portal}
                  className="p-6 rounded-xl bg-[#F7F9FB] border border-[#D8E2EC] flex flex-col justify-between space-y-5"
                >
                  <div className="space-y-3">
                    <div className="w-11 h-11 rounded-lg bg-white border border-[#D8E2EC] flex items-center justify-center text-[#0F2B46]">
                      <Icon className="w-6 h-6 text-[#0D6E6E]" />
                    </div>
                    <h2 className="text-lg font-bold text-[#0F2B46]">
                      {meta.title}
                    </h2>
                    <p className="text-sm text-[#486581] leading-relaxed">
                      {meta.shortDesc}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handlePortalLogin(portal)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3.5 min-h-[48px] rounded-lg bg-[#0F2B46] text-white font-bold text-sm hover:bg-[#173D63] transition-colors cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{meta.buttonLabel}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Signed-in but not provisioned or disabled by Main Admin
  if (effectiveRole === 'unassigned') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border border-[#D8E2EC] rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-[#B45309]">
            <ClipboardCheck className="w-7 h-7 shrink-0" />
            <h1 className="text-2xl font-bold text-[#0F2B46]">
              Access Denied — Role Not Provisioned or Account Disabled
            </h1>
          </div>
          <p className="text-base text-[#334E68] leading-relaxed">
            You are signed in as <strong>{user.email}</strong>, which currently has no active operational role. To enter the{' '}
            <strong>
              {selectedPortal ? PORTAL_META[selectedPortal].title : 'Staff Portal'}
            </strong>
            , an authorised <strong>Main Admin</strong> must provision your individual account with the required role (<code>helpdesk</code>, <code>zoneCoordinator</code>, <code>volunteer</code>, or <code>mainAdmin</code>) and mark it active.
          </p>
          <p className="text-sm text-[#486581] font-mono bg-[#F7F9FB] p-3 rounded border border-[#E6EDF3]">
            Email: {user.email} · Staff UID: {user.uid}
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedPortal(null);
              signOutStaff();
            }}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-[#BCCCDC] bg-white text-[#0F2B46] font-semibold text-sm hover:bg-[#F4F7FA] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out &amp; Use Another Account</span>
          </button>
        </div>
      </div>
    );
  }

  const roleLabels: Record<StaffRole, string> = {
    mainAdmin: 'Main Admin',
    zoneCoordinator: 'Zone / Ghat Coordinator',
    helpdesk: 'Help Desk Officer',
    volunteer: 'SAHAYA Volunteer',
    unassigned: 'Unassigned',
  };

  // Enforce strict portal role matching when user chose a specific login portal
  if (selectedPortal && selectedPortal !== effectiveRole) {
    const requiredMeta = PORTAL_META[selectedPortal];
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border-2 border-[#FCA5A5] rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-[#B91C1C]">
            <ShieldAlert className="w-7 h-7 shrink-0" />
            <h1 className="text-2xl font-bold text-[#0F2B46]">
              Access Denied — Role Mismatch
            </h1>
          </div>
          <p className="text-base text-[#334E68] leading-relaxed">
            You attempted to enter <strong>{requiredMeta.title}</strong>, which requires a{' '}
            <strong>{requiredMeta.roleLabel}</strong> account. Your signed-in account (
            <strong>{user.email}</strong>) is authorised exclusively as{' '}
            <strong>{roleLabels[effectiveRole]}</strong>.
          </p>
          <div className="p-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B] flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>
              Role isolation is enforced in both the application and Firestore security rules. You can open your own authorised dashboard below or sign out to switch to an account with the required role.
            </span>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setSelectedPortal(effectiveRole as StaffPortalKey)}
              className="px-5 py-3 rounded-lg bg-[#0F2B46] text-white font-bold text-sm hover:bg-[#173D63] cursor-pointer"
            >
              Open My Authorised Dashboard ({roleLabels[effectiveRole]})
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedPortal(null);
                signOutStaff();
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-[#BCCCDC] bg-white text-[#0F2B46] font-semibold text-sm hover:bg-[#F4F7FA] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out &amp; Switch Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Staff Profile & Role Isolation Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-[#D8E2EC] rounded-xl p-5 space-y-5 lg:sticky lg:top-20">
          <div className="pb-4 border-b border-[#E6EDF3] space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#0D6E6E]">
              {roleLabels[effectiveRole]}
            </p>
            <p className="text-base font-bold text-[#0F2B46] truncate">
              {staffProfile?.displayName || user.displayName || 'Authorised Staff'}
            </p>
            <p className="text-xs text-[#627D98] truncate">{user.email}</p>
            {staffProfile?.assignedZoneId && effectiveRole !== 'mainAdmin' && (
              <p className="text-xs text-[#486581] font-mono pt-1">
                Assigned Zone: {staffProfile.assignedZoneId}
              </p>
            )}
            {staffProfile?.assignedGhatId &&
              (effectiveRole === 'helpdesk' || effectiveRole === 'volunteer') && (
                <p className="text-xs text-[#486581] font-mono">
                  Assigned Ghat: {staffProfile.assignedGhatId}
                </p>
              )}
          </div>

          <div className="p-3.5 rounded-lg bg-[#F7F9FB] border border-[#E6EDF3] text-xs text-[#486581] space-y-1">
            <p className="font-bold text-[#0F2B46]">
              Active Workspace:{' '}
              {effectiveRole === 'mainAdmin'
                ? 'Main Admin Dashboard'
                : effectiveRole === 'zoneCoordinator'
                  ? 'Zone / Ghat Coordinator Dashboard'
                  : effectiveRole === 'helpdesk'
                    ? 'Help Desk Dashboard'
                    : 'Volunteer Dashboard'}
            </p>
            <p>
              All actions are logged under your individual account UID and restricted to your authorised scope.
            </p>
          </div>

          <div className="pt-2 border-t border-[#E6EDF3]">
            <button
              type="button"
              onClick={() => {
                setSelectedPortal(null);
                signOutStaff();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#BCCCDC] text-sm font-semibold text-[#334E68] hover:bg-[#F4F7FA] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Strict Role-Scoped Dashboard Viewport (4 Staff Interfaces + 1 Public Portal = 5 Total) */}
        <main className="lg:col-span-9 min-w-0">
          {effectiveRole === 'helpdesk' && <HelpDeskDashboard />}
          {effectiveRole === 'zoneCoordinator' && <ZoneCoordinatorDashboard />}
          {effectiveRole === 'volunteer' && <VolunteerDashboard />}
          {effectiveRole === 'mainAdmin' && isMainAdmin && <MainAdminDashboard />}
        </main>
      </div>
    </div>
  );
};
