import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, CheckCircle2, Download, FileStack, Plus, Send, Wand2, X } from 'lucide-react';
import { useIncident } from './IncidentContext';
import { useAuth } from '../../../contexts/AuthContext';
import { useRecords } from '../../../hooks/useRecords';
import { saveRecord, deleteRecord } from '../../../lib/repo';
import { logAudit } from '../../../lib/audit';
import { logActivity, formatApprovalEntry } from '../../../lib/activityLog';
import { exportFormPdf, exportIapPacketPdf } from '../../../lib/pdf';
import { periodLabel } from '../../../lib/formPrefill';
import { IAP_FORM_CODES } from '../../../data/hicsForms';
import { Badge, Button, Card, EmptyState, statusTone } from '../../../components/ui';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { fmtDateTime, titleCase } from '../../../lib/utils';
import { useResolvedTemplates } from './FormsTab';
import type { FormInstance, HimtAssignment, Iap, IapForm } from '../../../types/domain';

// IAP lifecycle: draft → in_review → approved (IC) → published → archived.
// Two ways through it: the step-by-step flow, or Approve & Assemble — one
// click that IC-approves the IAP and produces the ordered PDF packet (the
// Essential IAP assembly workflow). Either way, IC approval is blocked while
// any attached form is not yet approved, and only the assigned Incident
// Commander (HIMT tab, position IC) may approve.

