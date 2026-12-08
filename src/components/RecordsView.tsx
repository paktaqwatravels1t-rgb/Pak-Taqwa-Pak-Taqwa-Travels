import React, { useMemo, useState } from 'react';
import { DepositRecord, FilterState, UserRole } from '../types/deposit';
import { buildCSV, filterRecords, fmtRs, todayISO } from '../utils/formatters';
import { exportAllPDF, exportSlipPDF, saveBlobFile } from '../utils/pdfExport';

interface RecordsViewProps {
  records: DepositRecord[];
  role: UserRole;
  onViewSlip: (record: DepositRecord) => void;
  onEditRecord: (record: DepositRecord) => void;
  onSoftDelete: (record: DepositRecord) => void;
  onRestoreRecord: (record: DepositRecord) => void;
  onPermanentDelete: (record: DepositRecord) => void;
  onToast: (msg: string, type?: 'ok' | 'err' | 'warn') => void;
}

const DEFAULT_FILTERS: FilterState = {
  search: '',
  collector: '',
  bank: '',
  enteredBy: '',
  datePreset: '',
  dateFrom: '',
  dateTo: '',
};

export const RecordsView: React.FC<RecordsViewProps> = ({
  records,
  role,
  onViewSlip,
  onEditRecord,
  onSoftDelete,
  onRestoreRecord,
  onPermanentDelete,
  onToast,
}) => {
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [showTrash, setShowTrash] = useState(false);

  const isAdmin = role === 'admin';
  const activeRecords = useMemo(() => records.filter((r) => !r.deletedAt), [records]);
  const trashedRecords = useMemo(() => records.filter((r) => Boolean(r.deletedAt)), [records]);

  const filtered = useMemo(
    () => filterRecords(records, filters, { showTrash: isAdmin && showTrash }),
    [records, filters, isAdmin, showTrash]
  );

  const collectorsList = useMemo(
    () => Array.from(new Set(activeRecords.map((r) => r.collector).filter(Boolean))).sort(),
    [activeRecords]
  );
  const banksList = useMemo(
    () => Array.from(new Set(activeRecords.map((r) => r.bank).filter(Boolean))).sort(),
    [activeRecords]
  );
  const enteredByList = useMemo(
    () => Array.from(new Set(activeRecords.map((r) => r.enteredBy).filter(Boolean))).sort(),
    [activeRecords]
  );

  const today = todayISO();
  const totalAmount = activeRecords.reduce((s, r) => s + Number(r.amount), 0);
  const todayList = activeRecords.filter((r) => r.date === today);
  const todayTotal = todayList.reduce((s, r) => s + Number(r.amount), 0);

  function handleExportCSV() {
    if (!filtered.length) {
      onToast('No records to export', 'err');
      return;
    }
    const csv = buildCSV(filtered);
    if (saveBlobFile(`PakTaqwa_${todayISO()}.csv`, csv, 'text/csv')) {
      onToast('⬇ CSV downloaded!', 'ok');
    } else {
      onToast('Download failed', 'err');
    }
  }

  function handleExportAllPDF() {
    if (!filtered.length) {
      onToast('No records to export', 'err');
      return;
    }
    if (exportAllPDF(filtered)) {
      onToast('📄 PDF Report downloaded!', 'ok');
    } else {
      onToast('PDF error — please try again', 'err');
    }
  }

  return (
    <div className="view-animate">
      {/* Stats Row */}
      <div className="stats-row">
        <div className="stat-card">
          <span className="stat-icon">📋</span>
          <div className="stat-label">{isAdmin ? 'Total Deposits' : 'My Deposits'}</div>
          <div className="stat-val" data-testid="stat-total-count">
            {activeRecords.length}
          </div>
        </div>
        <div className="stat-card gold">
          <span className="stat-icon">💰</span>
          <div className="stat-label">{isAdmin ? 'Total Amount' : 'My Total Amount'}</div>
          <div className="stat-val gold">{fmtRs(totalAmount)}</div>
        </div>
        <div className="stat-card green">
          <span className="stat-icon">📅</span>
          <div className="stat-label">Today&apos;s Deposits</div>
          <div className="stat-val green">{todayList.length}</div>
        </div>
        <div className="stat-card gold">
          <span className="stat-icon">⬆</span>
          <div className="stat-label">Today&apos;s Total</div>
          <div className="stat-val gold">{fmtRs(todayTotal)}</div>
        </div>
      </div>

      {/* Admin Active / Trash Sub-tabs */}
      {isAdmin && (
        <div className="sub-tabs">
          <button
            type="button"
            className={`sub-tab ${!showTrash ? 'active' : ''}`}
            onClick={() => setShowTrash(false)}
          >
            Active Records ({activeRecords.length})
          </button>
          <button
            type="button"
            className={`sub-tab ${showTrash ? 'active' : ''}`}
            onClick={() => setShowTrash(true)}
          >
            🗑 Trash ({trashedRecords.length})
          </button>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="table-toolbar">
        <div className="search-wrap">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            aria-label="Search records"
            placeholder="Search records…"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          />
        </div>

        <select
          className="filter-select"
          aria-label="Filter by collector"
          value={filters.collector}
          onChange={(e) => setFilters((f) => ({ ...f, collector: e.target.value }))}
        >
          <option value="">All Collectors</option>
          {collectorsList.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          className="filter-select"
          aria-label="Filter by bank"
          value={filters.bank}
          onChange={(e) => setFilters((f) => ({ ...f, bank: e.target.value }))}
        >
          <option value="">All Banks</option>
          {banksList.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        {isAdmin && (
          <select
            className="filter-select"
            aria-label="Filter by entered user"
            value={filters.enteredBy}
            onChange={(e) => setFilters((f) => ({ ...f, enteredBy: e.target.value }))}
          >
            <option value="">All Entered By</option>
            {enteredByList.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        )}

        <select
          className="filter-select"
          aria-label="Filter by date range"
          value={filters.datePreset}
          onChange={(e) =>
            setFilters((f) => ({
              ...f,
              datePreset: e.target.value as FilterState['datePreset'],
            }))
          }
        >
          <option value="">All Dates</option>
          <option value="today">Today</option>
          <option value="week">This Week</option>
          <option value="month">This Month</option>
          <option value="custom">Custom Range</option>
        </select>

        {filters.datePreset === 'custom' && (
          <>
            <input
              type="date"
              className="filter-select"
              aria-label="From date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
            />
            <input
              type="date"
              className="filter-select"
              aria-label="To date"
              value={filters.dateTo}
              onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
            />
          </>
        )}

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setFilters(DEFAULT_FILTERS)}
        >
          × Clear
        </button>

        {isAdmin && (
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportCSV}>
              ⬇ CSV
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleExportAllPDF}>
              📄 PDF Report
            </button>
          </>
        )}
      </div>

      {/* Table */}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Slip #</th>
              <th>Date</th>
              <th>Depositor</th>
              <th>Amount</th>
              <th>Bank</th>
              <th>Collected By</th>
              <th>Entered By</th>
              <th>Note</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody data-testid="records-tbody">
            {!filtered.length ? (
              <tr>
                <td colSpan={9}>
                  <div className="empty-state">
                    <div className="e-icon">{showTrash ? '🗑' : '📭'}</div>
                    <div className="e-title">
                      {showTrash ? 'Trash is empty' : 'No records found'}
                    </div>
                    <div className="e-sub">
                      {showTrash
                        ? 'Deleted deposits appear here so Admin can restore them'
                        : 'Add a new deposit or adjust your filters'}
                    </div>
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id}>
                  <td className="td-slip">{r.slip}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{r.date}</td>
                  <td>
                    <strong>{r.depositor}</strong>
                  </td>
                  <td className="td-amount">{fmtRs(r.amount)}</td>
                  <td className="bank-tag">{r.bank}</td>
                  <td>
                    <span className="collector-pill">◉ {r.collector}</span>
                  </td>
                  <td>
                    <span className="entered-pill">{r.enteredBy || '—'}</span>
                  </td>
                  <td
                    style={{
                      color: 'var(--fg-muted)',
                      fontSize: 12,
                      maxWidth: 140,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {r.note || '—'}
                  </td>
                  <td>
                    <div className="action-row">
                      {!showTrash ? (
                        <>
                          <button
                            type="button"
                            className="icon-btn"
                            title="View slip"
                            aria-label={`View ${r.slip}`}
                            onClick={() => onViewSlip(r)}
                          >
                            🔍
                          </button>
                          <button
                            type="button"
                            className="icon-btn pdf"
                            title="Download PDF"
                            aria-label={`Download PDF ${r.slip}`}
                            onClick={() => {
                              if (exportSlipPDF(r)) {
                                onToast('📄 PDF downloaded!', 'ok');
                              }
                            }}
                          >
                            📄
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                className="icon-btn"
                                title="Edit record"
                                aria-label={`Edit ${r.slip}`}
                                onClick={() => onEditRecord(r)}
                              >
                                ✎
                              </button>
                              <button
                                type="button"
                                className="icon-btn del"
                                title="Move to Trash"
                                aria-label={`Delete ${r.slip}`}
                                onClick={() => onSoftDelete(r)}
                              >
                                🗑
                              </button>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Restore record"
                            aria-label={`Restore ${r.slip}`}
                            onClick={() => onRestoreRecord(r)}
                          >
                            ↺
                          </button>
                          <button
                            type="button"
                            className="icon-btn del"
                            title="Delete permanently"
                            aria-label={`Delete forever ${r.slip}`}
                            onClick={() => onPermanentDelete(r)}
                          >
                            ✕
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
