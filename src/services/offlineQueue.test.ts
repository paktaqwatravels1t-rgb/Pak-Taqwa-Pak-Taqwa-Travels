import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enqueueOfflineDeposit,
  flushOfflineQueue,
  loadOfflineQueue,
  QueueStorage,
} from './offlineQueue';
import { createInitialPreviewState, LocalPreviewStore } from './localPreviewDb';

function createMemoryStorage(): QueueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
}

test('offlineQueue queues deposits and flushes them in order when online', async () => {
  const storage = createMemoryStorage();
  enqueueOfflineDeposit('u-asst-1', {
    date: '2026-12-07',
    bank: 'Meezan Bank',
    amount: 50000,
    depositor: 'Offline Client 1',
    collector: 'Haroon',
    note: 'Retry test 1',
  }, 'Offline', storage);

  enqueueOfflineDeposit('u-asst-1', {
    date: '2026-12-07',
    bank: 'HBL',
    amount: 75000,
    depositor: 'Offline Client 2',
    collector: 'Haroon',
    note: 'Retry test 2',
  }, 'Offline', storage);

  assert.equal(loadOfflineQueue('u-asst-1', storage).length, 2);

  const submitted: string[] = [];
  const res = await flushOfflineQueue(
    'u-asst-1',
    async (item) => {
      submitted.push(item.depositor);
    },
    storage
  );

  assert.equal(res.synced, 2);
  assert.equal(res.remaining.length, 0);
  assert.deepEqual(submitted, ['Offline Client 1', 'Offline Client 2']);
  assert.equal(loadOfflineQueue('u-asst-1', storage).length, 0);
});

test('offlineQueue preserves remaining items if retry fails midway', async () => {
  const storage = createMemoryStorage();
  enqueueOfflineDeposit('u-asst-1', {
    date: '2026-12-07',
    bank: 'Meezan Bank',
    amount: 10000,
    depositor: 'First',
    collector: 'Haroon',
    note: '',
  }, 'Offline', storage);

  enqueueOfflineDeposit('u-asst-1', {
    date: '2026-12-07',
    bank: 'HBL',
    amount: 20000,
    depositor: 'Second',
    collector: 'Haroon',
    note: '',
  }, 'Offline', storage);

  let count = 0;
  const res = await flushOfflineQueue(
    'u-asst-1',
    async () => {
      count += 1;
      if (count === 2) throw new Error('Network dropped again');
    },
    storage
  );

  assert.equal(res.synced, 1);
  assert.equal(res.remaining.length, 1);
  assert.equal(res.remaining[0].depositor, 'Second');
  assert.equal(res.remaining[0].retries, 1);
});

test('LocalPreviewStore enforces RLS: assistant only sees own active records and cannot edit/delete', () => {
  const db = new LocalPreviewStore(createInitialPreviewState());

  // Assistant 1 creates a deposit -> receives unique SLIP-0004 and enteredBy='Haroon'
  const created = db.createDeposit('u-asst-1', {
    date: '2026-12-07',
    bank: 'Meezan Bank',
    amount: 95000,
    depositor: 'Safa Travels',
    collector: 'Haroon',
    note: 'Test',
  });
  assert.equal(created.slip, 'SLIP-0004');
  assert.equal(created.enteredBy, 'Haroon');

  // Assistant 1 can see ONLY Assistant 1's records (seed-1 + created)
  const asst1Records = db.getRecords('u-asst-1');
  assert.equal(asst1Records.length, 2);
  assert.ok(asst1Records.every((r) => r.enteredById === 'u-asst-1'));

  // Assistant 2 cannot edit, delete, or read audit logs
  assert.throws(() => db.softDeleteRecord('u-asst-2', created.id), /Administrator/);
  assert.throws(
    () =>
      db.updateDeposit('u-asst-2', created.id, {
        date: '2026-12-07',
        bank: 'HBL',
        amount: 100,
        depositor: 'Hack',
        collector: 'Zubair',
        note: '',
      }),
    /Administrator/
  );
  assert.throws(() => db.getAuditLogs('u-asst-2'), /Administrator/);

  // Admin sees all 4 records, can soft-delete and restore, and audit log tracks it
  assert.equal(db.getRecords('u-admin-1').length, 4);
  db.softDeleteRecord('u-admin-1', created.id);
  assert.equal(db.getRecords('u-asst-1').length, 1); // hidden from assistant while in trash
  db.restoreRecord('u-admin-1', created.id);
  assert.equal(db.getRecords('u-asst-1').length, 2);

  const logs = db.getAuditLogs('u-admin-1');
  assert.equal(logs[0].action, 'RESTORE');
  assert.equal(logs[1].action, 'SOFT_DELETE');
});
