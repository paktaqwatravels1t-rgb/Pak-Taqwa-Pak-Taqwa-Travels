import { RealtimeChannel } from '@supabase/supabase-js';
import {
  AuditLogEntry,
  ConnectionState,
  DepositInput,
  DepositRecord,
  UserProfile,
  UserRole,
} from '../types/deposit';
import { LegacyRecordInput } from '../utils/formatters';
import { LocalPreviewStore } from './localPreviewDb';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export interface AppDataSnapshot {
  records: DepositRecord[];
  collectors: string[];
  banks: string[];
  slipSeq: number;
  auditLogs: AuditLogEntry[];
  profiles: UserProfile[];
}

function mapSupabaseRecord(row: Record<string, unknown>): DepositRecord {
  return {
    id: String(row.id),
    slip: String(row.slip),
    slipNumber: Number(row.slip_number ?? 0),
    date: String(row.date),
    bank: String(row.bank),
    amount: Number(row.amount),
    depositor: String(row.depositor),
    collector: String(row.collector),
    note: String(row.note ?? ''),
    enteredBy: String(row.entered_by ?? ''),
    enteredById: row.entered_by_id ? String(row.entered_by_id) : null,
    deletedAt: row.deleted_at ? String(row.deleted_at) : null,
    deletedBy: row.deleted_by ? String(row.deleted_by) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at ?? row.created_at),
  };
}

function mapSupabaseProfile(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    email: String(row.email),
    username: String(row.username ?? ''),
    fullName: String(row.full_name),
    role: row.role === 'admin' ? 'admin' : 'assistant',
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
  };
}

function mapSupabaseAudit(row: Record<string, unknown>): AuditLogEntry {
  return {
    id: String(row.id),
    recordId: row.record_id ? String(row.record_id) : null,
    slip: row.slip ? String(row.slip) : null,
    action: String(row.action) as AuditLogEntry['action'],
    actorId: row.actor_id ? String(row.actor_id) : null,
    actorName: String(row.actor_name ?? ''),
    details: (row.details && typeof row.details === 'object' ? row.details : {}) as Record<
      string,
      unknown
    >,
    createdAt: String(row.created_at),
  };
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('load failed')
  );
}

const previewStore = new LocalPreviewStore();

