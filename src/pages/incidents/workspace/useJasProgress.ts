import { useIncident } from './IncidentContext';
import { useRecords } from '../../../hooks/useRecords';
import { saveRecord } from '../../../lib/repo';
import type { JasProgress } from '../../../types/domain';

// Shared checklist progress for Job Action Sheets and Incident Response Guides.
// Reads always resolve to a single row per position (newest first) and union
// checked keys across any legacy duplicates, so every tab sees the same state.

function isNewer(a: JasProgress, b: JasProgress): boolean {
  const at = String(a.updated_at ?? a.created_at ?? '');
  const bt = String(b.updated_at ?? b.created_at ?? '');
  return at > bt;
}

export function useJasProgress(kind: string) {
  const { incident } = useIncident();
  const { rows: progress, reload } = useRecords<JasProgress>('jas_progress', {
    match: { incident_id: incident.id }
  });

  const latestRow = (code: string): JasProgress | undefined => {
    const rows = progress.filter((p) => p.position_code === `${kind}:${code}`);
    return rows.reduce<JasProgress | undefined>(
      (newest, row) => (!newest || isNewer(row, newest) ? row : newest),
      undefined
    );
  };

  const getChecked = (code: string): Record<string, boolean> => {
    const rows = progress.filter((p) => p.position_code === `${kind}:${code}`);
    if (!rows.length) return {};
    const checked: Record<string, boolean> = {};
    for (const row of rows) {
      for (const [key, value] of Object.entries((row.checked_items as Record<string, boolean>) ?? {})) {
        if (value) checked[key] = true;
      }
    }
    const latest = latestRow(code);
    if (latest) {
      for (const [key, value] of Object.entries((latest.checked_items as Record<string, boolean>) ?? {})) {
        checked[key] = value;
      }
    }
    return checked;
  };

  const toggle = async (code: string, itemKey: string) => {
    const fullCode = `${kind}:${code}`;
    const checked = { ...getChecked(code) };
    checked[itemKey] = !checked[itemKey];
    await saveRecord('jas_progress', {
      ...(latestRow(code) ?? { incident_id: incident.id, position_code: fullCode }),
      checked_items: checked
    } as Record<string, unknown>);
    await reload();
  };

  return { getChecked, toggle };
}
