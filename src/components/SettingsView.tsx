import React, { useRef, useState } from 'react';
import {
  AuditLogEntry,
  DepositRecord,
  ThemeMode,
  UserProfile,
  UserRole,
} from '../types/deposit';
import {
  buildCSV,
  formatAuditDetails,
  LegacyRecordInput,
  parseLegacyImportJSON,
  todayISO,
} from '../utils/formatters';
import { saveBlobFile } from '../utils/pdfExport';

interface SettingsViewProps {
  currentUser: UserProfile;
  collectors: string[];
  banks: string[];
  records: DepositRecord[];
  slipSeq: number;
  profiles: UserProfile[];
  auditLogs: AuditLogEntry[];
  theme: ThemeMode;
  onSetTheme: (theme: ThemeMode) => void;
  onAddCollector: (name: string) => Promise<void>;
  onRemoveCollector: (name: string) => void | Promise<void>;
  onAddBank: (name: string) => Promise<void>;
  onRemoveBank: (name: string) => Promise<void>;
  onToggleUserActive: (userId: string, isActive: boolean) => Promise<void>;
  onCreateUser: (payload: {
    email: string;
    username: string;
    fullName: string;
    password: string;
    role: UserRole;
  }) => Promise<void>;
  onImportLegacy: (
    items: LegacyRecordInput[],
    extraCollectors: string[],
    extraBanks: string[]
  ) => Promise<number>;
  onClearAllData: () => void | Promise<void>;
  onToast: (msg: string, type?: 'ok' | 'err' | 'warn') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  collectors,
  banks,
  records,
  slipSeq,
  profiles,
  auditLogs,
  theme,
  onSetTheme,
  onAddCollector,
  onRemoveCollector,
  onAddBank,
  onRemoveBank,
  onToggleUserActive,
  onCreateUser,
  onImportLegacy,
  onClearAllData,
  onToast,
}) => {
  const [newCollector, setNewCollector] = useState('');
  const [newBank, setNewBank] = useState('');

  // Create user form
  const [uEmail, setUEmail] = useState('');
  const [uUsername, setUUsername] = useState('');
  const [uName, setUName] = useState('');
  const [uPass, setUPass] = useState('');
  const [uRole, setURole] = useState<UserRole>('assistant');
  const [creatingUser, setCreatingUser] = useState(false);

  // Import state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [tab, setTab] = useState<'general' | 'users' | 'audit' | 'backup'>('general');

  async function handleAddCollector() {
    const v = newCollector.trim();
    if (!v) return;
    await onAddCollector(v);
    setNewCollector('');
  }

  async function handleAddBank() {
    const v = newBank.trim();
    if (!v) return;
    await onAddBank(v);
    setNewBank('');
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreatingUser(true);
    try {
      await onCreateUser({
        email: uEmail,
        username: uUsername,
        fullName: uName,
        password: uPass,
        role: uRole,
      });
      setUEmail('');
      setUUsername('');
      setUName('');
      setUPass('');
      setURole('assistant');
    } finally {
      setCreatingUser(false);
    }
  }

  function handleFullBackup() {
    const active = records.filter((r) => !r.deletedAt);
    const trashed = records.filter((r) => Boolean(r.deletedAt));
    const jsonPayload = JSON.stringify(
      {
        app: 'Pak Taqwa Deposits',
        exportedAt: new Date().toISOString(),
        slipSeq,
        collectors,
        banks,
        records: active,
        trashedRecords: trashed,
        auditLogs,
      },
      null,
      2
    );

    const okJson = saveBlobFile(
      `PakTaqwa_FullBackup_${todayISO()}.json`,
      jsonPayload,
      'application/json'
    );
    const csvPayload = buildCSV(active);
    const okCsv = saveBlobFile(`PakTaqwa_FullBackup_${todayISO()}.csv`, csvPayload, 'text/csv');

    if (okJson && okCsv) {
      onToast('⬇ Full backup (JSON + CSV) downloaded!', 'ok');
    } else {
      onToast('Backup download failed', 'err');
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = parseLegacyImportJSON(text);
      if (!parsed.records.length && !parsed.collectors.length && !parsed.banks.length) {
        onToast('No records found in the uploaded JSON file.', 'err');
        return;
      }
      const count = await onImportLegacy(parsed.records, parsed.collectors, parsed.banks);
      onToast(`✓ Imported ${count} records into central database!`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to parse JSON file', 'err');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <div className="view-animate">
      <div className="sub-tabs" style={{ marginBottom: 18 }}>
        <button
          type="button"
          className={`sub-tab ${tab === 'general' ? 'active' : ''}`}
          onClick={() => setTab('general')}
        >
          ⚙ Collectors, Banks &amp; Theme
        </button>
        <button
          type="button"
          className={`sub-tab ${tab === 'users' ? 'active' : ''}`}
          onClick={() => setTab('users')}
        >
          👥 Users &amp; Roles ({profiles.length})
        </button>
        <button
          type="button"
          className={`sub-tab ${tab === 'audit' ? 'active' : ''}`}
          onClick={() => setTab('audit')}
        >
          📜 Audit Log ({auditLogs.length})
        </button>
        <button
          type="button"
          className={`sub-tab ${tab === 'backup' ? 'active' : ''}`}
          onClick={() => setTab('backup')}
        >
          💾 Backup &amp; Import
        </button>
      </div>

      {tab === 'general' && (
        <div className="card" style={{ maxWidth: 620 }}>
          <div className="card-header">
            <div className="card-title">
              <div className="ct-icon">⚙</div> Settings
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {/* Collectors */}
            <div>
              <div className="label" style={{ marginBottom: 10 }}>
                👤 Collectors
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {collectors.map((c) => (
                  <div className="settings-item" key={c}>
                    <span className="settings-item-name">👤 {c}</span>
                    <button
                      type="button"
                      className="icon-btn del"
                      aria-label={`Remove collector ${c}`}
                      onClick={() => onRemoveCollector(c)}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <input
                  className="input"
                  type="text"
                  placeholder="Add new collector…"
                  value={newCollector}
                  onChange={(e) => setNewCollector(e.target.value)}
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={handleAddCollector}>
                  + Add
                </button>
              </div>
            </div>

            {/* Banks */}
            <div>
              <div className="label" style={{ marginBottom: 10 }}>
                🏦 Banks
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {banks.map((b) => (
                  <div className="settings-item" key={b}>
                    <span className="settings-item-name">🏦 {b}</span>
                    <button
                      type="button"
                      className="icon-btn del"
                      aria-label={`Remove bank ${b}`}
                      onClick={() => onRemoveBank(b)}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <input
                  className="input"
                  type="text"
                  placeholder="Add new bank…"
                  value={newBank}
                  onChange={(e) => setNewBank(e.target.value)}
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={handleAddBank}>
                  + Add
                </button>
              </div>
            </div>

            {/* Theme */}
            <div>
              <div className="label" style={{ marginBottom: 10 }}>
                🎨 Theme
              </div>
              <div className="theme-chips">
                <button
                  type="button"
                  className={`tc ${theme === 'light' ? 'on' : ''}`}
                  onClick={() => onSetTheme('light')}
                >
                  ☀ Light
                </button>
                <button
                  type="button"
                  className={`tc ${theme === 'dark' ? 'on' : ''}`}
                  onClick={() => onSetTheme('dark')}
                >
                  🌙 Dark
                </button>
                <button
                  type="button"
                  className={`tc ${theme === 'system' ? 'on' : ''}`}
                  onClick={() => onSetTheme('system')}
                >
                  ⊡ System
                </button>
              </div>
            </div>

            {/* Clear All */}
            <div style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <button type="button" className="btn btn-danger" onClick={onClearAllData}>
                🗑 Delete All Data
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="summary-grid">
          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <div className="ct-icon">👥</div> Authorized Accounts
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {profiles.map((p) => (
                <div className="settings-item" key={p.id} style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      {p.fullName}{' '}
                      <span className={`role-tag ${p.role === 'assistant' ? 'assistant' : ''}`}>
                        {p.role}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--fg-muted)' }}>
                      {p.email} {p.username ? `(@${p.username})` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: p.isActive ? 'var(--green)' : 'var(--red)',
                      }}
                    >
                      {p.isActive ? 'Active' : 'Disabled'}
                    </span>
                    {p.id !== currentUser.id && (
                      <button
                        type="button"
                        className={`btn btn-sm ${p.isActive ? 'btn-danger' : 'btn-secondary'}`}
                        onClick={() => onToggleUserActive(p.id, !p.isActive)}
                      >
                        {p.isActive ? 'Disable' : 'Enable'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <div className="ct-icon">➕</div> Create Assistant / Admin Account
              </div>
            </div>
            <form
              onSubmit={handleCreateUser}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div className="field">
                <label className="label" htmlFor="new-u-name">Full Name</label>
                <input
                  id="new-u-name"
                  className="input"
                  type="text"
                  placeholder="e.g. Muhammad Huzaifa"
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="new-u-email">Email</label>
                <input
                  id="new-u-email"
                  className="input"
                  type="email"
                  placeholder="assistant3@paktaqwa.com"
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="new-u-username">Username</label>
                <input
                  id="new-u-username"
                  className="input"
                  type="text"
                  placeholder="assistant3"
                  value={uUsername}
                  onChange={(e) => setUUsername(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="new-u-pass">Password (min 6 chars)</label>
                <input
                  id="new-u-pass"
                  className="input"
                  type="password"
                  value={uPass}
                  onChange={(e) => setUPass(e.target.value)}
                  minLength={6}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="new-u-role">Role</label>
                <select
                  id="new-u-role"
                  className="input"
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as UserRole)}
                >
                  <option value="assistant">Assistant (Add &amp; view own slips only)</option>
                  <option value="admin">Admin (Full access)</option>
                </select>
              </div>
              <button type="submit" className="btn btn-primary" disabled={creatingUser}>
                {creatingUser ? 'Creating…' : '+ Create Account'}
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <div className="ct-icon">📜</div> Audit Log
            </div>
          </div>
          <div className="table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Slip #</th>
                  <th>User</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {!auditLogs.length ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: 32, color: 'var(--fg-muted)' }}>
                      No audit activity recorded yet
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: 'var(--fg-muted)' }}>
                        {new Date(log.createdAt).toLocaleString('en-PK')}
                      </td>
                      <td>
                        <span className="collector-pill">{log.action}</span>
                      </td>
                      <td className="td-slip">{log.slip || '—'}</td>
                      <td>
                        <strong>{log.actorName}</strong>
                      </td>
                      <td style={{ fontSize: 12, color: 'var(--fg-2)' }}>
                        {formatAuditDetails(log)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="summary-grid">
          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <div className="ct-icon">⬇</div> Full Database Backup
              </div>
            </div>
            <p style={{ fontSize: 13, color: 'var(--fg-muted)', marginBottom: 18 }}>
              Download a complete snapshot of all active deposits, trashed records, collectors,
              banks, and audit logs as both <strong>JSON</strong> and <strong>CSV</strong> in one
              click.
            </p>
            <button type="button" className="btn btn-primary" onClick={handleFullBackup}>
              ⬇ Download Full Backup (JSON + CSV)
            </button>
          </div>

          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <div className="ct-icon">⬆</div> One-Time Legacy JSON Import
              </div>
            </div>
            <p style={{ fontSize: 13, color: 'var(--fg-muted)', marginBottom: 18 }}>
              Upload JSON exported from the previous localStorage version (either an array of{' '}
              <code>ptq2_records</code> or a full backup object). Duplicate slip numbers are skipped
              automatically.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              style={{ display: 'none' }}
              id="legacy-json-upload"
            />
            <button
              type="button"
              className="btn btn-secondary"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
            >
              {importing ? 'Importing…' : '⬆ Upload Legacy JSON File'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
