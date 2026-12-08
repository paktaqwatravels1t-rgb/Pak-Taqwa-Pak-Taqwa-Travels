import React, { useMemo, useState } from 'react';
import { DepositRecord } from '../types/deposit';
import { fmtRs, todayISO } from '../utils/formatters';

interface SummaryViewProps {
  records: DepositRecord[];
}

export const SummaryView: React.FC<SummaryViewProps> = ({ records }) => {
  const [assistantDate, setAssistantDate] = useState(todayISO());

  const activeRecords = useMemo(() => records.filter((r) => !r.deletedAt), [records]);

  const { byCollector, byBank, byDate, byAssistantForDay, grandTotal, dayTotal } = useMemo(() => {
    const cMap: Record<string, number> = {};
    const bMap: Record<string, number> = {};
    const dMap: Record<string, number> = {};
    const aMap: Record<string, { total: number; count: number }> = {};

    let gTotal = 0;
    let dTotal = 0;

    for (const r of activeRecords) {
      const amt = Number(r.amount) || 0;
      gTotal += amt;
      cMap[r.collector] = (cMap[r.collector] || 0) + amt;
      bMap[r.bank] = (bMap[r.bank] || 0) + amt;
      dMap[r.date] = (dMap[r.date] || 0) + amt;

      if (!assistantDate || r.date === assistantDate) {
        const who = r.enteredBy || 'Unknown';
        if (!aMap[who]) aMap[who] = { total: 0, count: 0 };
        aMap[who].total += amt;
        aMap[who].count += 1;
        dTotal += amt;
      }
    }

    return {
      byCollector: Object.entries(cMap).sort((a, b) => b[1] - a[1]),
      byBank: Object.entries(bMap).sort((a, b) => b[1] - a[1]),
      byDate: Object.entries(dMap)
        .sort((a, b) => b[0].localeCompare(a[0]))
        .slice(0, 10),
      byAssistantForDay: Object.entries(aMap).sort((a, b) => b[1].total - a[1].total),
      grandTotal: gTotal,
      dayTotal: dTotal,
    };
  }, [activeRecords, assistantDate]);

  return (
    <div className="view-animate">
      <div className="summary-grid">
        {/* By Collector */}
        <div className="card">
          <div className="card-title" style={{ marginBottom: 14 }}>
            <div className="ct-icon">👤</div> By Collector
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {byCollector.length ? (
              byCollector.map(([c, a]) => (
                <div className="summary-row" key={c}>
                  <span className="sr-name">{c}</span>
                  <span className="sr-amt">{fmtRs(a)}</span>
                </div>
              ))
            ) : (
              <div style={{ color: 'var(--fg-muted)', textAlign: 'center', padding: 20 }}>
                No data
              </div>
            )}
          </div>
        </div>

        {/* By Bank */}
        <div className="card">
          <div className="card-title" style={{ marginBottom: 14 }}>
            <div className="ct-icon">🏦</div> By Bank
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {byBank.length ? (
              byBank.map(([b, a]) => (
                <div className="summary-row" key={b}>
                  <span className="sr-name">{b}</span>
                  <span className="sr-amt">{fmtRs(a)}</span>
                </div>
              ))
            ) : (
              <div style={{ color: 'var(--fg-muted)', textAlign: 'center', padding: 20 }}>
                No data
              </div>
            )}
          </div>
        </div>

        {/* Daily Total per Assistant */}
        <div className="card" style={{ gridColumn: 'span 2' }}>
          <div className="card-header" style={{ marginBottom: 14 }}>
            <div className="card-title">
              <div className="ct-icon">🧑</div> Daily Total per Assistant
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="date"
                className="filter-select"
                aria-label="Assistant daily total date"
                value={assistantDate}
                onChange={(e) => setAssistantDate(e.target.value)}
              />
              {assistantDate && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setAssistantDate('')}
                >
                  All Time
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {byAssistantForDay.length ? (
              byAssistantForDay.map(([who, stats]) => (
                <div className="summary-row" key={who}>
                  <span className="sr-name">
                    {who}{' '}
                    <span style={{ color: 'var(--fg-muted)', fontSize: 12, fontWeight: 500 }}>
                      ({stats.count} {stats.count === 1 ? 'slip' : 'slips'})
                    </span>
                  </span>
                  <span className="sr-amt">{fmtRs(stats.total)}</span>
                </div>
              ))
            ) : (
              <div style={{ color: 'var(--fg-muted)', textAlign: 'center', padding: 20 }}>
                No deposits recorded for {assistantDate || 'selected period'}
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid var(--border)',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {assistantDate ? `Day Total (${assistantDate}): ` : 'All-Time User Total: '}
            <span style={{ color: 'var(--accent-text)', fontFamily: 'var(--mono)', marginLeft: 6 }}>
              {fmtRs(dayTotal)}
            </span>
          </div>
        </div>

        {/* By Date */}
        <div className="card" style={{ gridColumn: 'span 2' }}>
          <div className="card-title" style={{ marginBottom: 14 }}>
            <div className="ct-icon">📅</div> By Date (Last 10 days)
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {byDate.length ? (
              byDate.map(([d, a]) => (
                <div className="bar-row" key={d}>
                  <span className="bar-date">{d}</span>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{ width: `${grandTotal ? Math.round((a / grandTotal) * 100) : 0}%` }}
                    />
                  </div>
                  <span className="bar-amt">{fmtRs(a)}</span>
                </div>
              ))
            ) : (
              <div style={{ color: 'var(--fg-muted)', textAlign: 'center', padding: 20 }}>
                No data
              </div>
            )}
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              marginTop: 14,
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
            }}
          >
            <span style={{ fontSize: 15, fontWeight: 800 }}>
              Grand Total:{' '}
              <span style={{ color: 'var(--accent-text)', fontFamily: 'var(--mono)' }}>
                {fmtRs(grandTotal)}
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
