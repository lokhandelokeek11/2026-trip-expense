import { SharingType } from "@prisma/client";
import { allocateEvenlyPaise } from "../utils/money";
import { AppError } from "../utils/apiResponse";

export interface SplitCandidateMember {
  id: string;
  familyId: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

export interface CustomSplitInput {
  memberId: string;
  allocatedAmountPaise: number;
}

export interface ComputeSplitsInput {
  amountPaise: number;
  sharingType: SharingType;
  allMembers: SplitCandidateMember[];
  selectedFamilyIds?: string[];
  selectedMemberIds?: string[];
  customSplits?: CustomSplitInput[];
}

export interface ComputedSplit {
  memberId: string;
  familyId: string;
  allocatedAmountPaise: number;
}

/**
 * Pure, deterministic, integer-paise expense sharing engine.
 * Guarantees that sum(allocatedAmountPaise) === amountPaise.
 */
export function computeExpenseSplits(input: ComputeSplitsInput): ComputedSplit[] {
  const { amountPaise, sharingType, allMembers } = input;

  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new AppError("Expense amount must be a positive integer in paise", 400);
  }

  const activeMembers = allMembers
    .filter((m) => m.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

  const memberMap = new Map(allMembers.map((m) => [m.id, m]));

  if (sharingType === SharingType.ALL_MEMBERS) {
    if (activeMembers.length === 0) {
      throw new AppError("No active members found in this trip", 400);
    }
    const allocations = allocateEvenlyPaise(amountPaise, activeMembers.length);
    return activeMembers.map((m, idx) => ({
      memberId: m.id,
      familyId: m.familyId,
      allocatedAmountPaise: allocations[idx],
    }));
  }

  if (sharingType === SharingType.FAMILY_WISE) {
    const familyIdSet = new Set(input.selectedFamilyIds || []);
    if (familyIdSet.size === 0) {
      throw new AppError("Select at least one family for FAMILY_WISE sharing", 400);
    }
    const familyMembers = activeMembers.filter((m) => familyIdSet.has(m.familyId));
    if (familyMembers.length === 0) {
      throw new AppError("Selected families have no active members", 400);
    }
    const allocations = allocateEvenlyPaise(amountPaise, familyMembers.length);
    return familyMembers.map((m, idx) => ({
      memberId: m.id,
      familyId: m.familyId,
      allocatedAmountPaise: allocations[idx],
    }));
  }

  if (sharingType === SharingType.SELECTED_MEMBERS) {
    const uniqueIds = Array.from(new Set(input.selectedMemberIds || []));
    if (uniqueIds.length === 0) {
      throw new AppError("Select at least one member for SELECTED_MEMBERS sharing", 400);
    }
    const chosen: SplitCandidateMember[] = [];
    for (const id of uniqueIds) {
      const m = memberMap.get(id);
      if (!m) {
        throw new AppError(`Member ${id} does not belong to this trip`, 400);
      }
      chosen.push(m);
    }
    chosen.sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    const allocations = allocateEvenlyPaise(amountPaise, chosen.length);
    return chosen.map((m, idx) => ({
      memberId: m.id,
      familyId: m.familyId,
      allocatedAmountPaise: allocations[idx],
    }));
  }

  if (sharingType === SharingType.CUSTOM_SPLIT) {
    const customSplits = input.customSplits || [];
    if (customSplits.length === 0) {
      throw new AppError("Provide custom member allocations for CUSTOM_SPLIT", 400);
    }
    const seen = new Set<string>();
    let sum = 0;
    const result: ComputedSplit[] = [];

    for (const item of customSplits) {
      if (seen.has(item.memberId)) {
        throw new AppError(`Duplicate member in custom split: ${item.memberId}`, 400);
      }
      seen.add(item.memberId);

      const m = memberMap.get(item.memberId);
      if (!m) {
        throw new AppError(`Member ${item.memberId} does not belong to this trip`, 400);
      }
      if (!Number.isInteger(item.allocatedAmountPaise) || item.allocatedAmountPaise < 0) {
        throw new AppError("Custom split amounts must be non-negative integer paise", 400);
      }
      sum += item.allocatedAmountPaise;
      if (item.allocatedAmountPaise > 0) {
        result.push({
          memberId: m.id,
          familyId: m.familyId,
          allocatedAmountPaise: item.allocatedAmountPaise,
        });
      }
    }

    if (sum !== amountPaise) {
      throw new AppError(
        `Custom split total (${sum} paise) must equal expense amount (${amountPaise} paise)`,
        400
      );
    }

    if (result.length === 0) {
      throw new AppError("At least one member must have an allocation greater than 0", 400);
    }

    return result;
  }

  throw new AppError(`Unsupported sharing type: ${sharingType}`, 400);
}
