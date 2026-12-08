import React, { useState } from 'react';
import { DepositInput, DepositRecord } from '../types/deposit';
import { LOGO_DATA_URI } from '../utils/constants';
import { fmtRs, toWords } from '../utils/formatters';

interface SlipModalProps {
  record: DepositRecord;
  onClose: () => void;
  onExportPDF: (record: DepositRecord) => void;
}

export const SlipModal: React.FC<SlipModalProps> = ({ record, onClose, onExportPDF }) => {
  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Voucher ${record.slip}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box">
        <button className="modal-close" type="button" aria-label="Close voucher" onClick={onClose}>
          ✕
        </button>
        <div className="voucher">
          <div className="voucher-header">
            <img className="voucher-logo" src={LOGO_DATA_URI} alt="Pak Taqwa" />
            <div>
              <div className="voucher-co">PAK TAQWA</div>
              <div className="voucher-type">Bank Deposit Voucher</div>
            </div>
            <div className="voucher-slip">{record.slip}</div>
          </div>

          <div className="voucher-amount-block">
            <div className="voucher-amount-label">Total Amount Deposited</div>
            <div className="voucher-amount-val">{fmtRs(record.amount)}</div>
            <div className="voucher-amount-words">{toWords(record.amount)}</div>
          </div>

          <div className="voucher-fields">
            <div className="vf">
              <div className="vf-label">Date</div>
              <div className="vf-val">{record.date}</div>
            </div>
            <div className="vf">
              <div className="vf-label">Bank</div>
              <div className="vf-val">{record.bank}</div>
            </div>
            <div className="vf">
              <div className="vf-label">Depositor</div>
              <div className="vf-val">{record.depositor}</div>
            </div>
            <div className="vf">
              <div className="vf-label">Collected By</div>
              <div className="vf-val">{record.collector}</div>
            </div>
            <div className="vf">
              <div className="vf-label">Entered By</div>
              <div className="vf-val">{record.enteredBy || '—'}</div>
            </div>
            {record.note && (
              <div className="vf" style={{ gridColumn: 'span 2' }}>
                <div className="vf-label">Note</div>
                <div className="vf-val" style={{ color: 'var(--fg-muted)' }}>
                  {record.note}
                </div>
              </div>
            )}
          </div>

          <div className="voucher-footer">
            <span>Pak Taqwa Travels &amp; Tours</span>
            <span>{new Date(record.createdAt).toLocaleString('en-PK')}</span>
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onExportPDF(record)}
          >
            📄 Download PDF
          </button>
        </div>
      </div>
    </div>
  );
};

interface EditRecordModalProps {
  record: DepositRecord;
  banks: string[];
  collectors: string[];
  onClose: () => void;
  onSave: (id: string, input: DepositInput) => Promise<void>;
}

export const EditRecordModal: React.FC<EditRecordModalProps> = ({
  record,
  banks,
  collectors,
  onClose,
  onSave,
}) => {
  const [date, setDate] = useState(record.date);
  const [bank, setBank] = useState(record.bank);
  const [amountRaw, setAmountRaw] = useState(Number(record.amount).toLocaleString('en-PK'));
  const [depositor, setDepositor] = useState(record.depositor);
  const [collector, setCollector] = useState(record.collector);
  const [note, setNote] = useState(record.note || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const amountNum = amountRaw ? parseInt(amountRaw.replace(/[^0-9]/g, ''), 10) || 0 : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!date || !bank.trim() || !depositor.trim() || !collector.trim() || amountNum <= 0) {
      setError('All required fields must be valid.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(record.id, {
        date,
        bank: bank.trim(),
        amount: amountNum,
        depositor: depositor.trim(),
        collector: collector.trim(),
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update record.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${record.slip}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box">
        <button className="modal-close" type="button" aria-label="Close edit modal" onClick={onClose}>
          ✕
        </button>
        <form onSubmit={handleSubmit}>
          <div style={{ padding: '24px 24px 8px' }}>
            <div className="card-header" style={{ marginBottom: 16 }}>
              <div className="card-title">
                <div className="ct-icon">✎</div>
                Edit Deposit
              </div>
              <div className="slip-badge">{record.slip}</div>
            </div>

            {error && <div className="login-error">{error}</div>}

            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="edit-date">Date</label>
                <input
                  id="edit-date"
                  className="input"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="edit-bank">Bank</label>
                <input
                  id="edit-bank"
                  className="input"
                  type="text"
                  list="edit-banks-list"
                  value={bank}
                  onChange={(e) => setBank(e.target.value)}
                  required
                />
                <datalist id="edit-banks-list">
                  {banks.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>
              <div className="field">
                <label className="label" htmlFor="edit-amount">Amount (Rs.)</label>
                <input
                  id="edit-amount"
                  className="input"
                  type="text"
                  inputMode="numeric"
                  value={amountRaw}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^0-9]/g, '');
                    setAmountRaw(digits ? parseInt(digits, 10).toLocaleString('en-PK') : '');
                  }}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="edit-collector">Collected By</label>
                <input
                  id="edit-collector"
                  className="input"
                  type="text"
                  list="edit-collectors-list"
                  value={collector}
                  onChange={(e) => setCollector(e.target.value)}
                  required
                />
                <datalist id="edit-collectors-list">
                  {collectors.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div className="field span-2">
                <label className="label" htmlFor="edit-depositor">Depositor</label>
                <input
                  id="edit-depositor"
                  className="input"
                  type="text"
                  value={depositor}
                  onChange={(e) => setDepositor(e.target.value)}
                  required
                />
              </div>
              <div className="field span-2">
                <label className="label" htmlFor="edit-note">Note</label>
                <input
                  id="edit-note"
                  className="input"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ConfirmModalProps {
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  message,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
}) => {
  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      style={{ zIndex: 9999 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-box" style={{ maxWidth: 400 }}>
        <div style={{ padding: '26px 24px 8px' }}>
          <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 8 }}>Please confirm</div>
          <div style={{ fontSize: 14, color: 'var(--fg-2)' }}>{message}</div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
