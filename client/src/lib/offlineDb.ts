import Dexie, { Table } from "dexie";
import { PaymentMode, SharingType } from "@/types";

export type OfflineSyncStatus = "PENDING_SYNC" | "SYNCED" | "SYNC_FAILED";

export interface OfflineExpenseQueueItem {
  clientId: string;
  tripId: string;
  title: string;
  description?: string;
  amountPaise: number;
  expenseDate: string;
  expenseTime?: string;
  destinationId: string;
  categoryId: string;
  subcategoryId?: string | null;
  sharingType: SharingType;
  paymentMode: PaymentMode;
  vendorName?: string;
  notes?: string;
  tags: string[];
  selectedFamilyIds?: string[];
  selectedMemberIds?: string[];
  customSplits?: Array<{ memberId: string; allocatedAmountPaise: number }>;
  status: OfflineSyncStatus;
  errorMessage?: string;
  createdAt: string;
  syncedExpenseId?: string;
}

export interface CachedSnapshot {
  key: string;
  payload: unknown;
  updatedAt: string;
}

class TripLedgerOfflineDB extends Dexie {
  offlineQueue!: Table<OfflineExpenseQueueItem, string>;
  snapshots!: Table<CachedSnapshot, string>;

  constructor() {
    super("tripledger_offline_db");
    this.version(1).stores({
      offlineQueue: "clientId, tripId, status, createdAt",
      snapshots: "key, updatedAt",
    });
  }
}

export const offlineDb = new TripLedgerOfflineDB();

export async function saveSnapshot(key: string, payload: unknown) {
  await offlineDb.snapshots.put({
    key,
    payload,
    updatedAt: new Date().toISOString(),
  });
}

export async function loadSnapshot<T>(key: string): Promise<T | null> {
  const rec = await offlineDb.snapshots.get(key);
  return rec ? (rec.payload as T) : null;
}
