import { useEffect, useMemo, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { Plus, Save, Search, Trash2, Upload } from 'lucide-react';
import { useRecords } from '../hooks/useRecords';
import { saveRecords, deleteRecords } from '../lib/repo';
import { DEFAULTS_CATEGORIES, getDefaultsCategory } from '../data/formDefaultsCatalog';
import { Button, Card, EmptyState, Input, PageHeader, Select, Spinner, Tabs } from '../components/ui';
import { ImportDefaultsModal } from '../components/ImportDefaultsModal';
import { cn } from '../lib/utils';
import { format } from 'date-fns';
import type { TemplateColumn } from '../types/forms';
import type { FormDefaultRow } from '../types/domain';

// Defaults library: org-level rows preloaded once and pulled into HICS form
// tables while filling them (via the Load Defaults button on matching tables).

interface DraftRow {
  id?: string;
  data: Record<string, unknown>;
}

function blankRow(columns: TemplateColumn[]): DraftRow {
  const data: Record<string, unknown> = {};
  columns.forEach((c) => (data[c.key] = c.type === 'checkbox' ? false : ''));
  return { data };
}

function isBlank(row: DraftRow): boolean {
  return Object.values(row.data).every((v) => v === '' || v === false || v === null || v === undefined);
}

function validateCell(key: string, value: unknown): string | null {
  const s = String(value ?? '').trim();
  if (!s) return null;
  if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
    return 'Enter a valid email address or leave blank';
  }
  if (key === 'phone') {
    const digits = (s.match(/\d/g) ?? []).length;
    if (!/^\+?[0-9()\-.\s]+$/.test(s) || digits < 7 || digits > 15) {
      return 'Enter a valid phone number or leave blank';
    }
  }
  return null;
}

