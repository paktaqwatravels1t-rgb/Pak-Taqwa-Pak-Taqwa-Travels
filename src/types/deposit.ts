export type UserRole = 'admin' | 'assistant';

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface DepositRecord {
  id: string;
  slip: string;
  slipNumber: number;
  date: string;
  bank: string;
  amount: number;
  depositor: string;
  collector: string;
  note: string;
  enteredBy: string;
  enteredById: string | null;
  deletedAt: string | null;
  deletedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AuditAction =
  | 'INSERT'
  | 'UPDATE'
  | 'SOFT_DELETE'
  | 'RESTORE'
  | 'PERMANENT_DELETE'
  | 'IMPORT'
  | 'CLEAR_ALL'
  | 'SETTINGS'
  | 'USER_MANAGE';

export interface AuditLogEntry {
  id: string;
  recordId: string | null;
  slip: string | null;
  action: AuditAction;
  actorId: string | null;
  actorName: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface PendingDeposit {
  localId: string;
  date: string;
  bank: string;
  amount: number;
  depositor: string;
  collector: string;
  note: string;
  createdAt: string;
  retries: number;
  lastError?: string;
}

export interface DepositInput {
  date: string;
  bank: string;
  amount: number;
  depositor: string;
  collector: string;
  note: string;
}

export type DatePreset = '' | 'today' | 'week' | 'month' | 'custom';

export interface FilterState {
  search: string;
  collector: string;
  bank: string;
  enteredBy: string;
  datePreset: DatePreset;
  dateFrom: string;
  dateTo: string;
}

export type ConnectionState = 'online' | 'syncing' | 'offline';

export type ThemeMode = 'light' | 'dark' | 'system';

export type AppView = 'form' | 'records' | 'summary' | 'settings';
