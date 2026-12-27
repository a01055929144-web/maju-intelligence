export type OfflineQueueKind = "delivery_completion" | "driver_stop_outcome" | "field_record" | "sales_photo";

export type OfflineQueueItem<T = unknown> = {
  createdAt: string;
  id: string;
  idempotencyKey: string;
  kind: OfflineQueueKind;
  payload: T;
};

const DATABASE_NAME = "maju-offline-queue";
const DATABASE_VERSION = 1;
const STORE_NAME = "requests";
const activeFlushKeys = new Set<string>();

function openQueueDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE_NAME, { keyPath: "idempotencyKey" });
      store.createIndex("createdAt", "createdAt");
    };
  });
}

function complete<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export function upsertOfflineQueueItem<T>(items: OfflineQueueItem<T>[], item: OfflineQueueItem<T>) {
  return [...items.filter((queued) => queued.idempotencyKey !== item.idempotencyKey), item]
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

export function filterOfflineQueueItems<T>(items: Array<OfflineQueueItem<T>>, kind?: OfflineQueueKind, matches?: (item: OfflineQueueItem<T>) => boolean) {
  return items.filter((item) => (!kind || item.kind === kind) && (!matches || matches(item)));
}

export async function enqueueOfflineRequest<T>(item: OfflineQueueItem<T>) {
  const database = await openQueueDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    await complete(transaction.objectStore(STORE_NAME).put(item));
  } finally {
    database.close();
  }
}

export async function listOfflineRequests<T = unknown>(kind?: OfflineQueueKind, matches?: (item: OfflineQueueItem<T>) => boolean): Promise<Array<OfflineQueueItem<T>>> {
  const database = await openQueueDatabase();
  try {
    const items = await complete(database.transaction(STORE_NAME).objectStore(STORE_NAME).index("createdAt").getAll()) as Array<OfflineQueueItem<T>>;
    return filterOfflineQueueItems(items, kind, matches);
  } finally {
    database.close();
  }
}

export async function removeOfflineRequest(idempotencyKey: string) {
  const database = await openQueueDatabase();
  try {
    await complete(database.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).delete(idempotencyKey));
  } finally {
    database.close();
  }
}

export async function flushOfflineRequests<T>(items: Array<OfflineQueueItem<T>>, send: (item: OfflineQueueItem<T>) => Promise<boolean>) {
  const remaining: Array<OfflineQueueItem<T>> = [];
  for (const item of items) {
    if (activeFlushKeys.has(item.idempotencyKey)) {
      remaining.push(item);
      continue;
    }
    activeFlushKeys.add(item.idempotencyKey);
    try {
      if (!(await send(item))) remaining.push(item);
    } catch {
      remaining.push(item);
    } finally {
      activeFlushKeys.delete(item.idempotencyKey);
    }
  }
  return remaining;
}
