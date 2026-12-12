import { useState, type FormEvent } from 'react';
import { CalendarClock, ListPlus, Plus } from 'lucide-react';
import { useRecords } from '../../hooks/useRecords';
import { listRecords, saveRecord, deleteRecord } from '../../lib/repo';
import { Badge, Button, Card, DataTable, EmptyState, Field, Input, Modal, PageHeader, Select, StatCard, Textarea, statusTone } from '../../components/ui';
import { LoadTextDefaultsModal } from '../../components/LoadTextDefaultsModal';
import { fmtDate, isoToLocalDateTimeInput, localDateTimeToISO, titleCase } from '../../lib/utils';
import type { AarObjective, AarReport, Exercise } from '../../types/domain';

/** Parse an exercise's free-text objectives into HSEEP per-objective findings. */
function objectivesToFindings(raw: string): AarObjective[] {
  return raw
    .split(/\n|•|·|\*\s/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((description) => ({ description, strengths: '', areas_for_improvement: '' }));
}

/** When a new exercise is created, auto-create a linked draft AAR (HSEEP). */
async function createDraftAarForExercise(exercise: Exercise & { id: string }): Promise<void> {
  const existing = await listRecords<AarReport>('aar_reports', { match: { exercise_id: exercise.id }, limit: 1 });
  if (existing.length > 0) return;
  await saveRecord('aar_reports', {
    exercise_id: exercise.id,
    incident_id: null,
    title: `AAR — ${exercise.title}`,
    summary: '',
    strengths: '',
    areas_for_improvement: '',
    objectives: objectivesToFindings(exercise.objectives ?? ''),
    status: 'auto_created'
  } as Record<string, unknown>);
}

// Exercise & drill scheduler with CMS Emergency Preparedness Rule tracking:
// two exercises per year for inpatient providers — one full-scale
// community-based (or facility functional when community access is
// unavailable) plus a second exercise of choice — with real-event exemption.

export function ExercisesPage() {
  const { rows: exercises, reload } = useRecords<Exercise>('exercises', { orderBy: 'scheduled_at', ascending: false });
  const [editing, setEditing] = useState<Partial<Exercise> | null>(null);
  const [textDefaultsField, setTextDefaultsField] = useState<{ field: keyof Exercise; label: string; initialCategory?: string } | null>(null);

  const appendText = (field: keyof Exercise, text: string) =>
    setEditing((d) => ({ ...d, [field]: [String(d?.[field] ?? ''), text].map((s) => s.trim()).filter(Boolean).join('\n') }));

  const year = String(new Date().getFullYear());
  const completedThisYear = exercises.filter((e) => e.status === 'completed' && (e.completed_at ?? '').startsWith(year));
  const fullScaleDone = completedThisYear.some(
    (e) => (e.exercise_type === 'full_scale' && e.is_community_based) || (e.exercise_type === 'functional' && e.counts_toward_cms) || e.cms_exemption_claimed
  );
  const secondDone = completedThisYear.filter((e) => e.counts_toward_cms).length >= 2;

  const nowIso = new Date().toISOString();
  const isOverdue = (e: Exercise) =>
    e.status !== 'completed' && e.status !== 'cancelled' && !!e.scheduled_at && e.scheduled_at < nowIso;

  const activeExercises = exercises
    .filter((e) => e.status !== 'completed')
    .sort((a, b) => (a.scheduled_at ?? '').localeCompare(b.scheduled_at ?? ''));
  const overdueActive = activeExercises.filter(isOverdue);
  const completedExercises = exercises.filter((e) => e.status === 'completed');

  const renderRow = (exercise: Exercise) => (
    <tr key={exercise.id} className="hover:bg-slate-800/70">
      <td className="px-4 py-3">
        <p className="text-sm font-medium">{exercise.title}</p>
        {exercise.drill_category && <p className="text-xs text-slate-500">{titleCase(exercise.drill_category)}</p>}
      </td>
      <td className="px-4 py-3 text-sm">
        {titleCase(exercise.exercise_type)}
        {exercise.is_community_based && <span className="block text-xs text-brand-400">Community-based</span>}
      </td>
      <td className="px-4 py-3 text-sm">
        <span className={isOverdue(exercise) ? 'font-semibold text-red-400' : 'text-slate-400'}>
          {fmtDate(exercise.completed_at ?? exercise.scheduled_at)}
        </span>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <Badge tone={statusTone(exercise.status)}>{titleCase(exercise.status)}</Badge>
          {isOverdue(exercise) && <Badge tone="red">Overdue</Badge>}
        </div>
      </td>
      <td className="px-4 py-3">
        {exercise.cms_exemption_claimed ? (
          <Badge tone="purple">Real-event exemption</Badge>
        ) : exercise.counts_toward_cms ? (
          <Badge tone="blue">Counts</Badge>
        ) : (
          <span className="text-xs text-slate-500">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex gap-2">
          <button className="text-sm text-brand-400 hover:text-brand-300" onClick={() => setEditing(exercise)}>Edit</button>
          <button className="text-sm text-slate-500 hover:text-red-300" onClick={() => void deleteRecord('exercises', exercise.id).then(reload)}>Delete</button>
        </div>
      </td>
    </tr>
  );

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const isNew = !editing.id;
    const saved = await saveRecord('exercises', {
      ...editing,
      completed_at: editing.status === 'completed' && !editing.completed_at ? new Date().toISOString() : editing.completed_at
    } as Record<string, unknown>);
    if (isNew) {
      await createDraftAarForExercise(saved as unknown as Exercise & { id: string });
    }
    setEditing(null);
    await reload();
  };

  return (
    <div>
      <PageHeader
        title="Exercises & Drills"
        subtitle="Tabletops, functional and full-scale exercises, and drills — with CMS two-per-year tracking"
        actions={<Button onClick={() => setEditing({ exercise_type: 'drill', status: 'planned', counts_toward_cms: true })}><Plus size={16} /> Schedule</Button>}
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label={`CMS Exercise 1 · ${year}`}
          value={fullScaleDone ? 'Complete' : 'Due'}
          tone={fullScaleDone ? 'green' : 'yellow'}
          hint="Full-scale community-based (or facility functional / real-event exemption)"
        />
        <StatCard
          label={`CMS Exercise 2 · ${year}`}
          value={secondDone ? 'Complete' : 'Due'}
          tone={secondDone ? 'green' : 'yellow'}
          hint="Exercise of choice (full-scale, functional, drill, or facilitated tabletop)"
        />
        <StatCard label="Planned" value={exercises.filter((e) => e.status === 'planned').length} tone="blue" />
        <StatCard label={`Completed · ${year}`} value={completedThisYear.length} />
      </div>

      {overdueActive.length > 0 && (
        <p className="mb-4 rounded-lg border border-amber-700 bg-amber-950/40 p-3 text-sm text-amber-200">
          {overdueActive.length} scheduled exercise{overdueActive.length > 1 ? 's are' : ' is'} past its date and still not completed. Update its status when it is done.
        </p>
      )}

      {exercises.length === 0 ? (
        <EmptyState title="Nothing scheduled" hint="Plan exercises and drills; completed records become compliance evidence and can trigger AARs." />
      ) : (
        <div className="space-y-8">
          <Card
            title="Scheduled & In Progress"
            subtitle="Upcoming and active exercises and drills"
            actions={<Badge tone="blue">{activeExercises.length}</Badge>}
          >
            {activeExercises.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">All exercises are completed.</p>
            ) : (
              <DataTable head={['Exercise', 'Type', 'Scheduled', 'Status', 'CMS', '']}>
                {activeExercises.map(renderRow)}
              </DataTable>
            )}
          </Card>

          <Card
            title="Completed Drills"
            subtitle="Finished exercises — compliance evidence and AAR sources"
            actions={<Badge tone="green">{completedExercises.length}</Badge>}
          >
            {completedExercises.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No completed exercises yet.</p>
            ) : (
              <DataTable head={['Exercise', 'Type', 'Completed', 'Status', 'CMS', '']}>
                {completedExercises.map(renderRow)}
              </DataTable>
            )}
          </Card>
        </div>
      )}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? 'Edit Exercise' : 'Schedule Exercise'} wide>
        <form onSubmit={save} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Title" required span={2}>
            <Input value={editing?.title ?? ''} onChange={(e) => setEditing((d) => ({ ...d, title: e.target.value }))} required />
          </Field>
          <Field label="Type">
            <Select value={editing?.exercise_type ?? 'drill'} onChange={(e) => setEditing((d) => ({ ...d, exercise_type: e.target.value as Exercise['exercise_type'] }))}>
              <option value="tabletop">Tabletop</option>
              <option value="functional">Functional</option>
              <option value="full_scale">Full-Scale</option>
              <option value="drill">Drill</option>
              <option value="real_event">Real Event</option>
            </Select>
          </Field>
          <Field label="Drill Category">
            <Select value={editing?.drill_category ?? ''} onChange={(e) => setEditing((d) => ({ ...d, drill_category: e.target.value }))}>
              <option value="">—</option>
              {['fire', 'evacuation', 'active_threat', 'decon', 'utility_failure', 'mass_casualty', 'severe_weather', 'other'].map((c) => (
                <option key={c} value={c}>{titleCase(c)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Scheduled Date/Time">
            <Input type="datetime-local" value={isoToLocalDateTimeInput(editing?.scheduled_at)} onChange={(e) => setEditing((d) => ({ ...d, scheduled_at: localDateTimeToISO(e.target.value) ?? undefined }))} />
          </Field>
          <Field label="Status">
            <Select value={editing?.status ?? 'planned'} onChange={(e) => setEditing((d) => ({ ...d, status: e.target.value as Exercise['status'] }))}>
              <option value="planned">Planned</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </Field>
          <Field label="Scenario" span={2}>
            <Textarea value={editing?.scenario ?? ''} onChange={(e) => setEditing((d) => ({ ...d, scenario: e.target.value }))} />
            <div className="mt-1.5">
              <Button variant="ghost" size="sm" type="button" onClick={() => setTextDefaultsField({ field: 'scenario', label: 'Scenario' })}>
                <ListPlus size={15} /> Load Defaults
              </Button>
            </div>
          </Field>
          <Field label="Objectives" span={2}>
            <Textarea value={editing?.objectives ?? ''} onChange={(e) => setEditing((d) => ({ ...d, objectives: e.target.value }))} />
            <div className="mt-1.5">
              <Button variant="ghost" size="sm" type="button" onClick={() => setTextDefaultsField({ field: 'objectives', label: 'Exercise Objectives', initialCategory: 'objectives' })}>
                <ListPlus size={15} /> Load Defaults
              </Button>
            </div>
          </Field>
          <div className="space-y-2 md:col-span-2">
            {([
              ['is_community_based', 'Community-based exercise (with jurisdictional partners)'],
              ['counts_toward_cms', 'Counts toward the CMS two-exercises-per-year requirement'],
              ['cms_exemption_claimed', 'Real-event exemption claimed (actual emergency plan activation)']
            ] as const).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(editing?.[key])}
                  onChange={(e) => setEditing((d) => ({ ...d, [key]: e.target.checked }))}
                  className="h-5 w-5 rounded border-slate-500 bg-slate-800 text-brand-600"
                />
                {label}
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 md:col-span-2">
            <Button variant="ghost" type="button" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </Modal>

      <LoadTextDefaultsModal
        open={textDefaultsField !== null}
        onClose={() => setTextDefaultsField(null)}
        initialCategoryKey={textDefaultsField?.initialCategory}
        fieldLabel={textDefaultsField?.label ?? ''}
        onAppend={(text) => {
          if (textDefaultsField) appendText(textDefaultsField.field, text);
        }}
      />
    </div>
  );
}
