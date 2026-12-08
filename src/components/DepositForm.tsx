import React, { useEffect, useRef, useState } from 'react';
import { DepositInput, DepositRecord } from '../types/deposit';
import { fmtRs, initials, slipNo, todayISO, toWords } from '../utils/formatters';

interface DepositFormProps {
  slipSeq: number;
  collectors: string[];
  banks: string[];
  records: DepositRecord[];
  defaultCollector?: string;
  onSaveDeposit: (input: DepositInput) => Promise<void>;
  onToast: (msg: string, type?: 'ok' | 'err' | 'warn') => void;
}

export const DepositForm: React.FC<DepositFormProps> = ({
  slipSeq,
  collectors,
  banks,
  records,
  defaultCollector = '',
  onSaveDeposit,
  onToast,
}) => {
  const [date, setDate] = useState(todayISO());
  const [bank, setBank] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [depositor, setDepositor] = useState('');
  const [collectorMode, setCollectorMode] = useState<'chip' | 'type'>('chip');
  const [collector, setCollector] = useState(
    collectors.includes(defaultCollector) ? defaultCollector : ''
  );
  const [collectorTyped, setCollectorTyped] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [showBankAC, setShowBankAC] = useState(false);
  const [showDepositorAC, setShowDepositorAC] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const handleDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.ac-wrap')) {
        setShowBankAC(false);
        setShowDepositorAC(false);
      }
    };
    document.addEventListener('click', handleDocClick);
    return () => document.removeEventListener('click', handleDocClick);
  }, []);

  const numericAmount = amountRaw ? parseInt(amountRaw.replace(/[^0-9]/g, ''), 10) || 0 : 0;

  const filteredBanks = banks.filter((b) =>
    b.toLowerCase().includes(bank.trim().toLowerCase())
  );

  const depositorNames = Array.from(new Set(records.map((r) => r.depositor))).filter((n) =>
    depositor.trim().length >= 2
      ? n.toLowerCase().includes(depositor.trim().toLowerCase())
      : false
  );

  function handleAmountChange(val: string) {
    const digits = val.replace(/[^0-9]/g, '');
    setAmountRaw(digits ? parseInt(digits, 10).toLocaleString('en-PK') : '');
  }

  function switchMode(mode: 'chip' | 'type') {
    setCollectorMode(mode);
    if (mode === 'chip') {
      setCollectorTyped('');
      setCollector(collectors.includes(defaultCollector) ? defaultCollector : '');
    } else {
      setCollector('');
    }
  }

  function clearForm() {
    setDate(todayISO());
    setBank('');
    setAmountRaw('');
    setDepositor('');
    setNote('');
    setCollectorTyped('');
    setCollectorMode('chip');
    setCollector(collectors.includes(defaultCollector) ? defaultCollector : '');
    setShowBankAC(false);
    setShowDepositorAC(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const chosenCollector = (collectorMode === 'chip' ? collector : collectorTyped).trim();
    if (!date) {
      onToast('Date is required', 'err');
      return;
    }
    if (!bank.trim()) {
      onToast('Bank name is required', 'err');
      return;
    }
    if (!numericAmount || numericAmount <= 0) {
      onToast('Enter a valid amount', 'err');
      return;
    }
    if (!depositor.trim()) {
      onToast("Depositor's name is required", 'err');
      return;
    }
    if (!chosenCollector) {
      onToast('Select or type collector name', 'err');
      return;
    }

    setSubmitting(true);
    try {
      await onSaveDeposit({
        date,
        bank: bank.trim(),
        amount: numericAmount,
        depositor: depositor.trim(),
        collector: chosenCollector,
        note: note.trim(),
      });
      clearForm();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="view-animate">
      <div className="card" style={{ maxWidth: 860 }}>
        <div className="card-header">
          <div className="card-title">
            <div className="ct-icon">🧾</div>
            Deposit Slip
          </div>
          <div className="slip-badge" data-testid="next-slip-badge">
            {slipNo(slipSeq)}
          </div>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} noValidate>
          <div className="form-grid">
            {/* Date */}
            <div className="field">
              <label className="label" htmlFor="f-date">
                📅 Date <span className="req">*</span>
              </label>
              <input
                className="input"
                type="date"
                id="f-date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>

            {/* Bank */}
            <div className="field">
              <label className="label" htmlFor="f-bank">
                🏦 Bank Name <span className="req">*</span>
              </label>
              <div className="ac-wrap">
                <input
                  className="input"
                  type="text"
                  id="f-bank"
                  placeholder="Type bank name…"
                  autoComplete="off"
                  value={bank}
                  onFocus={() => setShowBankAC(true)}
                  onChange={(e) => {
                    setBank(e.target.value);
                    setShowBankAC(true);
                  }}
                  required
                />
                {showBankAC && filteredBanks.length > 0 && (
                  <div className="ac-list" role="listbox">
                    {filteredBanks.map((b) => (
                      <button
                        type="button"
                        key={b}
                        className="ac-item"
                        onClick={() => {
                          setBank(b);
                          setShowBankAC(false);
                        }}
                      >
                        <span className="ac-icon">🏦</span>
                        <span>{b}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Amount */}
            <div className="field">
              <label className="label" htmlFor="f-amount">
                💰 Amount (Rs.) <span className="req">*</span>
              </label>
              <input
                className="input"
                type="text"
                id="f-amount"
                placeholder="e.g. 200,000"
                inputMode="numeric"
                value={amountRaw}
                onChange={(e) => handleAmountChange(e.target.value)}
                required
              />
            </div>

            {/* Amount Preview */}
            <div className="field">
              <div className="label">Amount Preview</div>
              <div className="amount-preview">
                <div className="amount-big" id="amount-display">
                  {numericAmount ? fmtRs(numericAmount) : 'Rs. —'}
                </div>
                <div className="amount-words-line" id="amount-words">
                  {numericAmount ? toWords(numericAmount) : ''}
                </div>
              </div>
            </div>

            {/* Depositor */}
            <div className="field span-2">
              <label className="label" htmlFor="f-depositor">
                🧑 Depositor Name <span className="req">*</span>
              </label>
              <div className="ac-wrap">
                <input
                  className="input"
                  type="text"
                  id="f-depositor"
                  placeholder="Name of person who deposited the money…"
                  autoComplete="off"
                  value={depositor}
                  onChange={(e) => {
                    setDepositor(e.target.value);
                    setShowDepositorAC(true);
                  }}
                  required
                />
                {showDepositorAC && depositorNames.length > 0 && (
                  <div className="ac-list" role="listbox">
                    {depositorNames.map((n) => (
                      <button
                        type="button"
                        key={n}
                        className="ac-item"
                        onClick={() => {
                          setDepositor(n);
                          setShowDepositorAC(false);
                        }}
                      >
                        <span className="ac-icon">🧑</span>
                        <span>{n}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Collected By */}
            <div className="field span-2">
              <div className="collector-wrap">
                <div className="collector-label-row">
                  <div className="label">
                    👤 Collected By <span className="req">*</span>
                  </div>
                  <div className="collector-mode-tabs">
                    <button
                      type="button"
                      className={`mode-tab ${collectorMode === 'chip' ? 'active' : ''}`}
                      onClick={() => switchMode('chip')}
                    >
                      Quick Select
                    </button>
                    <button
                      type="button"
                      className={`mode-tab ${collectorMode === 'type' ? 'active' : ''}`}
                      onClick={() => switchMode('type')}
                    >
                      Type Name
                    </button>
                  </div>
                </div>

                {collectorMode === 'chip' ? (
                  <div className="collector-chips">
                    {collectors.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`chip ${collector === c ? 'active' : ''}`}
                        onClick={() => setCollector(c)}
                      >
                        <span className="chip-avatar">{initials(c)}</span>
                        {c}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input
                    className="input"
                    type="text"
                    id="f-collector-typed"
                    placeholder="Type collector name…"
                    value={collectorTyped}
                    onChange={(e) => setCollectorTyped(e.target.value)}
                  />
                )}
              </div>
            </div>

            {/* Note */}
            <div className="field span-2">
              <label className="label" htmlFor="f-note">
                📝 Note (optional)
              </label>
              <input
                className="input"
                type="text"
                id="f-note"
                placeholder="Any remarks…"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={clearForm}>
              ↺ Clear
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving…' : '✓ Save Deposit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
