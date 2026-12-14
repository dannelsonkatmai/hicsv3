import { insertRecord } from './repo';
import { auditActor } from './audit';
import { titleCase } from './utils';

// Writes notable events (activation, HIMT assignments, approvals) straight to
// the HICS 214 activity log, alongside the internal audit trail. Best-effort:
// queued through the offline outbox like any other write, and failures are
// swallowed so logging never blocks the action itself.

export function logActivity(
  incidentId: string,
  operationalPeriodId: string | null,
  section: string,
  positionTitle: string,
  entry: string
): void {
  const actor = auditActor();
  void insertRecord('activity_log_entries', {
    incident_id: incidentId,
    operational_period_id: operationalPeriodId,
    logged_at: new Date().toISOString(),
    section,
    position_title: positionTitle,
    entry,
    logged_by_name: actor.name,
    created_by: actor.id
  }).catch(() => undefined);
}

export function incidentEvent(incidentId: string, periodId: string | null, text: string): void {
  logActivity(incidentId, periodId, 'Command', 'Incident Commander', text);
}

export function formatApprovalEntry(templateCode: string, templateTitle: string, approverName: string): string {
  return `${templateCode} (${templateTitle}) approved by ${approverName}.`;
}

export function formatAssignmentEntry(positionTitle: string, assignee: string): string {
  return `${titleCase(positionTitle)} assigned to ${assignee}.`;
}

export function formatReleaseEntry(positionTitle: string, assignee: string): string {
  return `${titleCase(positionTitle)} (${assignee}) released from position.`;
}
