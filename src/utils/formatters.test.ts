import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCSV,
  filterRecords,
  fmtRs,
  formatAuditDetails,
  initials,
  parseLegacyImportJSON,
  slipNo,
  toWords,
} from './formatters';
import { DepositRecord, FilterState } from '../types/deposit';

const SAMPLE_RECORDS: DepositRecord[] = [
  {
    id: '1',
    slip: 'SLIP-0001',
    slipNumber: 1,
    date: '2026-12-07',
    bank: 'Meezan Bank',
    amount: 200000,
    depositor: 'Al-Noor Travels',
    collector: 'Haroon',
    note: 'Umrah batch',
    enteredBy: 'Haroon',
    enteredById: 'u-asst-1',
    deletedAt: null,
    deletedBy: null,
    createdAt: '2026-12-07T08:00:00.000Z',
    updatedAt: '2026-12-07T08:00:00.000Z',
  },
  {
    id: '2',
    slip: 'SLIP-0002',
    slipNumber: 2,
    date: '2026-12-01',
    bank: 'HBL',
    amount: 50000,
    depositor: 'Madina Tours',
    collector: 'Zubair',
    note: '',
    enteredBy: 'Zubair',
    enteredById: 'u-asst-2',
    deletedAt: null,
    deletedBy: null,
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
  },
  {
    id: '3',
    slip: 'SLIP-0003',
    slipNumber: 3,
    date: '2026-12-07',
    bank: 'UBL',
    amount: 10000,
    depositor: 'Deleted Entry',
    collector: 'Haroon',
    note: '',
    enteredBy: 'Admin',
    enteredById: 'u-admin-1',
    deletedAt: '2026-12-07T10:00:00.000Z',
    deletedBy: 'u-admin-1',
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
  },
];

const EMPTY_FILTER: FilterState = {
  search: '',
  collector: '',
  bank: '',
  enteredBy: '',
  datePreset: '',
  dateFrom: '',
  dateTo: '',
};

test('slipNo pads numbers to 4 digits', () => {
  assert.equal(slipNo(1), 'SLIP-0001');
  assert.equal(slipNo(42), 'SLIP-0042');
  assert.equal(slipNo(12345), 'SLIP-12345');
});

test('toWords formats Pakistani Rupee denominations accurately', () => {
  assert.equal(toWords(0), '');
  assert.equal(toWords(200000), 'Two Lakh Rupees Only');
  assert.equal(toWords(12500500), 'One Crore Twenty Five Lakh Five Hundred Rupees Only');
});

test('fmtRs and initials format display values safely', () => {
  assert.equal(fmtRs(250000), 'Rs. 250,000');
  assert.equal(fmtRs(null), '—');
  assert.equal(initials('Muhammad Huzaifa'), 'MH');
});

test('filterRecords excludes trashed records by default and filters by date/collector/enteredBy', () => {
  const active = filterRecords(SAMPLE_RECORDS, EMPTY_FILTER);
  assert.equal(active.length, 2);

  const trash = filterRecords(SAMPLE_RECORDS, EMPTY_FILTER, { showTrash: true });
  assert.equal(trash.length, 1);
  assert.equal(trash[0].slip, 'SLIP-0003');

  const byEntered = filterRecords(SAMPLE_RECORDS, { ...EMPTY_FILTER, enteredBy: 'Zubair' });
  assert.equal(byEntered.length, 1);
  assert.equal(byEntered[0].slip, 'SLIP-0002');

  const byCustomDate = filterRecords(SAMPLE_RECORDS, {
    ...EMPTY_FILTER,
    datePreset: 'custom',
    dateFrom: '2026-12-05',
    dateTo: '2026-12-07',
  });
  assert.equal(byCustomDate.length, 1);
  assert.equal(byCustomDate[0].slip, 'SLIP-0001');
});

test('buildCSV includes Entered By column and escapes quotes', () => {
  const csv = buildCSV([SAMPLE_RECORDS[0]]);
  assert.ok(csv.includes('Entered By'));
  assert.ok(csv.includes('"Haroon"'));
  assert.ok(csv.includes('"SLIP-0001"'));
});

test('parseLegacyImportJSON parses both array and object legacy formats', () => {
  const arr = parseLegacyImportJSON(
    JSON.stringify([{ slip: 'SLIP-0099', date: '2026-11-01', bank: 'HBL', amount: 5000, depositor: 'Test', collector: 'Haroon' }])
  );
  assert.equal(arr.records.length, 1);
  assert.equal(arr.records[0].slip, 'SLIP-0099');

  const obj = parseLegacyImportJSON(
    JSON.stringify({
      records: [{ slip: 'SLIP-0100', amount: 7000 }],
      collectors: ['Ali'],
      banks: ['Meezan Bank'],
    })
  );
  assert.equal(obj.records.length, 1);
  assert.deepEqual(obj.collectors, ['Ali']);
  assert.deepEqual(obj.banks, ['Meezan Bank']);
});

test('formatAuditDetails renders readable summaries for audit actions', () => {
  const insertText = formatAuditDetails({
    id: '1',
    recordId: 'r1',
    slip: 'SLIP-0001',
    action: 'INSERT',
    actorId: 'u1',
    actorName: 'Haroon',
    details: { depositor: 'Al-Noor Travels', amount: 250000, bank: 'Meezan Bank' },
    createdAt: '2026-12-07T08:00:00.000Z',
  });
  assert.equal(insertText, 'Al-Noor Travels · Rs. 250,000 · Meezan Bank');

  const updateText = formatAuditDetails({
    id: '2',
    recordId: 'r1',
    slip: 'SLIP-0001',
    action: 'UPDATE',
    actorId: 'u-admin',
    actorName: 'Admin',
    details: {
      before: { amount: 250000, bank: 'Meezan Bank' },
      after: { amount: 275000, bank: 'Meezan Bank' },
    },
    createdAt: '2026-12-07T08:05:00.000Z',
  });
  assert.equal(updateText, 'Amount: Rs. 250,000 → Rs. 275,000');

  const settingsText = formatAuditDetails({
    id: '3',
    recordId: null,
    slip: null,
    action: 'SETTINGS',
    actorId: 'u-admin',
    actorName: 'Admin',
    details: { event: 'ADD_BANK', name: 'Bank Alfalah' },
    createdAt: '2026-12-07T08:10:00.000Z',
  });
  assert.equal(settingsText, 'Added bank: Bank Alfalah');
});
