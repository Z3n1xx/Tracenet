import Colors from './colors';

// Single source of truth for every status a `reports` document can have.
// Every screen that renders a status (badge color, alert feed, case
// progress tracker) reads from here instead of keeping its own copy, so
// adding or changing a status only requires one edit, not one per screen.
export const REPORT_STATUSES = {
  submitted: {
    badgeBg: '#FFF3CD',
    badgeText: '#8A6D1D',
    alertType: 'New Report',
    alertColor: Colors.accent,
    alertVerb: ' submitted a new report',
    severity: 'medium',
    stage: 0,
  },
  verified: {
    badgeBg: '#FEE2E2',
    badgeText: Colors.danger,
    alertType: 'Verified',
    alertColor: Colors.primary,
    alertVerb: "'s report was verified by the barangay",
    severity: 'medium',
    stage: 1,
  },
  forwarded: {
    badgeBg: '#FEE2E2',
    badgeText: Colors.danger,
    alertType: 'Forwarded',
    alertColor: '#7C3AED',
    alertVerb: "'s case was forwarded to CCPO",
    severity: 'high',
    stage: 2,
  },
  resolved: {
    badgeBg: '#DCFCE7',
    badgeText: Colors.success,
    alertType: 'Resolved',
    alertColor: Colors.success,
    alertVerb: "'s case was resolved",
    severity: 'low',
    stage: 3,
  },
  dismissed: {
    badgeBg: '#F3F4F6',
    badgeText: Colors.textGray,
    alertType: 'Dismissed',
    alertColor: Colors.textGray,
    alertVerb: "'s report was marked as a false alarm",
    severity: 'low',
    stage: null, // terminal — not part of the submitted→resolved progress bar
  },
};

const DEFAULT_STATUS = 'submitted';

const PROGRESS_STAGES = Object.keys(REPORT_STATUSES).filter(
  (key) => REPORT_STATUSES[key].stage !== null
);

export function getStatusInfo(status) {
  return REPORT_STATUSES[status] || REPORT_STATUSES[DEFAULT_STATUS];
}

export function isDismissedStatus(status) {
  return status === 'dismissed';
}

// A report is still "live" (should show up on public screens / counts as
// active) unless it's been resolved or dismissed.
export function isReportActive(status) {
  return status !== 'resolved' && !isDismissedStatus(status);
}

// Index into the submitted→resolved progress bar, or -1 if the status
// (e.g. 'dismissed') isn't part of that linear progression.
export function getProgressStageIndex(status) {
  return PROGRESS_STAGES.indexOf(status);
}

// True once a barangay official has verified the report (verified,
// forwarded, or resolved all count) — false for 'submitted' (not yet
// reviewed) and 'dismissed' (never will be).
export function isVerifiedOrLater(status) {
  return getProgressStageIndex(status) >= 1;
}

// True only for 'verified' or 'forwarded' — a missing-person case that's
// been confirmed real and is still actively being looked for, so it can
// accept citizen sighting reports. Excludes 'submitted' (not yet vetted)
// and 'resolved' (already found, no longer needs sightings).
export function isOpenForSighting(status) {
  const stage = getProgressStageIndex(status);
  return stage === 1 || stage === 2;
}