export function DefaultsPage() {
  const [categoryKey, setCategoryKey] = useState(DEFAULTS_CATEGORIES[0].key);
  const category = getDefaultsCategory(categoryKey) ?? DEFAULTS_CATEGORIES[0];

  const { rows, loading, reload } = useRecords<FormDefaultRow>('form_defaults', {
    match: { category: categoryKey },
    orderBy: 'sort_order',
    ascending: true
  });

  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('sort_order');

  const sortOptions = [
    { key: 'sort_order', label: 'Manual order' },
    ...category.columns.filter((c) => c.type === 'text' || c.type === 'select').map((c) => ({ key: c.key, label: `By ${c.label}` }))
  ];

  const displayRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = drafts.map((row, index) => ({ row, index }));
    if (q) {
      list = list.filter(({ row }) =>
        Object.values(row.data).some((v) => String(v ?? '').toLowerCase().includes(q))
      );
    }
    if (sortKey !== 'sort_order') {
      list = [...list].sort((a, b) =>
        String(a.row.data[sortKey] ?? '').localeCompare(String(b.row.data[sortKey] ?? ''), undefined, { sensitivity: 'base' })
      );
    }
    return list;
  }, [drafts, search, sortKey, category]);

  const cellErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    drafts.forEach((row, rowIndex) =>
      category.columns.forEach((col) => {
        const msg = validateCell(col.key, row.data[col.key]);
        if (msg) errors[`${rowIndex}:${col.key}`] = msg;
      })
    );
    return errors;
  }, [drafts, category]);

  useEffect(() => {
    setDrafts(rows.filter((r) => r.is_active !== false).map((r) => ({ id: r.id, data: { ...r.data } })));
    setRemovedIds([]);
    setDirty(false);
  }, [rows]);

  const updateCell = (index: number, key: string, value: unknown) => {
    setDrafts((prev) => prev.map((row, i) => (i === index ? { ...row, data: { ...row.data, [key]: value } } : row)));
    setDirty(true);
  };

  const addRow = () => {
    setDrafts((prev) => [...prev, blankRow(category.columns)]);
    setDirty(true);
  };

  const removeRow = (index: number) => {
    const row = drafts[index];
    if (row.id) setRemovedIds((prev) => [...prev, row.id!]);
    setDrafts((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const kept = drafts.filter((row) => !isBlank(row));
      // Rows the user emptied out count as deletions, same as removed rows.
      const clearedIds = drafts.filter((row) => isBlank(row) && row.id).map((row) => row.id as string);
      await saveRecords(
        'form_defaults',
        kept.map((row, index) => ({
          ...(row.id ? { id: row.id } : {}),
          category: categoryKey,
          data: row.data,
          sort_order: index,
          is_active: true
        }))
      );
      await deleteRecords('form_defaults', [...removedIds, ...clearedIds]);
      await reload();
      setSavedAt(format(new Date(), 'HH:mm:ss'));
    } finally {
      setSaving(false);
    }
  };

  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const leave = window.confirm('You have unsaved changes on this page. Leave without saving?');
    if (leave) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const handleImport = (importedRows: Record<string, unknown>[]) => {
    setDrafts((prev) => [...prev, ...importedRows.map((data) => ({ data }))]);
    setDirty(true);
  };

  const switchCategory = (key: string) => {
    if (key === categoryKey) return;
    if (dirty && !window.confirm('Discard unsaved changes on this tab?')) return;
    setCategoryKey(key);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Form Defaults"
        subtitle="Preload data once — contacts, standing objectives, aid stations — then pull it into HICS forms with the Load Defaults button on matching tables."
        actions={
          <div className="flex items-center gap-2">
            {savedAt && <span className="text-xs text-slate-500">Saved {savedAt}</span>}
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={16} /> Import CSV / XLSX
            </Button>
            <Button onClick={() => void save()} disabled={saving || !dirty || Object.keys(cellErrors).length > 0}>
              <Save size={16} /> {saving ? 'Saving…' : 'Save Changes'}
            </Button>
          </div>
        }
      />

      <Tabs
        tabs={DEFAULTS_CATEGORIES.map((c) => ({ key: c.key, label: c.label }))}
        active={categoryKey}
        onChange={switchCategory}
      />

      <Card title={category.label} subtitle={category.description}>
        {drafts.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${category.label.toLowerCase()}…`}
                className="pl-9"
              />
            </div>
            <Select value={sortKey} onChange={(e) => setSortKey(e.target.value)} className="w-auto min-w-[160px]">
              {sortOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>{opt.label}</option>
              ))}
            </Select>
          </div>
        )}
        {Object.keys(cellErrors).length > 0 && (
          <div className="rounded-lg border border-red-800 bg-red-950/60 px-4 py-3 text-sm text-red-300">
            Fix {Object.keys(cellErrors).length} invalid {Object.keys(cellErrors).length === 1 ? 'entry' : 'entries'}
            {' '}(marked in red below) before saving.
          </div>
        )}
        {loading ? (
          <Spinner label="Loading defaults…" />
        ) : drafts.length === 0 ? (
          <EmptyState
            title={`No ${category.label.toLowerCase()} preloaded yet`}
            hint="Rows added here become available on the matching HICS form tables during an incident."
            action={<Button variant="secondary" onClick={addRow}><Plus size={15} /> Add Row</Button>}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-700">
            <table className="w-full min-w-max text-sm">
              <thead className="bg-slate-800 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  {category.columns.map((col) => (
                    <th
                      key={col.key}
                      className={cn(
                        'px-2 py-2 text-left font-medium',
                        col.width === 'narrow' ? 'w-24' : col.width === 'wide' ? 'min-w-[220px]' : 'min-w-[140px]'
                      )}
                    >
                      {col.label}
                    </th>
                  ))}
                  <th className="w-10 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/60">
                {displayRows.map(({ row, index }) => (
                  <tr key={row.id ?? `new-${index}`}>
                    {category.columns.map((col) => {
                      const error = cellErrors[`${index}:${col.key}`];
                      return (
                        <td key={col.key} className="px-1 py-1 align-top">
                          <DefaultsCell
                            col={col}
                            value={row.data[col.key]}
                            invalid={Boolean(error)}
                            onChange={(v) => updateCell(index, col.key, v)}
                          />
                          {error && <p className="mt-0.5 text-xs text-red-400">{error}</p>}
                        </td>
                      );
                    })}
                    <td className="px-1 py-1 text-center">
                      <button
                        onClick={() => removeRow(index)}
                        className="rounded p-1.5 text-slate-500 hover:bg-red-900/40 hover:text-red-300"
                        aria-label="Remove row"
                        type="button"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
                {displayRows.length === 0 && drafts.length > 0 && (
                  <tr>
                    <td colSpan={category.columns.length + 1} className="px-3 py-4 text-center text-xs text-slate-500">
                      No rows match “{search}”.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <div className="border-t border-slate-700 p-2">
              <Button variant="ghost" size="sm" onClick={addRow} type="button">
                <Plus size={15} /> Add Row
              </Button>
            </div>
          </div>
        )}
      </Card>

      <ImportDefaultsModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        category={category}
        onImport={handleImport}
      />

      <Card title="Where these defaults appear">
        <ul className="space-y-1 text-sm text-slate-300">
          {category.targets.map((t) => (
            <li key={`${t.template}-${t.field}`}>
              <span className="font-medium text-slate-100">{t.template}</span>
              <span className="text-slate-400"> — Load Defaults on its table while filling the form.</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function DefaultsCell({ col, value, invalid, onChange }: {
  col: TemplateColumn;
  value: unknown;
  invalid?: boolean;
  onChange: (value: unknown) => void;
}) {
  const base = cn(
    'w-full rounded border bg-slate-800/80 px-2 py-1.5 text-sm text-slate-100 focus:outline-none',
    invalid
      ? 'border-red-600 focus:border-red-500'
      : 'border-slate-700 focus:border-brand-500'
  );
  switch (col.type) {
    case 'checkbox':
      return (
        <div className="flex justify-center">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
            className="h-4 w-4 rounded border-slate-500 bg-slate-800 text-brand-600"
          />
        </div>
      );
    case 'select':
      return (
        <select className={base} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          {(col.options ?? []).map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      );
    case 'number':
      return (
        <input
          type="number"
          className={base}
          value={value === undefined || value === null || value === '' ? '' : String(value)}
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        />
      );
    default:
      return <input className={base} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
  }
}