export const dbService = {
  isCloudMode(): boolean {
    return isSupabaseConfigured;
  },

  async restoreSession(): Promise<UserProfile | null> {
    const sb = getSupabaseClient();
    if (!sb) {
      return previewStore.restoreSession();
    }

    const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
    if (sessionErr || !sessionData.session?.user) return null;

    const uid = sessionData.session.user.id;
    const { data: profileRow, error: profileErr } = await sb
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .single();

    if (profileErr || !profileRow || !profileRow.is_active) {
      await sb.auth.signOut();
      return null;
    }

    return mapSupabaseProfile(profileRow as Record<string, unknown>);
  },

  async signIn(identifier: string, password: string): Promise<UserProfile> {
    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      throw new Error('Please enter both email/username and password.');
    }

    const sb = getSupabaseClient();
    if (!sb) {
      return previewStore.signIn(cleanId, password);
    }

    let email = cleanId;
    if (!cleanId.includes('@')) {
      const { data: resolved, error: resolveErr } = await sb.rpc('resolve_login_email', {
        p_identifier: cleanId,
      });
      if (resolveErr || !resolved) {
        throw new Error('Invalid email/username or password.');
      }
      email = String(resolved);
    }

    const { data: authData, error: authErr } = await sb.auth.signInWithPassword({
      email,
      password,
    });
    if (authErr || !authData.user) {
      throw new Error(authErr?.message || 'Invalid email/username or password.');
    }

    const { data: profileRow, error: profileErr } = await sb
      .from('profiles')
      .select('*')
      .eq('id', authData.user.id)
      .single();

    if (profileErr || !profileRow) {
      await sb.auth.signOut();
      throw new Error('User profile not found. Ask Admin to add your profile in SQL.');
    }

    if (!profileRow.is_active) {
      await sb.auth.signOut();
      throw new Error('Your account has been disabled by Admin.');
    }

    return mapSupabaseProfile(profileRow as Record<string, unknown>);
  },

  async signOut(): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.signOut();
      return;
    }
    await sb.auth.signOut();
  },

  async fetchSnapshot(user: UserProfile): Promise<AppDataSnapshot> {
    const sb = getSupabaseClient();
    if (!sb) {
      return {
        records: previewStore.getRecords(user.id),
        collectors: previewStore.getCollectors(),
        banks: previewStore.getBanks(),
        slipSeq: previewStore.getSlipSeq(),
        auditLogs: user.role === 'admin' ? previewStore.getAuditLogs(user.id) : [],
        profiles: user.role === 'admin' ? previewStore.getProfiles(user.id) : [],
      };
    }

    const [recRes, colRes, bankRes, setRes] = await Promise.all([
      sb.from('records').select('*').order('created_at', { ascending: false }),
      sb.from('collectors').select('name').order('sort_order', { ascending: true }).order('name'),
      sb.from('banks').select('name').order('sort_order', { ascending: true }).order('name'),
      sb.from('app_settings').select('slip_seq').eq('key', 'global').maybeSingle(),
    ]);

    if (recRes.error) throw new Error(recRes.error.message);
    if (colRes.error) throw new Error(colRes.error.message);
    if (bankRes.error) throw new Error(bankRes.error.message);

    let auditLogs: AuditLogEntry[] = [];
    let profiles: UserProfile[] = [];

    if (user.role === 'admin') {
      const [audRes, profRes] = await Promise.all([
        sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(250),
        sb.from('profiles').select('*').order('created_at', { ascending: true }),
      ]);
      if (!audRes.error && audRes.data) {
        auditLogs = audRes.data.map((r) => mapSupabaseAudit(r as Record<string, unknown>));
      }
      if (!profRes.error && profRes.data) {
        profiles = profRes.data.map((r) => mapSupabaseProfile(r as Record<string, unknown>));
      }
    }

    return {
      records: (recRes.data || []).map((r) => mapSupabaseRecord(r as Record<string, unknown>)),
      collectors: (colRes.data || []).map((c) => String(c.name)),
      banks: (bankRes.data || []).map((b) => String(b.name)),
      slipSeq: Number(setRes.data?.slip_seq ?? 1),
      auditLogs,
      profiles,
    };
  },

  subscribeRealtime(
    user: UserProfile,
    onDataChanged: () => void,
    onStatusChange: (status: ConnectionState) => void
  ): () => void {
    const sb = getSupabaseClient();
    if (!sb) {
      onStatusChange(
        typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
      );
      return previewStore.subscribe(() => {
        onStatusChange('syncing');
        onDataChanged();
        setTimeout(() => {
          onStatusChange(
            typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
          );
        }, 900);
      });
    }

    onStatusChange('syncing');
    const channel: RealtimeChannel = sb
      .channel(`ptq_live_${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, () => {
        onDataChanged();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'collectors' }, () => {
        onDataChanged();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'banks' }, () => {
        onDataChanged();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, () => {
        onDataChanged();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
        onDataChanged();
      });

    if (user.role === 'admin') {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'audit_logs' },
        () => {
          onDataChanged();
        }
      );
    }

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        onStatusChange(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
        );
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        onStatusChange('offline');
      }
    });

    return () => {
      sb.removeChannel(channel);
    };
  },

  async createDeposit(user: UserProfile, input: DepositInput): Promise<DepositRecord> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline: No internet connection');
    }
    const sb = getSupabaseClient();
    if (!sb) {
      return previewStore.createDeposit(user.id, input);
    }

    const { data, error } = await sb.rpc('create_deposit', {
      p_date: input.date,
      p_bank: input.bank.trim(),
      p_amount: Math.round(input.amount),
      p_depositor: input.depositor.trim(),
      p_collector: input.collector.trim(),
      p_note: input.note.trim(),
    });

    if (error) throw new Error(error.message);
    return mapSupabaseRecord(data as Record<string, unknown>);
  },

  async updateDeposit(user: UserProfile, id: string, input: DepositInput): Promise<DepositRecord> {
    const sb = getSupabaseClient();
    if (!sb) {
      return previewStore.updateDeposit(user.id, id, input);
    }
    const { data, error } = await sb.rpc('update_deposit', {
      p_id: id,
      p_date: input.date,
      p_bank: input.bank.trim(),
      p_amount: Math.round(input.amount),
      p_depositor: input.depositor.trim(),
      p_collector: input.collector.trim(),
      p_note: input.note.trim(),
    });
    if (error) throw new Error(error.message);
    return mapSupabaseRecord(data as Record<string, unknown>);
  },

  async softDeleteRecord(user: UserProfile, id: string): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.softDeleteRecord(user.id, id);
      return;
    }
    const { error } = await sb.rpc('soft_delete_record', { p_id: id });
    if (error) throw new Error(error.message);
  },

  async restoreRecord(user: UserProfile, id: string): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.restoreRecord(user.id, id);
      return;
    }
    const { error } = await sb.rpc('restore_record', { p_id: id });
    if (error) throw new Error(error.message);
  },

  async permanentDeleteRecord(user: UserProfile, id: string): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.permanentDeleteRecord(user.id, id);
      return;
    }
    const { error } = await sb.rpc('permanent_delete_record', { p_id: id });
    if (error) throw new Error(error.message);
  },

  async addCollector(user: UserProfile, name: string): Promise<void> {
    const clean = name.trim();
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.addCollector(user.id, clean);
      return;
    }
    const { error } = await sb.from('collectors').insert({ name: clean, sort_order: 99 });
    if (error) throw new Error(error.message);
  },

  async removeCollector(user: UserProfile, name: string): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.removeCollector(user.id, name);
      return;
    }
    const { error } = await sb.from('collectors').delete().eq('name', name);
    if (error) throw new Error(error.message);
  },

  async addBank(user: UserProfile, name: string): Promise<void> {
    const clean = name.trim();
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.addBank(user.id, clean);
      return;
    }
    const { error } = await sb.from('banks').insert({ name: clean, sort_order: 99 });
    if (error) throw new Error(error.message);
  },

  async removeBank(user: UserProfile, name: string): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.removeBank(user.id, name);
      return;
    }
    const { error } = await sb.from('banks').delete().eq('name', name);
    if (error) throw new Error(error.message);
  },

  async toggleUserActive(
    user: UserProfile,
    targetUserId: string,
    isActive: boolean
  ): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.toggleUserActive(user.id, targetUserId, isActive);
      return;
    }
    const { error } = await sb
      .from('profiles')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq('id', targetUserId);
    if (error) throw new Error(error.message);
    await sb.from('audit_logs').insert({
      action: 'USER_MANAGE',
      actor_id: user.id,
      actor_name: user.fullName,
      details: { event: isActive ? 'ENABLE_USER' : 'DISABLE_USER', target_id: targetUserId },
    });
  },

  async createUser(
    user: UserProfile,
    payload: {
      email: string;
      username: string;
      fullName: string;
      password: string;
      role: UserRole;
    }
  ): Promise<{ createdVia: 'edge' | 'preview' }> {
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.createUser(user.id, payload);
      return { createdVia: 'preview' };
    }

    const { data, error } = await sb.functions.invoke('admin-users', {
      body: {
        action: 'create_user',
        email: payload.email,
        username: payload.username,
        full_name: payload.fullName,
        password: payload.password,
        role: payload.role,
      },
    });

    if (error) {
      throw new Error(
        'To create accounts directly from the UI, deploy the "admin-users" Supabase Edge Function (see SUPABASE_SETUP.md), or add the user in Supabase Dashboard -> Authentication -> Users.'
      );
    }
    if (data && typeof data === 'object' && 'error' in data && data.error) {
      throw new Error(String(data.error));
    }
    return { createdVia: 'edge' };
  },

  async importLegacyBackup(
    user: UserProfile,
    items: LegacyRecordInput[],
    extraCollectors: string[] = [],
    extraBanks: string[] = []
  ): Promise<number> {
    const sb = getSupabaseClient();
    if (!sb) {
      return previewStore.importLegacyRecords(user.id, items, extraCollectors, extraBanks);
    }

    for (const c of extraCollectors) {
      if (c.trim()) {
        await sb.from('collectors').upsert({ name: c.trim() }, { onConflict: 'name' });
      }
    }
    for (const b of extraBanks) {
      if (b.trim()) {
        await sb.from('banks').upsert({ name: b.trim() }, { onConflict: 'name' });
      }
    }

    const { data, error } = await sb.rpc('import_legacy_records', {
      p_records: items,
    });
    if (error) throw new Error(error.message);
    return Number(data ?? 0);
  },

  async clearAllData(user: UserProfile): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) {
      previewStore.clearAllData(user.id);
      return;
    }
    const { error } = await sb.rpc('admin_clear_all_data');
    if (error) throw new Error(error.message);
  },
};
