import { AuditLogEntry, DepositRecord, FilterState } from '../types/deposit';

export function slipNo(n: number): string {
  return 'SLIP-' + String(n).padStart(4, '0');
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function fmtRs(n: number | null | undefined): string {
  return n != null ? 'Rs. ' + Number(n).toLocaleString('en-PK') : '—';
}

export function initials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function toWords(n: number): string {
  if (!n || n <= 0) return '';
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];
  function h(x: number): string {
    if (x === 0) return '';
    if (x < 20) return ones[x] + ' ';
    if (x < 100)
      return tens[Math.floor(x / 10)] + ' ' + (ones[x % 10] ? ones[x % 10] + ' ' : '');
    return ones[Math.floor(x / 100)] + ' Hundred ' + (x % 100 ? h(x % 100) : '');
  }
  let s = '';
  let r = Math.floor(n);
  if (r >= 10000000) {
    s += h(Math.floor(r / 10000000)) + 'Crore ';
    r %= 10000000;
  }
  if (r >= 100000) {
    s += h(Math.floor(r / 100000)) + 'Lakh ';
    r %= 100000;
  }
  if (r >= 1000) {
    s += h(Math.floor(r / 1000)) + 'Thousand ';
    r %= 1000;
  }
  s += h(r);
  return s.trim() + ' Rupees Only';
}

export function filterRecords(
  records: DepositRecord[],
  filters: FilterState,
  options: { showTrash?: boolean; referenceDate?: Date } = {}
): DepositRecord[] {
  const showTrash = Boolean(options.showTrash);
  const now = options.referenceDate || new Date();
  const todayStr = now.toISOString().slice(0, 10);

  let res = records.filter((r) => (showTrash ? Boolean(r.deletedAt) : !r.deletedAt));

  const q = filters.search.trim().toLowerCase();
  if (q) {
    res = res.filter(
      (r) =>
        r.depositor.toLowerCase().includes(q) ||
        r.bank.toLowerCase().includes(q) ||
        r.slip.toLowerCase().includes(q) ||
        String(r.amount).includes(q) ||
        (r.collector || '').toLowerCase().includes(q) ||
        (r.enteredBy || '').toLowerCase().includes(q) ||
        (r.note || '').toLowerCase().includes(q)
    );
  }

  if (filters.collector) {
    res = res.filter((r) => r.collector === filters.collector);
  }
  if (filters.bank) {
    res = res.filter((r) => r.bank === filters.bank);
  }
  if (filters.enteredBy) {
    res = res.filter((r) => r.enteredBy === filters.enteredBy);
  }

  if (filters.datePreset === 'today') {
    res = res.filter((r) => r.date === todayStr);
  } else if (filters.datePreset === 'week') {
    const w = new Date(now);
    w.setDate(w.getDate() - 7);
    const weekStr = w.toISOString().slice(0, 10);
    res = res.filter((r) => r.date >= weekStr && r.date <= todayStr);
  } else if (filters.datePreset === 'month') {
    const m = new Date(now);
    m.setDate(m.getDate() - 30);
    const monthStr = m.toISOString().slice(0, 10);
    res = res.filter((r) => r.date >= monthStr && r.date <= todayStr);
  } else if (filters.datePreset === 'custom') {
    if (filters.dateFrom) {
      res = res.filter((r) => r.date >= filters.dateFrom);
    }
    if (filters.dateTo) {
      res = res.filter((r) => r.date <= filters.dateTo);
    }
  }

  return res;
}

export function buildCSV(records: DepositRecord[]): string {
  const rows: (string | number)[][] = [
    [
      'Slip No',
      'Date',
      'Depositor',
      'Amount',
      'Bank',
      'Collected By',
      'Entered By',
      'Note',
      'Created At',
    ],
  ];
  for (const r of records) {
    rows.push([
      r.slip,
      r.date,
      r.depositor,
      r.amount,
      r.bank,
      r.collector,
      r.enteredBy || '',
      r.note || '',
      r.createdAt,
    ]);
  }
  return (
    '\ufeff' +
    rows
      .map((row) =>
        row.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(',')
      )
      .join('\n')
  );
}

export interface LegacyRecordInput {
  slip?: string;
  date?: string;
  bank?: string;
  amount?: number;
  depositor?: string;
  collector?: string;
  note?: string;
  enteredBy?: string;
  createdAt?: string;
}

export interface ParsedLegacyBackup {
  records: LegacyRecordInput[];
  collectors: string[];
  banks: string[];
}

