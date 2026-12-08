import {
  AuditLogEntry,
  DepositInput,
  DepositRecord,
  UserProfile,
  UserRole,
} from '../types/deposit';
import { DEF_BANKS, DEF_COLLECTORS } from '../utils/constants';
import { LegacyRecordInput, slipNo } from '../utils/formatters';

/**
 * Local Preview Store
 * Mirrors the exact PostgreSQL schema, atomic slip counter, audit log, soft-delete,
 * and Row Level Security (RLS) rules when Supabase env keys are not yet configured.
 */

export interface PreviewAccount extends UserProfile {
  password: string;
}

export interface PreviewDbState {
  accounts: PreviewAccount[];
  collectors: string[];
  banks: string[];
  slipSeq: number;
  records: DepositRecord[];
  auditLogs: AuditLogEntry[];
}

export function createInitialPreviewState(): PreviewDbState {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  return {
    accounts: [
      {
        id: 'u-admin-1',
        email: 'admin@paktaqwa.com',
        username: 'admin',
        fullName: 'Admin',
        role: 'admin',
        isActive: true,
        password: 'Admin@123',
        createdAt: now,
      },
      {
        id: 'u-asst-1',
        email: 'assistant1@paktaqwa.com',
        username: 'assistant1',
        fullName: 'Haroon',
        role: 'assistant',
        isActive: true,
        password: 'Pass@123',
        createdAt: now,
      },
      {
        id: 'u-asst-2',
        email: 'assistant2@paktaqwa.com',
        username: 'assistant2',
        fullName: 'Zubair',
        role: 'assistant',
        isActive: true,
        password: 'Pass@123',
        createdAt: now,
      },
    ],
    collectors: [...DEF_COLLECTORS],
    banks: [...DEF_BANKS],
    slipSeq: 4,
    records: [
      {
        id: 'rec-seed-1',
        slip: 'SLIP-0001',
        slipNumber: 1,
        date: today,
        bank: 'Meezan Bank',
        amount: 250000,
        depositor: 'Al-Noor Travels',
        collector: 'Haroon',
        note: 'Umrah package settlement',
        enteredBy: 'Haroon',
        enteredById: 'u-asst-1',
        deletedAt: null,
        deletedBy: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'rec-seed-2',
        slip: 'SLIP-0002',
        slipNumber: 2,
        date: today,
        bank: 'HBL',
        amount: 175000,
        depositor: 'Madina Enterprises',
        collector: 'Zubair',
        note: 'Ticket batch #14',
        enteredBy: 'Zubair',
        enteredById: 'u-asst-2',
        deletedAt: null,
        deletedBy: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'rec-seed-3',
        slip: 'SLIP-0003',
        slipNumber: 3,
        date: today,
        bank: 'UBL',
        amount: 420000,
        depositor: 'Karwan-e-Hijaz',
        collector: 'Muhammad Huzaifa',
        note: 'Visa processing deposit',
        enteredBy: 'Admin',
        enteredById: 'u-admin-1',
        deletedAt: null,
        deletedBy: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    auditLogs: [
      {
        id: 'aud-seed-1',
        recordId: 'rec-seed-1',
        slip: 'SLIP-0001',
        action: 'INSERT',
        actorId: 'u-asst-1',
        actorName: 'Haroon',
        details: { bank: 'Meezan Bank', amount: 250000, depositor: 'Al-Noor Travels' },
        createdAt: now,
      },
      {
        id: 'aud-seed-2',
        recordId: 'rec-seed-2',
        slip: 'SLIP-0002',
        action: 'INSERT',
        actorId: 'u-asst-2',
        actorName: 'Zubair',
        details: { bank: 'HBL', amount: 175000, depositor: 'Madina Enterprises' },
        createdAt: now,
      },
      {
        id: 'aud-seed-3',
        recordId: 'rec-seed-3',
        slip: 'SLIP-0003',
        action: 'INSERT',
        actorId: 'u-admin-1',
        actorName: 'Admin',
        details: { bank: 'UBL', amount: 420000, depositor: 'Karwan-e-Hijaz' },
        createdAt: now,
      },
    ],
  };
}

export class LocalPreviewStore {
  private state: PreviewDbState;
  private storageKey = 'ptq_preview_central_db_v1';
  private sessionKey = 'ptq_preview_session_uid';
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<() => void>();

  constructor(initial?: PreviewDbState) {
    this.state = initial ? structuredClone(initial) : this.loadFromStorage();
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('ptq_preview_sync');
      this.channel.onmessage = () => {
        this.state = this.loadFromStorage();
        this.emit();
      };
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === this.storageKey) {
          this.state = this.loadFromStorage();
          this.emit();
        }
      });
    }
  }

  private loadFromStorage(): PreviewDbState {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(this.storageKey);
        if (raw) {
          return JSON.parse(raw) as PreviewDbState;
        }
      } catch {
        // fallback to seed
      }
    }
    const seed = createInitialPreviewState();
    this.saveToStorage(seed, false);
    return seed;
  }

  private saveToStorage(state: PreviewDbState = this.state, broadcast = true): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(this.storageKey, JSON.stringify(state));
      } catch {
        // ignore
      }
    }
    if (broadcast) {
      this.channel?.postMessage({ ts: Date.now() });
      this.emit();
    }
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private requireUser(userId: string | null): PreviewAccount {
    if (!userId) throw new Error('Authentication required.');
    const user = this.state.accounts.find((a) => a.id === userId);
    if (!user) throw new Error('User profile not found.');
    if (!user.isActive) throw new Error('Your account has been disabled by Admin.');
    return user;
  }

  private requireAdmin(userId: string | null): PreviewAccount {
    const user = this.requireUser(userId);
    if (user.role !== 'admin') {
      throw new Error('Permission denied: Administrator role required.');
    }
    return user;
  }

  private toPublicProfile(acc: PreviewAccount): UserProfile {
    return {
      id: acc.id,
      email: acc.email,
      username: acc.username,
      fullName: acc.fullName,
      role: acc.role,
      isActive: acc.isActive,
      createdAt: acc.createdAt,
    };
  }

  signIn(identifier: string, password: string): UserProfile {
    const idNorm = identifier.trim().toLowerCase();
    const acc = this.state.accounts.find(
      (a) => a.email.toLowerCase() === idNorm || a.username.toLowerCase() === idNorm
    );
    if (!acc || acc.password !== password) {
      throw new Error('Invalid email/username or password.');
    }
    if (!acc.isActive) {
      throw new Error('Account is disabled. Contact Admin.');
    }
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(this.sessionKey, acc.id);
    }
    return this.toPublicProfile(acc);
  }

  restoreSession(): UserProfile | null {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const uid = window.sessionStorage.getItem(this.sessionKey);
    if (!uid) return null;
    const acc = this.state.accounts.find((a) => a.id === uid);
    if (!acc || !acc.isActive) {
      window.sessionStorage.removeItem(this.sessionKey);
      return null;
    }
    return this.toPublicProfile(acc);
  }

  signOut(): void {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(this.sessionKey);
    }
  }

  getSlipSeq(): number {
    return this.state.slipSeq;
  }

  getCollectors(): string[] {
    return [...this.state.collectors];
  }

  getBanks(): string[] {
    return [...this.state.banks];
  }

  getRecords(actorId: string): DepositRecord[] {
    const user = this.requireUser(actorId);
    // Enforce RLS: Admin gets all (including trashed); Assistant gets ONLY non-deleted records they entered
    if (user.role === 'admin') {
      return [...this.state.records].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return this.state.records
      .filter((r) => !r.deletedAt && r.enteredById === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getAuditLogs(actorId: string): AuditLogEntry[] {
    this.requireAdmin(actorId);
    return [...this.state.auditLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getProfiles(actorId: string): UserProfile[] {
    this.requireAdmin(actorId);
    return this.state.accounts.map((a) => this.toPublicProfile(a));
  }

  createDeposit(actorId: string, input: DepositInput): DepositRecord {
    const user = this.requireUser(actorId);
    if (!input.date || !input.bank.trim() || !input.depositor.trim() || !input.collector.trim() || input.amount <= 0) {
      throw new Error('All required deposit fields must be valid.');
    }

    const seq = this.state.slipSeq;
    const slip = slipNo(seq);
    this.state.slipSeq += 1;

    const now = new Date().toISOString();
    const rec: DepositRecord = {
      id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      slip,
      slipNumber: seq,
      date: input.date,
      bank: input.bank.trim(),
      amount: Math.round(input.amount),
      depositor: input.depositor.trim(),
      collector: input.collector.trim(),
      note: (input.note || '').trim(),
      enteredBy: user.fullName,
      enteredById: user.id,
      deletedAt: null,
      deletedBy: null,
      createdAt: now,
      updatedAt: now,
    };

    this.state.records.unshift(rec);
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      recordId: rec.id,
      slip: rec.slip,
      action: 'INSERT',
      actorId: user.id,
      actorName: user.fullName,
      details: {
        date: rec.date,
        bank: rec.bank,
        amount: rec.amount,
        depositor: rec.depositor,
        collector: rec.collector,
      },
      createdAt: now,
    });
    this.saveToStorage();
    return rec;
  }

  updateDeposit(actorId: string, id: string, input: DepositInput): DepositRecord {
    const admin = this.requireAdmin(actorId);
    const idx = this.state.records.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Record not found.');
    const before = this.state.records[idx];
    const now = new Date().toISOString();

    const updated: DepositRecord = {
      ...before,
      date: input.date,
      bank: input.bank.trim(),
      amount: Math.round(input.amount),
      depositor: input.depositor.trim(),
      collector: input.collector.trim(),
      note: (input.note || '').trim(),
      updatedAt: now,
    };
    this.state.records[idx] = updated;
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      recordId: updated.id,
      slip: updated.slip,
      action: 'UPDATE',
      actorId: admin.id,
      actorName: admin.fullName,
      details: {
        before: {
          date: before.date,
          bank: before.bank,
          amount: before.amount,
          depositor: before.depositor,
          collector: before.collector,
          note: before.note,
        },
        after: {
          date: updated.date,
          bank: updated.bank,
          amount: updated.amount,
          depositor: updated.depositor,
          collector: updated.collector,
          note: updated.note,
        },
      },
      createdAt: now,
    });
    this.saveToStorage();
    return updated;
  }

  softDeleteRecord(actorId: string, id: string): void {
    const admin = this.requireAdmin(actorId);
    const rec = this.state.records.find((r) => r.id === id && !r.deletedAt);
    if (!rec) throw new Error('Active record not found.');
    const now = new Date().toISOString();
    rec.deletedAt = now;
    rec.deletedBy = admin.id;
    rec.updatedAt = now;

    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      recordId: rec.id,
      slip: rec.slip,
      action: 'SOFT_DELETE',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { depositor: rec.depositor, amount: rec.amount, bank: rec.bank },
      createdAt: now,
    });
    this.saveToStorage();
  }

  restoreRecord(actorId: string, id: string): void {
    const admin = this.requireAdmin(actorId);
    const rec = this.state.records.find((r) => r.id === id && r.deletedAt);
    if (!rec) throw new Error('Trashed record not found.');
    const now = new Date().toISOString();
    rec.deletedAt = null;
    rec.deletedBy = null;
    rec.updatedAt = now;

    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      recordId: rec.id,
      slip: rec.slip,
      action: 'RESTORE',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { depositor: rec.depositor, amount: rec.amount },
      createdAt: now,
    });
    this.saveToStorage();
  }

  permanentDeleteRecord(actorId: string, id: string): void {
    const admin = this.requireAdmin(actorId);
    const rec = this.state.records.find((r) => r.id === id);
    if (!rec) throw new Error('Record not found.');
    this.state.records = this.state.records.filter((r) => r.id !== id);
    const now = new Date().toISOString();

    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      recordId: rec.id,
      slip: rec.slip,
      action: 'PERMANENT_DELETE',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { depositor: rec.depositor, amount: rec.amount },
      createdAt: now,
    });
    this.saveToStorage();
  }

  addCollector(actorId: string, name: string): void {
    const admin = this.requireAdmin(actorId);
    const clean = name.trim();
    if (!clean) throw new Error('Collector name is required.');
    if (this.state.collectors.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      throw new Error('Collector already exists.');
    }
    this.state.collectors.push(clean);
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}`,
      recordId: null,
      slip: null,
      action: 'SETTINGS',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { event: 'ADD_COLLECTOR', name: clean },
      createdAt: new Date().toISOString(),
    });
    this.saveToStorage();
  }

  removeCollector(actorId: string, name: string): void {
    const admin = this.requireAdmin(actorId);
    this.state.collectors = this.state.collectors.filter((c) => c !== name);
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}`,
      recordId: null,
      slip: null,
      action: 'SETTINGS',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { event: 'REMOVE_COLLECTOR', name },
      createdAt: new Date().toISOString(),
    });
    this.saveToStorage();
  }

  addBank(actorId: string, name: string): void {
    const admin = this.requireAdmin(actorId);
    const clean = name.trim();
    if (!clean) throw new Error('Bank name is required.');
    if (this.state.banks.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      throw new Error('Bank already exists.');
    }
    this.state.banks.push(clean);
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}`,
      recordId: null,
      slip: null,
      action: 'SETTINGS',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { event: 'ADD_BANK', name: clean },
      createdAt: new Date().toISOString(),
    });
    this.saveToStorage();
  }

  removeBank(actorId: string, name: string): void {
    const admin = this.requireAdmin(actorId);
    this.state.banks = this.state.banks.filter((b) => b !== name);
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}`,
      recordId: null,
      slip: null,
      action: 'SETTINGS',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { event: 'REMOVE_BANK', name },
      createdAt: new Date().toISOString(),
    });
    this.saveToStorage();
  }

  createUser(
    actorId: string,
    payload: { email: string; username: string; fullName: string; password: string; role: UserRole }
  ): UserProfile {
    const admin = this.requireAdmin(actorId);
    const email = payload.email.trim().toLowerCase();
    const username = (payload.username || email.split('@')[0]).trim().toLowerCase();
    const fullName = payload.fullName.trim();
    if (!email || !fullName || payload.password.length < 6) {
      throw new Error('Valid email, name, and password (min 6 chars) are required.');
    }
    if (this.state.accounts.some((a) => a.email === email || a.username === username)) {
      throw new Error('An account with that email or username already exists.');
    }
    const now = new Date().toISOString();
    const acc: PreviewAccount = {
      id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      email,
      username,
      fullName,
      role: payload.role,
      isActive: true,
      password: payload.password,
      createdAt: now,
    };
    this.state.accounts.push(acc);
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}`,
      recordId: null,
      slip: null,
      action: 'USER_MANAGE',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { event: 'CREATE_USER', email, role: payload.role, fullName },
      createdAt: now,
    });
    this.saveToStorage();
    return this.toPublicProfile(acc);
  }

  toggleUserActive(actorId: string, targetUserId: string, isActive: boolean): void {
    const admin = this.requireAdmin(actorId);
    if (targetUserId === admin.id && !isActive) {
      throw new Error('Cannot disable your own admin account.');
    }
    const target = this.state.accounts.find((a) => a.id === targetUserId);
    if (!target) throw new Error('User not found.');
    target.isActive = isActive;
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}`,
      recordId: null,
      slip: null,
      action: 'USER_MANAGE',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { event: isActive ? 'ENABLE_USER' : 'DISABLE_USER', email: target.email },
      createdAt: new Date().toISOString(),
    });
    this.saveToStorage();
  }

  importLegacyRecords(
    actorId: string,
    items: LegacyRecordInput[],
    extraCollectors: string[] = [],
    extraBanks: string[] = []
  ): number {
    const admin = this.requireAdmin(actorId);
    for (const c of extraCollectors) {
      if (c.trim() && !this.state.collectors.includes(c.trim())) {
        this.state.collectors.push(c.trim());
      }
    }
    for (const b of extraBanks) {
      if (b.trim() && !this.state.banks.includes(b.trim())) {
        this.state.banks.push(b.trim());
      }
    }

    const existingSlips = new Set(this.state.records.map((r) => r.slip));
    let imported = 0;
    let maxSeq = this.state.slipSeq - 1;

    for (const item of items) {
      const rawSlip = (item.slip || '').trim();
      const numMatch = rawSlip.replace(/[^0-9]/g, '');
      const slipNumber = numMatch ? parseInt(numMatch, 10) : maxSeq + 1;
      const slip = rawSlip || slipNo(slipNumber);
      if (existingSlips.has(slip)) continue;
      existingSlips.add(slip);
      if (slipNumber > maxSeq) maxSeq = slipNumber;

      const now = new Date().toISOString();
      this.state.records.push({
        id: `rec_imp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        slip,
        slipNumber,
        date: item.date || now.slice(0, 10),
        bank: (item.bank || 'Unknown Bank').trim(),
        amount: Math.max(1, Math.round(Number(item.amount) || 1)),
        depositor: (item.depositor || 'Unknown Depositor').trim(),
        collector: (item.collector || 'Unknown').trim(),
        note: (item.note || '').trim(),
        enteredBy: (item.enteredBy || admin.fullName).trim(),
        enteredById: admin.id,
        deletedAt: null,
        deletedBy: null,
        createdAt: item.createdAt || now,
        updatedAt: now,
      });
      imported += 1;
    }

    this.state.slipSeq = Math.max(this.state.slipSeq, maxSeq + 1);
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}`,
      recordId: null,
      slip: null,
      action: 'IMPORT',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { imported_count: imported },
      createdAt: new Date().toISOString(),
    });
    this.saveToStorage();
    return imported;
  }

  clearAllData(actorId: string): void {
    const admin = this.requireAdmin(actorId);
    this.state.records = [];
    this.state.slipSeq = 1;
    this.state.auditLogs.unshift({
      id: `aud_${Date.now()}`,
      recordId: null,
      slip: null,
      action: 'CLEAR_ALL',
      actorId: admin.id,
      actorName: admin.fullName,
      details: { message: 'All records deleted and slip sequence reset' },
      createdAt: new Date().toISOString(),
    });
    this.saveToStorage();
  }
}
