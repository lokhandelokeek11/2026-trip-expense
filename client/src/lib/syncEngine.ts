import { apiRequest } from "./api";
import { offlineDb, OfflineExpenseQueueItem } from "./offlineDb";

export interface SyncResult {
  syncedCount: number;
  failedCount: number;
}

let isSyncing = false;

export async function queueOfflineExpense(
  item: Omit<OfflineExpenseQueueItem, "status" | "createdAt">
): Promise<OfflineExpenseQueueItem> {
  const record: OfflineExpenseQueueItem = {
    ...item,
    status: "PENDING_SYNC",
    createdAt: new Date().toISOString(),
  };
  await offlineDb.offlineQueue.put(record);
  return record;
}

export async function getQueueItems(tripId?: string): Promise<OfflineExpenseQueueItem[]> {
  const all = await offlineDb.offlineQueue.orderBy("createdAt").reverse().toArray();
  return tripId ? all.filter((i) => i.tripId === tripId) : all;
}

export async function syncPendingExpenses(): Promise<SyncResult> {
  if (isSyncing || !navigator.onLine) {
    return { syncedCount: 0, failedCount: 0 };
  }

  isSyncing = true;
  let syncedCount = 0;
  let failedCount = 0;

  try {
    const candidates = await offlineDb.offlineQueue
      .where("status")
      .anyOf(["PENDING_SYNC", "SYNC_FAILED"])
      .toArray();

    for (const item of candidates) {
      try {
        const res = await apiRequest<{ id: string }>("/expenses", {
          method: "POST",
          body: JSON.stringify({
            clientId: item.clientId,
            tripId: item.tripId,
            title: item.title,
            description: item.description,
            amountPaise: item.amountPaise,
            expenseDate: item.expenseDate,
            expenseTime: item.expenseTime,
            destinationId: item.destinationId,
            categoryId: item.categoryId,
            subcategoryId: item.subcategoryId || null,
            sharingType: item.sharingType,
            paymentMode: item.paymentMode,
            vendorName: item.vendorName,
            notes: item.notes,
            tags: item.tags,
            selectedFamilyIds: item.selectedFamilyIds,
            selectedMemberIds: item.selectedMemberIds,
            customSplits: item.customSplits,
          }),
        });

        await offlineDb.offlineQueue.update(item.clientId, {
          status: "SYNCED",
          syncedExpenseId: res.data.id,
          errorMessage: undefined,
        });
        syncedCount += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Sync failed";
        await offlineDb.offlineQueue.update(item.clientId, {
          status: "SYNC_FAILED",
          errorMessage: message,
        });
        failedCount += 1;
      }
    }
  } finally {
    isSyncing = false;
  }

  return { syncedCount, failedCount };
}

export async function clearSyncedQueueItems() {
  const synced = await offlineDb.offlineQueue.where("status").equals("SYNCED").toArray();
  await offlineDb.offlineQueue.bulkDelete(synced.map((s) => s.clientId));
}

export async function removeQueueItem(clientId: string) {
  await offlineDb.offlineQueue.delete(clientId);
}
