import { useCallback, useEffect, useRef, useState } from 'react';
import { DepositForm } from './components/DepositForm';
import { LoginScreen } from './components/LoginScreen';
import { ConfirmModal, EditRecordModal, SlipModal } from './components/Modals';
import { RecordsView } from './components/RecordsView';
import { SettingsView } from './components/SettingsView';
import { SummaryView } from './components/SummaryView';
import { dbService, isLikelyNetworkError } from './services/dbService';
import {
  enqueueOfflineDeposit,
  flushOfflineQueue,
  loadOfflineQueue,
} from './services/offlineQueue';
import {
  AppView,
  AuditLogEntry,
  ConnectionState,
  DepositInput,
  DepositRecord,
  PendingDeposit,
  ThemeMode,
  UserProfile,
  UserRole,
} from './types/deposit';
import { DEF_BANKS, DEF_COLLECTORS, LOGO_DATA_URI } from './utils/constants';
import { initials, LegacyRecordInput } from './utils/formatters';
import { exportSlipPDF } from './utils/pdfExport';

const VIEW_META: Record<AppView, { title: string; badge: string }> = {
  form: { title: 'New Deposit', badge: 'FORM' },
  records: { title: 'All Records', badge: 'RECORDS' },
  summary: { title: 'Summary', badge: 'REPORT' },
  settings: { title: 'Settings', badge: 'CONFIG' },
};

