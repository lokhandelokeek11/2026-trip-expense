import { describe, expect, it } from "vitest";
import { SharingType } from "@prisma/client";
import { computeExpenseSplits, SplitCandidateMember } from "../src/services/splitEngine";
import { parseRupeesToPaise } from "../src/utils/money";

const members: SplitCandidateMember[] = [
  // Family 1 (3)
  { id: "m1", familyId: "f1", name: "M1", isActive: true, sortOrder: 1 },
  { id: "m2", familyId: "f1", name: "M2", isActive: true, sortOrder: 2 },
  { id: "m3", familyId: "f1", name: "M3", isActive: true, sortOrder: 3 },
  // Family 2 (3)
  { id: "m4", familyId: "f2", name: "M4", isActive: true, sortOrder: 4 },
  { id: "m5", familyId: "f2", name: "M5", isActive: true, sortOrder: 5 },
  { id: "m6", familyId: "f2", name: "M6", isActive: true, sortOrder: 6 },
  // Family 3 (4)
  { id: "m7", familyId: "f3", name: "M7", isActive: true, sortOrder: 7 },
  { id: "m8", familyId: "f3", name: "M8", isActive: true, sortOrder: 8 },
  { id: "m9", familyId: "f3", name: "M9", isActive: true, sortOrder: 9 },
  { id: "m10", familyId: "f3", name: "M10", isActive: true, sortOrder: 10 },
];

describe("Expense Sharing Engine (Integer Paise)", () => {
  it("TEST 1: ₹1,000 expense shared by all 10 members", () => {
    const amountPaise = parseRupeesToPaise(1000);
    const splits = computeExpenseSplits({
      amountPaise,
      sharingType: SharingType.ALL_MEMBERS,
      allMembers: members,
    });

    expect(splits).toHaveLength(10);
    for (const s of splits) {
      expect(s.allocatedAmountPaise).toBe(10000); // ₹100
    }

    const sumByFamily = (famId: string) =>
      splits.filter((s) => s.familyId === famId).reduce((acc, s) => acc + s.allocatedAmountPaise, 0);

    expect(sumByFamily("f1")).toBe(30000); // ₹300
    expect(sumByFamily("f2")).toBe(30000); // ₹300
    expect(sumByFamily("f3")).toBe(40000); // ₹400
  });

  it("TEST 2: ₹3,000 hotel expense assigned only to Family 1", () => {
    const amountPaise = parseRupeesToPaise(3000);
    const splits = computeExpenseSplits({
      amountPaise,
      sharingType: SharingType.FAMILY_WISE,
      allMembers: members,
      selectedFamilyIds: ["f1"],
    });

    expect(splits).toHaveLength(3);
    for (const s of splits) {
      expect(s.familyId).toBe("f1");
      expect(s.allocatedAmountPaise).toBe(100000); // ₹1,000
    }
    const f1Total = splits.reduce((acc, s) => acc + s.allocatedAmountPaise, 0);
    expect(f1Total).toBe(300000); // ₹3,000
  });

  it("TEST 3: ₹1,200 cab expense shared by 4 selected members", () => {
    const amountPaise = parseRupeesToPaise(1200);
    const splits = computeExpenseSplits({
      amountPaise,
      sharingType: SharingType.SELECTED_MEMBERS,
      allMembers: members,
      selectedMemberIds: ["m1", "m4", "m7", "m8"],
    });

    expect(splits).toHaveLength(4);
    for (const s of splits) {
      expect(s.allocatedAmountPaise).toBe(30000); // ₹300
    }
    const otherSplits = splits.filter((s) => !["m1", "m4", "m7", "m8"].includes(s.memberId));
    expect(otherSplits).toHaveLength(0);
  });

  it("TEST 4: ₹1,000 custom split", () => {
    const amountPaise = parseRupeesToPaise(1000);
    const splits = computeExpenseSplits({
      amountPaise,
      sharingType: SharingType.CUSTOM_SPLIT,
      allMembers: members,
      customSplits: [
        { memberId: "m1", allocatedAmountPaise: 50000 }, // ₹500
        { memberId: "m2", allocatedAmountPaise: 30000 }, // ₹300
        { memberId: "m3", allocatedAmountPaise: 20000 }, // ₹200
      ],
    });

    expect(splits).toHaveLength(3);
    expect(splits.find((s) => s.memberId === "m1")?.allocatedAmountPaise).toBe(50000);
    expect(splits.find((s) => s.memberId === "m2")?.allocatedAmountPaise).toBe(30000);
    expect(splits.find((s) => s.memberId === "m3")?.allocatedAmountPaise).toBe(20000);
  });

  it("rejects mismatched custom split sum and distributes remainder paise deterministically", () => {
    expect(() =>
      computeExpenseSplits({
        amountPaise: 100000,
        sharingType: SharingType.CUSTOM_SPLIT,
        allMembers: members,
        customSplits: [{ memberId: "m1", allocatedAmountPaise: 90000 }],
      })
    ).toThrow();

    // Non-divisible amount: ₹100.00 (10000 paise) / 3 = 3334 + 3333 + 3333 = 10000 paise exact!
    const splits = computeExpenseSplits({
      amountPaise: 10000,
      sharingType: SharingType.FAMILY_WISE,
      allMembers: members,
      selectedFamilyIds: ["f1"],
    });
    const sum = splits.reduce((acc, s) => acc + s.allocatedAmountPaise, 0);
    expect(sum).toBe(10000);
  });
});