export function IapTab() {
  const { incident, currentPeriod } = useIncident();
  const { profile, can } = useAuth();
  const navigate = useNavigate();
  const templates = useResolvedTemplates();

  const { rows: iaps, reload: reloadIaps } = useRecords<Iap>('iaps', {
    match: { incident_id: incident.id },
    orderBy: 'created_at',
    ascending: false
  });
  const { rows: iapForms, reload: reloadIapForms } = useRecords<IapForm>('iap_forms', {});
  const { rows: instances, reload: reloadInstances } = useRecords<FormInstance>('form_instances', {
    match: { incident_id: incident.id },
    orderBy: 'template_code',
    ascending: true
  });
  const { rows: assignments } = useRecords<HimtAssignment>('himt_assignments', {
    match: { incident_id: incident.id }
  });

  const assignedIc = useMemo(
    () => assignments.find((a) => a.position_code === 'IC' && !a.released_at) ?? null,
    [assignments]
  );

  /** Returns a blocking reason if the signed-in user may not IC-approve. */
  const icApprovalBlocker = (): string => {
    if (!assignedIc) {
      return 'No Incident Commander is assigned for this incident. Assign one in the HIMT tab before IC-approving the IAP.';
    }
    const icName = assignedIc.assignee_name.trim();
    const userName = (profile?.full_name ?? '').trim();
    if (icName.localeCompare(userName, undefined, { sensitivity: 'accent' }) !== 0) {
      return `Only the assigned Incident Commander (${icName}) can IC-approve the IAP. You are signed in as ${userName || 'an unknown user'}.`;
    }
    return '';
  };

  const unapprovedForms = (links: IapForm[]): FormInstance[] =>
    links
      .map((link) => instanceFor(link))
      .filter((inst): inst is FormInstance => !inst || (inst.status !== 'approved' && inst.status !== 'final'));

  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [confirming, setConfirming] = useState<'approve' | 'assemble' | 'detach' | null>(null);
  const [detachLink, setDetachLink] = useState<IapForm | null>(null);

  const currentIap = useMemo(
    () => iaps.find((i) => i.operational_period_id === currentPeriod?.id) ?? iaps.find((i) => i.status !== 'archived') ?? null,
    [iaps, currentPeriod]
  );
  const attachedForms = useMemo(
    () => (currentIap ? iapForms.filter((f) => f.iap_id === currentIap.id).sort((a, b) => a.sort_order - b.sort_order) : []),
    [iapForms, currentIap]
  );
  const attachedInstanceIds = new Set(attachedForms.map((f) => f.form_instance_id));
  const availableInstances = instances.filter((i) => !attachedInstanceIds.has(i.id));

  const instanceFor = (link: IapForm) => instances.find((i) => i.id === link.form_instance_id);
  const templateFor = (instance: FormInstance | undefined) =>
    instance ? templates.find((t) => t.code === instance.template_code) : undefined;

  const createIap = async () => {
    setBusy(true);
    try {
      const iap = await saveRecord('iaps', {
        incident_id: incident.id,
        operational_period_id: currentPeriod?.id ?? null,
        title: `IAP — ${incident.name} — OP ${currentPeriod?.period_number ?? 1}`,
        status: 'draft'
      });
      // Auto-attach any already-filled priority IAP forms for this period.
      let order = 0;
      for (const code of IAP_FORM_CODES) {
        const instance = instances.find(
          (i) => i.template_code === code && (!currentPeriod || i.operational_period_id === currentPeriod.id)
        );
        if (instance) {
          await saveRecord('iap_forms', { iap_id: iap.id, form_instance_id: instance.id, sort_order: order++ });
        }
      }
      logAudit('iap.created', 'iap', String(iap.id), { incident_id: incident.id });
      await Promise.all([reloadIaps(), reloadIapForms()]);
    } finally {
      setBusy(false);
    }
  };

  const attachForm = async (instance: FormInstance) => {
    if (!currentIap) return;
    await saveRecord('iap_forms', {
      iap_id: currentIap.id,
      form_instance_id: instance.id,
      sort_order: attachedForms.length
    });
    await invalidateIapIfApproved(currentIap);
    await reloadIapForms();
  };

  const detachForm = async (link: IapForm) => {
    if (currentIap) await invalidateIapIfApproved(currentIap);
    await deleteRecord('iap_forms', link.id);
    await reloadIapForms();
  };

  const moveForm = async (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= attachedForms.length) return;
    const next = [...attachedForms];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    if (currentIap) await invalidateIapIfApproved(currentIap);
    await Promise.all(
      next.map((link, i) =>
        link.sort_order === i
          ? Promise.resolve()
          : saveRecord('iap_forms', { ...link, sort_order: i } as unknown as Record<string, unknown>).then(() => undefined)
      )
    );
    await reloadIapForms();
  };

  /** When the packet composition changes after IC approval, revert the IAP to
   *  in_review and clear the approval stamp so it must be re-approved. */
  async function invalidateIapIfApproved(iap: Iap): Promise<void> {
    if (iap.status !== 'approved' && iap.status !== 'published') return;
    await saveRecord('iaps', {
      ...iap,
      status: 'in_review',
      approved_by: null,
      approved_by_name: '',
      approved_at: null
    } as unknown as Record<string, unknown>);
    logAudit('iap.invalidated', 'iap', iap.id, { incident_id: iap.incident_id, reason: 'packet_changed' });
    await reloadIaps();
  }

  const setStatus = async (status: Iap['status']) => {
    if (!currentIap) return;
    if (status === 'approved') {
      setConfirming('approve');
      return;
    }
    await applyStatus(status);
  };

  const applyStatus = async (status: Iap['status']) => {
    if (!currentIap) return;
    setConfirming(null);
    setStatusError('');
    if (status === 'approved') {
      const blocker = icApprovalBlocker();
      if (blocker) {
        setStatusError(blocker);
        return;
      }
      const unapproved = unapprovedForms(attachedForms);
      if (unapproved.length) {
        setStatusError(
          `Cannot IC-approve — ${unapproved.length} attached form${unapproved.length > 1 ? 's are' : ' is'} not approved. Approve each form first.`
        );
        return;
      }
    }
    await saveRecord('iaps', {
      ...currentIap,
      status,
      approved_by: status === 'approved' ? profile?.id ?? null : currentIap.approved_by,
      approved_by_name: status === 'approved' ? profile?.full_name ?? '' : currentIap.approved_by_name,
      approved_at: status === 'approved' ? new Date().toISOString() : currentIap.approved_at,
      published_at: status === 'published' ? new Date().toISOString() : currentIap.published_at
    } as unknown as Record<string, unknown>);
    logAudit(`iap.${status}`, 'iap', currentIap.id, { incident_id: incident.id });
    if (status === 'approved') {
      logActivity(
        incident.id,
        currentPeriod?.id ?? null,
        'Command',
        'Incident Commander',
        `IAP IC-approved by ${profile?.full_name ?? ''} (${attachedForms.length} attached form${attachedForms.length === 1 ? '' : 's'}).`
      );
    } else if (status === 'published') {
      logActivity(incident.id, currentPeriod?.id ?? null, 'Command', 'Incident Commander', 'IAP published and distributed.');
    }
    await reloadIaps();
  };

  const buildPacketForms = (byId: Map<string, FormInstance>) =>
    attachedForms
      .map((link) => {
        const instance = byId.get(link.form_instance_id) ?? instanceFor(link);
        const template = templateFor(instance);
        return instance && template ? { template, data: instance.data } : null;
      })
      .filter((f): f is NonNullable<typeof f> => f !== null);

  const generatePacket = (iap: Iap = currentIap!, byId: Map<string, FormInstance> = new Map()) => {
    const forms = buildPacketForms(byId);
    exportIapPacketPdf({
      incidentName: incident.name,
      periodLabel: periodLabel(currentPeriod) || 'Operational Period —',
      status: iap.status,
      approvedByName: iap.approved_by_name || undefined,
      approvedAt: iap.approved_at,
      forms
    });
    logAudit('iap.packet_generated', 'iap', iap.id, { forms: forms.length });
  };

  /**
   * One-click assembly: approve every attached form that isn't yet approved,
   * move the IAP itself to IC-approved, then generate the ordered PDF packet.
   */
  const approveAndAssemble = async () => {
    if (!currentIap || !attachedForms.length) return;
    const blocker = icApprovalBlocker();
    if (blocker) {
      setStatusError(blocker);
      return;
    }
    const unapproved = unapprovedForms(attachedForms);
    if (unapproved.length) {
      setStatusError(
        `Cannot IC-approve — ${unapproved.length} attached form${unapproved.length > 1 ? 's are' : ' is'} not approved. Approve ${unapproved.length > 1 ? 'them' : 'it'} in the Forms tab first.`
      );
      return;
    }
    setConfirming('assemble');
  };

  const runApproveAndAssemble = async () => {
    if (!currentIap || !attachedForms.length) return;
    setConfirming(null);
    setBusy(true);
    try {
      const now = new Date().toISOString();

      let iap = currentIap;
      if (iap.status === 'draft' || iap.status === 'in_review') {
        iap = {
          ...iap,
          status: 'approved',
          approved_by: profile?.id ?? null,
          approved_by_name: profile?.full_name ?? '',
          approved_at: now
        };
        await saveRecord('iaps', iap as unknown as Record<string, unknown>);
        logAudit('iap.approved', 'iap', iap.id, { incident_id: incident.id, via: 'auto_assemble' });
        logActivity(
          incident.id,
          currentPeriod?.id ?? null,
          'Command',
          'Incident Commander',
          `IAP IC-approved via Approve & Assemble by ${profile?.full_name ?? ''}; PDF packet generated (${attachedForms.length} forms).`
        );
      }

      generatePacket(iap);
      await Promise.all([reloadIaps(), reloadInstances()]);
    } finally {
      setBusy(false);
    }
  };

  if (!currentIap) {
    return (
      <EmptyState
        title="No IAP for this operational period"
        hint="Create the IAP shell — priority forms you've already filled attach automatically. Forms filled afterwards can be attached from the list below. Then approve step by step, or use Approve & Assemble for one-click approval and PDF packet."
        action={<Button onClick={() => void createIap()} disabled={busy}><FileStack size={16} /> Create IAP</Button>}
      />
    );
  }

  const statusFlow: Array<{ status: Iap['status']; label: string; needsApprovePermission?: boolean }> = [
    { status: 'in_review', label: 'Send for Review' },
    { status: 'approved', label: 'IC Approve', needsApprovePermission: true },
    { status: 'published', label: 'Publish / Distribute' },
    { status: 'archived', label: 'Archive' }
  ];
  const currentIndex = ['draft', 'in_review', 'approved', 'published', 'archived'].indexOf(currentIap.status);
  const pendingApprovalCount = unapprovedForms(attachedForms).length;

  return (
    <div className="space-y-4">
      <Card
        title={currentIap.title}
        subtitle={periodLabel(currentPeriod)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusTone(currentIap.status)}>{titleCase(currentIap.status)}</Badge>
            {can('approve_iap') && currentIap.status !== 'archived' && (
              <Button
                size="sm"
                variant="success"
                disabled={busy || attachedForms.length === 0}
                onClick={() => void approveAndAssemble()}
              >
                <Wand2 size={15} /> {busy ? 'Assembling…' : 'Approve & Assemble (PDF)'}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => generatePacket()}>
              <Download size={15} /> Generate IAP Packet (PDF)
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap gap-2">
          {statusFlow.map((step, i) => {
            const stepIndex = i + 1;
            const isNext = stepIndex === currentIndex + 1;
            const done = stepIndex <= currentIndex;
            const blocked = step.needsApprovePermission && !can('approve_iap');
            return (
              <Button
                key={step.status}
                size="sm"
                variant={done ? 'ghost' : isNext ? (step.status === 'approved' ? 'success' : 'primary') : 'secondary'}
                disabled={!isNext || blocked}
                onClick={() => void setStatus(step.status)}
              >
                {done ? <CheckCircle2 size={14} /> : step.status === 'published' ? <Send size={14} /> : null}
                {step.label}
              </Button>
            );
          })}
        </div>
        {statusError && (
          <p className="mt-3 rounded-lg border border-amber-800 bg-amber-950/50 p-2 text-xs text-amber-300">{statusError}</p>
        )}
        {pendingApprovalCount > 0 && (
          <p className="mt-3 text-xs text-amber-300/90">
            {pendingApprovalCount} attached form{pendingApprovalCount > 1 ? 's' : ''} not yet approved — the IAP cannot
            be IC-approved until they are approved in the Forms tab.
          </p>
        )}
        {currentIap.approved_by_name && (
          <p className="mt-3 text-xs text-slate-400">
            Approved by {currentIap.approved_by_name} — {fmtDateTime(currentIap.approved_at)}
          </p>
        )}
      </Card>

      <Card
        title={`Packet contents (${attachedForms.length})`}
        subtitle="Forms appear in the PDF packet in this order. Reorder with the arrows."
      >
        {attachedForms.length === 0 ? (
          <EmptyState
            title="No forms attached yet"
            hint="Attach filled forms from the list below — priority IAP forms are HICS 200, 202, 203, 204, 205A, 206, 215A."
          />
        ) : (
          <div className="space-y-2">
            {attachedForms.map((link, index) => {
              const instance = instanceFor(link);
              if (!instance) return null;
              const template = templateFor(instance);
              return (
                <div
                  key={link.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-800 p-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col">
                      <button
                        onClick={() => void moveForm(index, -1)}
                        disabled={index === 0}
                        className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-slate-100 disabled:opacity-30"
                        aria-label="Move up"
                        type="button"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        onClick={() => void moveForm(index, 1)}
                        disabled={index === attachedForms.length - 1}
                        className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-slate-100 disabled:opacity-30"
                        aria-label="Move down"
                        type="button"
                      >
                        <ArrowDown size={14} />
                      </button>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-100">
                        {index + 1}. {instance.template_code} — {instance.template_title}
                      </p>
                      <p className="text-xs text-slate-400">v{instance.version} · {instance.prepared_by_name || 'Unknown preparer'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={statusTone(instance.status)}>{titleCase(instance.status)}</Badge>
                    {template && (
                      <button
                        onClick={() =>
                          exportFormPdf(template, instance.data, {
                            incidentName: incident.name,
                            periodLabel: periodLabel(currentPeriod)
                          })
                        }
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-700 hover:text-slate-100"
                        title="Export this form as PDF"
                        type="button"
                      >
                        <Download size={15} />
                      </button>
                    )}
                    <button
                      onClick={() => setDetachLink(link)}
                      className="rounded p-1.5 text-slate-500 hover:bg-red-900/40 hover:text-red-300"
                      title="Remove from packet"
                      type="button"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card
        title="Available forms"
        subtitle="Filled forms for this incident not yet in the packet. Missing one? Start it in the Forms tab."
      >
        {availableInstances.length === 0 ? (
          <EmptyState
            title={instances.length === 0 ? 'No forms filled for this incident yet' : 'All filled forms are attached'}
            action={
              <Button variant="secondary" onClick={() => navigate(`/incidents/${incident.id}/forms`)}>
                Go to Forms
              </Button>
            }
          />
        ) : (
          <div className="space-y-2">
            {availableInstances.map((instance) => (
              <div
                key={instance.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-800 p-3"
              >
                <div>
                  <p className="text-sm font-medium text-slate-100">{instance.template_code} — {instance.template_title}</p>
                  <p className="text-xs text-slate-400">v{instance.version} · {instance.prepared_by_name || 'Unknown preparer'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={statusTone(instance.status)}>{titleCase(instance.status)}</Badge>
                  <Button size="sm" variant="secondary" onClick={() => void attachForm(instance)}>
                    <Plus size={14} /> Attach
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirming === 'approve'}
        title="IC Approve the IAP"
        message={`Approve this IAP as Incident Commander with ${attachedForms.length} attached form${attachedForms.length === 1 ? '' : 's'}? The packet is locked against edits until reopened.`}
        confirmLabel="IC Approve"
        variant="success"
        onConfirm={() => void applyStatus('approved')}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === 'assemble'}
        title="Approve & Assemble"
        message={`IC-approve the IAP and generate the PDF packet with ${attachedForms.length} attached form${attachedForms.length === 1 ? '' : 's'}?`}
        confirmLabel="Approve & Assemble"
        variant="success"
        busy={busy}
        onConfirm={() => void runApproveAndAssemble()}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={detachLink !== null}
        title="Remove from packet"
        message="Remove this form from the IAP packet? If the IAP was approved, it reverts to in-review and must be re-approved."
        confirmLabel="Remove"
        onConfirm={() => {
          const link = detachLink;
          setDetachLink(null);
          if (link) void detachForm(link);
        }}
        onCancel={() => setDetachLink(null)}
      />
    </div>
  );
}