const THEME_KEY = 'ptq_ui_theme';

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState<AppView>('form');

  const [records, setRecords] = useState<DepositRecord[]>([]);
  const [collectors, setCollectors] = useState<string[]>(DEF_COLLECTORS);
  const [banks, setBanks] = useState<string[]>(DEF_BANKS);
  const [slipSeq, setSlipSeq] = useState<number>(1);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);

  const [connectionState, setConnectionState] = useState<ConnectionState>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );
  const [pendingQueue, setPendingQueue] = useState<PendingDeposit[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);

  const [viewSlip, setViewSlip] = useState<DepositRecord | null>(null);
  const [editRecord, setEditRecord] = useState<DepositRecord | null>(null);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    }
    return 'system';
  });

  const [toastState, setToastState] = useState<{
    msg: string;
    type: 'ok' | 'err' | 'warn';
  } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);

  const showToast = useCallback((msg: string, type: 'ok' | 'err' | 'warn' = 'ok') => {
    setToastState({ msg, type });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      setToastState(null);
    }, 3500);
  }, []);

  // Apply theme attribute to <html>
  useEffect(() => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
    }
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Restore user session on initial mount
  useEffect(() => {
    let active = true;
    dbService
      .restoreSession()
      .then((restored) => {
        if (!active) return;
        setUser(restored);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshData = useCallback(async (currentUser: UserProfile) => {
    try {
      const snap = await dbService.fetchSnapshot(currentUser);
      setRecords(snap.records);
      setCollectors(snap.collectors.length ? snap.collectors : DEF_COLLECTORS);
      setBanks(snap.banks.length ? snap.banks : DEF_BANKS);
      setSlipSeq(snap.slipSeq);
      setAuditLogs(snap.auditLogs);
      setProfiles(snap.profiles);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        setConnectionState('offline');
      }
    }
  }, []);

  const syncPendingQueue = useCallback(
    async (currentUser: UserProfile): Promise<number> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
      if (syncInFlightRef.current) return 0;
      const currentQueue = loadOfflineQueue(currentUser.id);
      if (!currentQueue.length) {
        setPendingQueue([]);
        return 0;
      }

      syncInFlightRef.current = true;
      setSyncingQueue(true);
      try {
        const res = await flushOfflineQueue(currentUser.id, async (item) => {
          await dbService.createDeposit(currentUser, {
            date: item.date,
            bank: item.bank,
            amount: item.amount,
            depositor: item.depositor,
            collector: item.collector,
            note: item.note,
          });
        });
        setPendingQueue(res.remaining);
        if (res.synced > 0) {
          showToast(
            `✓ Synced ${res.synced} offline ${res.synced === 1 ? 'deposit' : 'deposits'}!`,
            'ok'
          );
          await refreshData(currentUser);
        }
        if (res.failedError) {
          showToast(`Sync paused: ${res.failedError}`, 'warn');
        }
        return res.synced;
      } finally {
        syncInFlightRef.current = false;
        setSyncingQueue(false);
      }
    },
    [refreshData, showToast]
  );

  // Load data, subscribe to real-time updates, and monitor network status when logged in
  useEffect(() => {
    if (!user) return;
    setPendingQueue(loadOfflineQueue(user.id));
    refreshData(user);
    syncPendingQueue(user);

    const unsubscribe = dbService.subscribeRealtime(
      user,
      () => {
        setConnectionState('syncing');
        refreshData(user).finally(() => {
          setTimeout(() => {
            setConnectionState(
              typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
            );
          }, 900);
        });
      },
      (status) => {
        setConnectionState(status);
      }
    );

    const handleOnline = async () => {
      setConnectionState('online');
      const hadQueue = loadOfflineQueue(user.id).length > 0;
      const syncedCount = await syncPendingQueue(user);
      if (!hadQueue && syncedCount === 0) {
        showToast('Back online — Live sync active', 'ok');
      }
      await refreshData(user);
    };
    const handleOffline = () => {
      setConnectionState('offline');
      showToast('Internet disconnected — entries will queue locally', 'warn');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const retryInterval = window.setInterval(() => {
      if (
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        loadOfflineQueue(user.id).length > 0
      ) {
        syncPendingQueue(user);
      }
    }, 15000);

    return () => {
      unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(retryInterval);
    };
  }, [user, refreshData, syncPendingQueue, showToast]);

  // Guard restricted views if role is assistant
  useEffect(() => {
    if (user && user.role !== 'admin' && (activeView === 'summary' || activeView === 'settings')) {
      setActiveView('form');
    }
  }, [user, activeView]);

  async function handleLogin(identifier: string, password: string) {
    const signedIn = await dbService.signIn(identifier, password);
    setUser(signedIn);
    setActiveView('form');
    showToast(`Welcome, ${signedIn.fullName}`, 'ok');
  }

  async function handleSignOut() {
    await dbService.signOut();
    setUser(null);
    setRecords([]);
    setAuditLogs([]);
    setProfiles([]);
    setActiveView('form');
  }

  async function handleSaveDeposit(input: DepositInput) {
    if (!user) return;
    try {
      const created = await dbService.createDeposit(user, input);
      showToast(`✓ Deposit saved — ${created.slip}`, 'ok');
      await refreshData(user);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        const updatedQueue = enqueueOfflineDeposit(
          user.id,
          input,
          'Waiting for internet connection'
        );
        setPendingQueue(updatedQueue);
        setConnectionState('offline');
        showToast(
          'Offline: Deposit saved to retry queue and will sync automatically when back online.',
          'warn'
        );
      } else {
        showToast(err instanceof Error ? err.message : 'Failed to save deposit', 'err');
        throw err;
      }
    }
  }

  async function handleEditSave(id: string, input: DepositInput) {
    if (!user || user.role !== 'admin') return;
    await dbService.updateDeposit(user, id, input);
    showToast('✓ Record updated', 'ok');
    await refreshData(user);
  }

  function requestSoftDelete(rec: DepositRecord) {
    if (!user || user.role !== 'admin') return;
    setConfirmState({
      message: `Move ${rec.slip} (${rec.depositor}) to Trash? You can restore it later from Trash.`,
      confirmLabel: 'Move to Trash',
      onConfirm: async () => {
        await dbService.softDeleteRecord(user, rec.id);
        setConfirmState(null);
        showToast(`${rec.slip} moved to Trash`, 'warn');
        await refreshData(user);
      },
    });
  }

  async function handleRestore(rec: DepositRecord) {
    if (!user || user.role !== 'admin') return;
    await dbService.restoreRecord(user, rec.id);
    showToast(`↺ ${rec.slip} restored`, 'ok');
    await refreshData(user);
  }

  function requestPermanentDelete(rec: DepositRecord) {
    if (!user || user.role !== 'admin') return;
    setConfirmState({
      message: `Permanently delete ${rec.slip}? This cannot be undone.`,
      confirmLabel: 'Delete Forever',
      onConfirm: async () => {
        await dbService.permanentDeleteRecord(user, rec.id);
        setConfirmState(null);
        showToast(`${rec.slip} permanently deleted`, 'err');
        await refreshData(user);
      },
    });
  }

  async function handleAddCollector(name: string) {
    if (!user) return;
    try {
      await dbService.addCollector(user, name);
      showToast(`Collector added: ${name}`, 'ok');
      await refreshData(user);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add collector', 'err');
    }
  }

  function handleRemoveCollector(name: string) {
    if (!user) return;
    setConfirmState({
      message: `Remove collector "${name}"?`,
      confirmLabel: 'Remove',
      onConfirm: async () => {
        await dbService.removeCollector(user, name);
        setConfirmState(null);
        showToast(`Collector removed: ${name}`, 'warn');
        await refreshData(user);
      },
    });
  }

  async function handleAddBank(name: string) {
    if (!user) return;
    try {
      await dbService.addBank(user, name);
      showToast(`Bank added: ${name}`, 'ok');
      await refreshData(user);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add bank', 'err');
    }
  }

  async function handleRemoveBank(name: string) {
    if (!user) return;
    await dbService.removeBank(user, name);
    showToast(`Bank removed: ${name}`, 'warn');
    await refreshData(user);
  }

  async function handleToggleUserActive(targetId: string, isActive: boolean) {
    if (!user) return;
    try {
      await dbService.toggleUserActive(user, targetId, isActive);
      showToast(isActive ? 'User enabled' : 'User disabled', 'ok');
      await refreshData(user);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update user', 'err');
    }
  }

  async function handleCreateUser(payload: {
    email: string;
    username: string;
    fullName: string;
    password: string;
    role: UserRole;
  }) {
    if (!user) return;
    try {
      await dbService.createUser(user, payload);
      showToast(`Account created for ${payload.fullName}`, 'ok');
      await refreshData(user);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create account', 'err');
    }
  }

  async function handleImportLegacy(
    items: LegacyRecordInput[],
    extraCollectors: string[],
    extraBanks: string[]
  ): Promise<number> {
    if (!user) return 0;
    const count = await dbService.importLegacyBackup(user, items, extraCollectors, extraBanks);
    await refreshData(user);
    return count;
  }

  function handleClearAllData() {
    if (!user) return;
    setConfirmState({
      message: 'Delete ALL deposit records and reset slip counter to SLIP-0001? This cannot be undone.',
      confirmLabel: 'Delete All',
      onConfirm: async () => {
        await dbService.clearAllData(user);
        setConfirmState(null);
        showToast('All records deleted', 'err');
        await refreshData(user);
      },
    });
  }

  if (authLoading) {
    return (
      <div className="login-screen">
        <div className="login-card" style={{ textAlign: 'center' }}>
          <div className="login-logo-box">
            <img src={LOGO_DATA_URI} alt="Pak Taqwa" />
          </div>
          <p style={{ color: 'var(--fg-muted)', fontWeight: 600 }}>Loading Pak Taqwa Deposits…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen isCloudMode={dbService.isCloudMode()} onLogin={handleLogin} />;
  }

  const isAdmin = user.role === 'admin';
  const meta = VIEW_META[activeView];
  const syncLabel =
    connectionState === 'offline'
      ? 'Offline'
      : connectionState === 'syncing'
        ? 'Syncing…'
        : 'Live sync';

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <nav className="sidebar" aria-label="Main navigation">
        <div className="sidebar-brand">
          <div className="brand-logo">
            <img src={LOGO_DATA_URI} alt="Pak Taqwa Travels & Tours" />
          </div>
        </div>

        <div className="sidebar-section" style={{ marginTop: 8 }}>
          <div className="section-label">Menu</div>
          <button
            type="button"
            className={`nav-item ${activeView === 'form' ? 'active' : ''}`}
            onClick={() => setActiveView('form')}
          >
            <span className="ni-icon">✚</span>
            <span>New Deposit</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeView === 'records' ? 'active' : ''}`}
            onClick={() => setActiveView('records')}
          >
            <span className="ni-icon">☰</span>
            <span>All Records</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              className={`nav-item ${activeView === 'summary' ? 'active' : ''}`}
              onClick={() => setActiveView('summary')}
            >
              <span className="ni-icon">◈</span>
              <span>Summary</span>
            </button>
          )}
        </div>

        {isAdmin && (
          <div className="sidebar-section">
            <div className="section-label">System</div>
            <button
              type="button"
              className={`nav-item ${activeView === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveView('settings')}
            >
              <span className="ni-icon">⚙</span>
              <span>Settings</span>
            </button>
          </div>
        )}

        <div className="sidebar-footer">
          <div className="sync-badge" data-testid="live-sync-indicator">
            <span className={`sync-dot ${connectionState}`} />
            <span className="sync-badge-label">{syncLabel}</span>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <span className="page-title">{meta.title}</span>
            <span className="page-badge">{meta.badge}</span>
          </div>
          <div className="topbar-right">
            <div className="user-pill">
              <div className="user-avatar">{initials(user.fullName)}</div>
              <span style={{ fontWeight: 700, fontSize: 13 }}>{user.fullName}</span>
              <span className={`role-tag ${user.role}`}>{user.role}</span>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleSignOut}
            >
              Sign Out
            </button>
          </div>
        </header>

        {connectionState === 'offline' && (
          <div className="offline-banner" role="status">
            <span>
              ⚠ You are offline. New deposits will be queued safely on this device and synced
              automatically when internet returns.
            </span>
          </div>
        )}

        {pendingQueue.length > 0 && (
          <div className="queue-banner" role="status">
            <span>
              ⏳ {pendingQueue.length} queued{' '}
              {pendingQueue.length === 1 ? 'deposit is' : 'deposits are'} waiting to sync to the
              central database.
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={syncingQueue || connectionState === 'offline'}
              onClick={() => syncPendingQueue(user)}
            >
              {syncingQueue ? 'Syncing…' : '↻ Retry Sync'}
            </button>
          </div>
        )}

        <main className="content">
          {activeView === 'form' && (
            <DepositForm
              slipSeq={slipSeq}
              collectors={collectors}
              banks={banks}
              records={records}
              defaultCollector={user.role === 'assistant' ? user.fullName : ''}
              onSaveDeposit={handleSaveDeposit}
              onToast={showToast}
            />
          )}

          {activeView === 'records' && (
            <RecordsView
              records={records}
              role={user.role}
              onViewSlip={(r) => setViewSlip(r)}
              onEditRecord={(r) => setEditRecord(r)}
              onSoftDelete={requestSoftDelete}
              onRestoreRecord={handleRestore}
              onPermanentDelete={requestPermanentDelete}
              onToast={showToast}
            />
          )}

          {activeView === 'summary' && isAdmin && <SummaryView records={records} />}

          {activeView === 'settings' && isAdmin && (
            <SettingsView
              currentUser={user}
              collectors={collectors}
              banks={banks}
              records={records}
              slipSeq={slipSeq}
              profiles={profiles}
              auditLogs={auditLogs}
              theme={theme}
              onSetTheme={setThemeState}
              onAddCollector={handleAddCollector}
              onRemoveCollector={handleRemoveCollector}
              onAddBank={handleAddBank}
              onRemoveBank={handleRemoveBank}
              onToggleUserActive={handleToggleUserActive}
              onCreateUser={handleCreateUser}
              onImportLegacy={handleImportLegacy}
              onClearAllData={handleClearAllData}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {viewSlip && (
        <SlipModal
          record={viewSlip}
          onClose={() => setViewSlip(null)}
          onExportPDF={(r) => {
            if (exportSlipPDF(r)) showToast('📄 PDF downloaded!', 'ok');
          }}
        />
      )}

      {editRecord && isAdmin && (
        <EditRecordModal
          record={editRecord}
          banks={banks}
          collectors={collectors}
          onClose={() => setEditRecord(null)}
          onSave={handleEditSave}
        />
      )}

      {confirmState && (
        <ConfirmModal
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          onConfirm={confirmState.onConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {toastState && (
        <div className={`toast ${toastState.type}`} role="status">
          {toastState.msg}
        </div>
      )}
    </div>
  );
}
