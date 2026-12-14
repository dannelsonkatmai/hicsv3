import { useState } from 'react';
import { Pencil, Save, X } from 'lucide-react';
import { useIncident } from './IncidentContext';
import { useAuth } from '../../../contexts/AuthContext';
import { saveRecord } from '../../../lib/repo';
import { logAudit } from '../../../lib/audit';
import { incidentEvent } from '../../../lib/activityLog';
import { Button, Card, Field, Input, Select } from '../../../components/ui';
import { fmtDateTime, isoToLocalDateTimeInput, localDateTimeToISO, titleCase } from '../../../lib/utils';
import type { Incident, OperationalPeriod } from '../../../types/domain';

// Command-level controls: adjust severity/activation, correct the actual start
// time, and roll into a new operational period. All changes are audit-logged
// and announced in the incident activity feed.

export function IncidentControls() {
  const { incident, periods, reload } = useIncident();
  const { profile } = useAuth();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [severity, setSeverity] = useState<Incident['severity']>(incident.severity);
  const [activationLevel, setActivationLevel] = useState<Incident['activation_level']>(incident.activation_level);
  const [startedAtInput, setStartedAtInput] = useState(isoToLocalDateTimeInput(incident.started_at));

  const currentPeriod = periods.find((p) => p.is_current) ?? periods[periods.length - 1] ?? null;

  const startEdit = () => {
    setSeverity(incident.severity);
    setActivationLevel(incident.activation_level);
    setStartedAtInput(isoToLocalDateTimeInput(incident.started_at));
    setError('');
    setEditing(true);
  };

  const saveChanges = async () => {
    const startedISO = localDateTimeToISO(startedAtInput);
    if (!startedISO) {
      setError('Please enter a valid start date and time.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const changed: string[] = [];
      if (severity !== incident.severity) changed.push(`severity ${titleCase(incident.severity)} → ${titleCase(severity)}`);
      if (activationLevel !== incident.activation_level) changed.push(`activation ${titleCase(incident.activation_level)} → ${titleCase(activationLevel)}`);
      if (startedISO !== incident.started_at) changed.push('actual start time corrected');

      await saveRecord<Partial<Incident> & Record<string, unknown>>('incidents', {
        ...incident,
        severity,
        activation_level: activationLevel,
        started_at: startedISO
      });
      logAudit('incident.updated', 'incident', incident.id, { severity, activation_level: activationLevel, started_at: startedISO });
      if (changed.length) {
        incidentEvent(incident.id, currentPeriod?.id ?? null, `Incident details updated: ${changed.join('; ')} by ${profile?.full_name || 'command staff'}.`);
      }
      await reload();
      setEditing(false);
    } catch {
      setError('Could not save the changes. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const startNewPeriod = async () => {
    if (currentPeriod) {
      const hoursOpen = (Date.now() - new Date(currentPeriod.starts_at).getTime()) / 3_600_000;
      if (hoursOpen < 4) {
        setError(`The current operational period (OP ${currentPeriod.period_number}) opened only ${Math.max(1, Math.round(hoursOpen))} hour${Math.round(hoursOpen) === 1 ? '' : 's'} ago. Close out periods of less than 4 hours only if you're sure.`);
      } else {
        setError('');
      }
    }
    const confirmed = window.confirm(
      currentPeriod
        ? `Start Operational Period ${currentPeriod.period_number + 1}? The current period will be closed out as of now.`
        : 'Start Operational Period 1?'
    );
    if (!confirmed) return;
    setBusy(true);
    setError('');
    try {
      const now = new Date().toISOString();
      if (currentPeriod) {
        await saveRecord<Partial<OperationalPeriod> & Record<string, unknown>>('operational_periods', {
          ...currentPeriod,
          ends_at: now,
          is_current: false
        });
      }
      const period = await saveRecord<Partial<OperationalPeriod> & Record<string, unknown>>('operational_periods', {
        incident_id: incident.id,
        period_number: (currentPeriod?.period_number ?? 0) + 1,
        starts_at: now,
        ends_at: new Date(Date.now() + 12 * 3_600_000).toISOString(),
        is_current: true,
        notes: ''
      });
      logAudit('incident.period_started', 'incident', incident.id, { period_number: (currentPeriod?.period_number ?? 0) + 1 });
      incidentEvent(incident.id, period?.id ?? null, `Operational Period ${period?.period_number ?? '?'} started by ${profile?.full_name || 'command staff'}.`);
      await reload();
    } catch {
      setError('Could not start the new operational period. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Incident Controls"
      subtitle="Adjust activation, severity, the actual start time, or roll into a new operational period"
      actions={
        !editing && (
          <Button size="sm" variant="secondary" onClick={startEdit}>
            <Pencil size={14} /> Edit
          </Button>
        )
      }
    >
      {editing ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Field label="Severity">
              <Select value={severity} onChange={(e) => setSeverity(e.target.value as Incident['severity'])}>
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </Select>
            </Field>
            <Field label="Activation Level">
              <Select value={activationLevel} onChange={(e) => setActivationLevel(e.target.value as Incident['activation_level'])}>
                <option value="monitoring">Monitoring</option>
                <option value="partial">Partial Activation</option>
                <option value="full">Full Activation</option>
              </Select>
            </Field>
            <Field label="Actual Start Time">
              <Input
                type="datetime-local"
                value={startedAtInput}
                onChange={(e) => setStartedAtInput(e.target.value)}
              />
            </Field>
          </div>
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
              <X size={14} /> Cancel
            </Button>
            <Button onClick={() => void saveChanges()} disabled={busy}>
              <Save size={14} /> {busy ? 'Saving…' : 'Save Changes'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Severity</p>
              <p className="font-medium text-slate-100">{titleCase(incident.severity)}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Activation</p>
              <p className="font-medium text-slate-100">{titleCase(incident.activation_level)}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Actual Start</p>
              <p className="font-medium text-slate-100">{fmtDateTime(incident.started_at)}</p>
            </div>
          </div>
          {error && <p className="text-sm text-amber-400">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => void startNewPeriod()} disabled={busy || incident.status === 'closed'}>
              {busy ? 'Starting…' : 'Start New Operational Period'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
