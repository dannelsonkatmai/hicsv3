// Data-layer guardrail for the no-PHI rule (spec §8): aggregate-only forms and
// boards must never contain patient identifiers. Templates for HICS
// 254/255/259/260 contain no identifier fields by design; this validator adds
// a save-time sweep of free-text values for identifier-shaped content.

const PHI_PATTERNS: Array<{ pattern: RegExp; message: string }> = [
  { pattern: /\b\d{3}-\d{2}-\d{4}\b/, message: 'Content that looks like a Social Security Number' },
  { pattern: /\bMRN\b[:#]?\s*\w+/i, message: 'A medical record number (MRN) reference' },
  { pattern: /\b(date of birth|DOB)\b/i, message: 'A date-of-birth reference' },
  { pattern: /\bpatient name\b/i, message: 'A patient name reference' },
  // Name-shaped text in patient-facing free text: "Pt Mary Johnson", "Patient: J. Smith",
  // honorifics ("Mr./Mrs./Ms./Dr." followed by a name), or "Pt Lastname, Firstname" orders.
  { pattern: /\b(?:pt|patient|px)\b[.:\s]*[a-z]{2,}\s+[a-z]{2,}\b/i, message: 'Text that looks like a patient name (e.g., "Pt Mary Johnson")' },
  { pattern: /\b(?:mr|mrs|ms|dr)\.?\s+[a-z]{2,}\s+[a-z]{2,}\b/i, message: 'Text that looks like a person addressed by name' },
  { pattern: /\b[A-Z][a-z]{1,},\s*[A-Z][a-z]{1,}\b(?:\s*,?\s*(?:F\/?\s*\d{1,2}|\d{1,3}\s*(?:y\/?o|years? old)))?/, message: 'Text that looks like a "Lastname, Firstname" entry' },
  { pattern: /\b(?:f|m)\/\s*\d{1,3}\b|\b\d{1,3}\s*(?:y\/?o|years? old)\b/i, message: 'Text that looks like patient demographics (age/sex shorthand, e.g., "F/54" or "54 yo")' }
];

export interface PhiIssue {
  path: string;
  message: string;
}

export function findPhiIssues(value: unknown, path = ''): PhiIssue[] {
  const issues: PhiIssue[] = [];
  if (typeof value === 'string') {
    for (const { pattern, message } of PHI_PATTERNS) {
      if (pattern.test(value)) issues.push({ path: path || 'value', message });
    }
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => issues.push(...findPhiIssues(item, `${path}[${i}]`)));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      issues.push(...findPhiIssues(v, path ? `${path}.${k}` : k));
    }
  }
  return issues;
}
