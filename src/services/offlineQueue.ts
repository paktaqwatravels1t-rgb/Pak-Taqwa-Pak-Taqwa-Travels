import { DepositInput, PendingDeposit } from '../types/deposit';

export interface QueueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const memoryFallbackStorage = new Map<string, string>();

export function getDefaultQueueStorage(): QueueStorage {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return {
    getItem: (k) => memoryFallbackStorage.get(k) ?? null,
    setItem: (k, v) => {
      memoryFallbackStorage.set(k, v);
    },
    removeItem: (k) => {
      memoryFallbackStorage.delete(k);
    },
  };
}

function queueKey(userId: string): string {
  return `ptq_offline_queue_${userId || 'anon'}`;
}

export function loadOfflineQueue(
  userId: string,
  storage: QueueStorage = getDefaultQueueStorage()
): PendingDeposit[] {
  try {
    const raw = storage.getItem(queueKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(
  userId: string,
  items: PendingDeposit[],
  storage: QueueStorage = getDefaultQueueStorage()
): void {
  try {
    if (!items.length) {
      storage.removeItem(queueKey(userId));
    } else {
      storage.setItem(queueKey(userId), JSON.stringify(items));
    }
  } catch {
    // ignore quota errors
  }
}

export function enqueueOfflineDeposit(
  userId: string,
  input: DepositInput,
  lastError = 'Offline — queued for automatic sync',
  storage: QueueStorage = getDefaultQueueStorage()
): PendingDeposit[] {
  const existing = loadOfflineQueue(userId, storage);
  const item: PendingDeposit = {
    localId: `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    date: input.date,
    bank: input.bank,
    amount: input.amount,
    depositor: input.depositor,
    collector: input.collector,
    note: input.note,
    createdAt: new Date().toISOString(),
    retries: 0,
    lastError,
  };
  const next = [...existing, item];
  saveOfflineQueue(userId, next, storage);
  return next;
}

export function removeQueuedDeposit(
  userId: string,
  localId: string,
  storage: QueueStorage = getDefaultQueueStorage()
): PendingDeposit[] {
  const next = loadOfflineQueue(userId, storage).filter((q) => q.localId !== localId);
  saveOfflineQueue(userId, next, storage);
  return next;
}

export async function flushOfflineQueue(
  userId: string,
  submitFn: (item: PendingDeposit) => Promise<void>,
  storage: QueueStorage = getDefaultQueueStorage()
): Promise<{ synced: number; remaining: PendingDeposit[]; failedError?: string }> {
  const queue = loadOfflineQueue(userId, storage);
  if (!queue.length) return { synced: 0, remaining: [] };

  let synced = 0;
  const remaining: PendingDeposit[] = [];
  let failedError: string | undefined;

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      await submitFn(item);
      synced += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      failedError = msg;
      remaining.push({ ...item, retries: item.retries + 1, lastError: msg });
      // Preserve order of any subsequent queued items
      for (let j = i + 1; j < queue.length; j++) {
        remaining.push(queue[j]);
      }
      break;
    }
  }

  saveOfflineQueue(userId, remaining, storage);
  return { synced, remaining, failedError };
}