export function parseLegacyImportJSON(rawText: string): ParsedLegacyBackup {
  const parsed = JSON.parse(rawText);
  if (Array.isArray(parsed)) {
    return {
      records: parsed.filter((x) => x && typeof x === 'object'),
      collectors: [],
      banks: [],
    };
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const recs = Array.isArray(obj.records) ? obj.records : [];
    const cols = Array.isArray(obj.collectors)
      ? obj.collectors.filter((x): x is string => typeof x === 'string')
      : [];
    const bks = Array.isArray(obj.banks)
      ? obj.banks.filter((x): x is string => typeof x === 'string')
      : [];
    return {
      records: recs.filter((x): x is LegacyRecordInput => Boolean(x && typeof x === 'object')),
      collectors: cols,
      banks: bks,
    };
  }
  throw new Error('Invalid JSON backup format. Expected an array of records or a backup object.');
}

export function formatAuditDetails(log: AuditLogEntry): string {
  const d = log.details || {};
  switch (log.action) {
    case 'INSERT': {
      const parts = [
        typeof d.depositor === 'string' ? d.depositor : '',
        typeof d.amount === 'number' ? fmtRs(d.amount) : '',
        typeof d.bank === 'string' ? d.bank : '',
        typeof d.collector === 'string' ? `Collector: ${d.collector}` : '',
      ].filter(Boolean);
      return parts.join(' · ') || 'New deposit recorded';
    }
    case 'UPDATE': {
      const before = (d.before && typeof d.before === 'object' ? d.before : {}) as Record<string, unknown>;
      const after = (d.after && typeof d.after === 'object' ? d.after : {}) as Record<string, unknown>;
      const changes: string[] = [];
      const labels: Record<string, string> = {
        depositor: 'Depositor',
        amount: 'Amount',
        bank: 'Bank',
        collector: 'Collector',
        date: 'Date',
        note: 'Note',
      };
      for (const key of Object.keys(labels)) {
        if (before[key] !== after[key]) {
          const prev =
            key === 'amount' && typeof before[key] === 'number'
              ? fmtRs(before[key] as number)
              : String(before[key] ?? '—');
          const next =
            key === 'amount' && typeof after[key] === 'number'
              ? fmtRs(after[key] as number)
              : String(after[key] ?? '—');
          changes.push(`${labels[key]}: ${prev} → ${next}`);
        }
      }
      return changes.length ? changes.join(' · ') : 'Record updated';
    }
    case 'SOFT_DELETE': {
      const parts = [
        'Moved to Trash',
        typeof d.depositor === 'string' ? d.depositor : '',
        typeof d.amount === 'number' ? fmtRs(d.amount) : '',
      ].filter(Boolean);
      return parts.join(' · ');
    }
    case 'RESTORE': {
      const parts = [
        'Restored from Trash',
        typeof d.depositor === 'string' ? d.depositor : '',
        typeof d.amount === 'number' ? fmtRs(d.amount) : '',
      ].filter(Boolean);
      return parts.join(' · ');
    }
    case 'PERMANENT_DELETE': {
      const parts = [
        'Permanently deleted',
        typeof d.depositor === 'string' ? d.depositor : '',
        typeof d.amount === 'number' ? fmtRs(d.amount) : '',
      ].filter(Boolean);
      return parts.join(' · ');
    }
    case 'IMPORT': {
      const count = d.imported_count ?? d.count ?? 0;
      return `Imported ${count} legacy deposit record(s)`;
    }
    case 'CLEAR_ALL': {
      return typeof d.message === 'string'
        ? d.message
        : 'All records cleared and slip sequence reset';
    }
    case 'SETTINGS': {
      const ev = String(d.event || '');
      const name = String(d.name || '');
      if (ev === 'ADD_COLLECTOR') return `Added collector: ${name}`;
      if (ev === 'REMOVE_COLLECTOR') return `Removed collector: ${name}`;
      if (ev === 'ADD_BANK') return `Added bank: ${name}`;
      if (ev === 'REMOVE_BANK') return `Removed bank: ${name}`;
      return name ? `${ev}: ${name}` : 'Settings updated';
    }
    case 'USER_MANAGE': {
      const ev = String(d.event || '');
      const email = String(d.email || '');
      if (ev === 'CREATE_USER') {
        return `Created ${String(d.role || 'user')} account: ${String(d.fullName || email)} (${email})`;
      }
      if (ev === 'DISABLE_USER') return `Disabled account: ${email}`;
      if (ev === 'ENABLE_USER') return `Enabled account: ${email}`;
      return email || 'User permissions updated';
    }
    default: {
      const entries = Object.entries(d).map(([k, v]) => `${k}: ${String(v)}`);
      return entries.join(' · ') || '—';
    }
  }
}
