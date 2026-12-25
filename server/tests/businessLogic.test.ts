import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import { PaymentMode, SharingType, UserRole } from "@prisma/client";
import { createApp } from "../src/app";
import { prisma } from "../src/config/prisma";
import { computeExpenseSplits } from "../src/services/splitEngine";
import { parseRupeesToPaise } from "../src/utils/money";

const app = createApp();

describe("TripLedger Critical Business Logic & Security Integration Suite", () => {
  let tripId: string;
  let adminToken: string;
  let memberToken: string;
  let adminUserId: string;
  let memberUserId: string;
  let familyIds: string[] = [];
  let memberIds: string[] = []; // [0..2]=Fam1, [3..5]=Fam2, [6..9]=Fam3
  let destIds: string[] = [];
  let catIds: Record<string, string> = {};

  beforeAll(async () => {
    // Create an isolated test trip with 3 families (3 + 3 + 4 = 10 members), 2 destinations, 3 categories
    const trip = await prisma.trip.create({
      data: {
        name: "__TEST_TRIP_2026__",
        startDate: new Date("2026-12-26T00:00:00.000Z"),
        endDate: new Date("2026-12-28T00:00:00.000Z"),
        totalBudgetPaise: 5000000, // ₹50,000
        isActive: false,
      },
    });
    tripId = trip.id;

    const d1 = await prisma.destination.create({
      data: {
        tripId,
        name: "Tirupati",
        arrivalDate: new Date("2026-12-26T00:00:00.000Z"),
        departureDate: new Date("2026-12-27T00:00:00.000Z"),
        sortOrder: 1,
      },
    });
    const d2 = await prisma.destination.create({
      data: {
        tripId,
        name: "Ooty",
        arrivalDate: new Date("2026-12-28T00:00:00.000Z"),
        departureDate: new Date("2026-12-28T00:00:00.000Z"),
        sortOrder: 2,
      },
    });
    destIds = [d1.id, d2.id];

    await prisma.tripDay.createMany({
      data: [
        { tripId, date: new Date("2026-12-26T00:00:00.000Z"), dayNumber: 1, destinationId: d1.id },
        { tripId, date: new Date("2026-12-27T00:00:00.000Z"), dayNumber: 2, destinationId: d1.id },
        { tripId, date: new Date("2026-12-28T00:00:00.000Z"), dayNumber: 3, destinationId: d2.id },
      ],
    });

    const f1 = await prisma.family.create({ data: { tripId, name: "Test Family 1", code: "TF1", sortOrder: 1 } });
    const f2 = await prisma.family.create({ data: { tripId, name: "Test Family 2", code: "TF2", sortOrder: 2 } });
    const f3 = await prisma.family.create({ data: { tripId, name: "Test Family 3", code: "TF3", sortOrder: 3 } });
    familyIds = [f1.id, f2.id, f3.id];

    const famMapping = [
      f1.id, f1.id, f1.id,
      f2.id, f2.id, f2.id,
      f3.id, f3.id, f3.id, f3.id,
    ];

    for (let i = 0; i < 10; i++) {
      const m = await prisma.member.create({
        data: {
          tripId,
          familyId: famMapping[i],
          name: `Test Member ${i + 1}`,
          isAdmin: i === 0,
          sortOrder: i + 1,
        },
      });
      memberIds.push(m.id);
    }

    const hash = await bcrypt.hash("TestPass@123", 8);
    const adminUser = await prisma.user.create({
      data: {
        memberId: memberIds[0],
        email: `testadmin-${tripId}@tripledger.in`,
        name: "Test Admin",
        passwordHash: hash,
        role: UserRole.ADMIN,
      },
    });
    adminUserId = adminUser.id;

    const memberUser = await prisma.user.create({
      data: {
        memberId: memberIds[3],
        email: `testmember-${tripId}@tripledger.in`,
        name: "Test Member ReadOnly",
        passwordHash: hash,
        role: UserRole.MEMBER,
      },
    });
    memberUserId = memberUser.id;

    for (const [slug, name] of [
      ["food-beverages", "Food & Beverages"],
      ["transportation", "Transportation"],
      ["accommodation", "Accommodation"],
    ]) {
      const cat = await prisma.category.create({
        data: { tripId, name, slug, sortOrder: 1 },
      });
      catIds[slug] = cat.id;
    }

    const adminLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: adminUser.email, password: "TestPass@123" });
    adminToken = adminLogin.body.data.token;

    const memberLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: memberUser.email, password: "TestPass@123" });
    memberToken = memberLogin.body.data.token;
  });

  afterAll(async () => {
    await prisma.activityLog.deleteMany({ where: { tripId } });
    await prisma.expenseSplit.deleteMany({ where: { expense: { tripId } } });
    await prisma.expense.deleteMany({ where: { tripId } });
    await prisma.user.deleteMany({ where: { id: { in: [adminUserId, memberUserId] } } });
    await prisma.trip.delete({ where: { id: tripId } });
    await prisma.$disconnect();
  });

  it("Unit: deterministic integer-paise split remainder sums exactly to amountPaise", () => {
    const candidates = memberIds.slice(0, 3).map((id, i) => ({
      id,
      familyId: familyIds[0],
      name: `M${i}`,
      isActive: true,
      sortOrder: i,
    }));
    const splits = computeExpenseSplits({
      amountPaise: 10000, // ₹100.00 / 3 = 3334, 3333, 3333
      sharingType: SharingType.ALL_MEMBERS,
      allMembers: candidates,
    });
    expect(splits.map((s) => s.allocatedAmountPaise)).toEqual([3334, 3333, 3333]);
    expect(splits.reduce((s, x) => s + x.allocatedAmountPaise, 0)).toBe(10000);
  });

  it("TEST 1: ₹1,000 expense shared by all 10 members -> ₹100/person; F1 ₹300, F2 ₹300, F3 ₹400", async () => {
    const res = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId,
        title: "All Members Breakfast",
        amountPaise: parseRupeesToPaise("1000"),
        expenseDate: "2026-12-26T10:00:00.000Z",
        destinationId: destIds[0],
        categoryId: catIds["food-beverages"],
        sharingType: SharingType.ALL_MEMBERS,
        paymentMode: PaymentMode.UPI,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.splits).toHaveLength(10);
    for (const sp of res.body.data.splits) {
      expect(sp.allocatedAmountPaise).toBe(10000); // ₹100
    }

    const famRes = await request(app)
      .get(`/api/analytics/families?tripId=${tripId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    const fams = famRes.body.data;
    expect(fams[0].totalPaise).toBe(30000); // ₹300
    expect(fams[1].totalPaise).toBe(30000); // ₹300
    expect(fams[2].totalPaise).toBe(40000); // ₹400
  });

  it("TEST 2: ₹3,000 hotel expense assigned only to Family 1 -> F1 ₹3,000 (₹1,000 each), others ₹0", async () => {
    const res = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId,
        title: "Family 1 Hotel Room",
        amountPaise: 300000, // ₹3,000
        expenseDate: "2026-12-26T15:00:00.000Z",
        destinationId: destIds[0],
        categoryId: catIds["accommodation"],
        sharingType: SharingType.FAMILY_WISE,
        selectedFamilyIds: [familyIds[0]],
        paymentMode: PaymentMode.CREDIT_CARD,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.splits).toHaveLength(3);
    for (const sp of res.body.data.splits) {
      expect(sp.familyId).toBe(familyIds[0]);
      expect(sp.allocatedAmountPaise).toBe(100000); // ₹1,000
    }

    const famRes = await request(app)
      .get(`/api/analytics/families?tripId=${tripId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    const fams = famRes.body.data;
    expect(fams[0].totalPaise).toBe(30000 + 300000); // ₹300 + ₹3,000 = ₹3,300
    expect(fams[1].totalPaise).toBe(30000);          // ₹300
    expect(fams[2].totalPaise).toBe(40000);          // ₹400
  });

  it("TEST 3: ₹1,200 cab expense shared by 4 selected members -> ₹300 each, others ₹0", async () => {
    const chosen4 = [memberIds[0], memberIds[3], memberIds[6], memberIds[7]];
    const res = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId,
        title: "Local Sightseeing Cab",
        amountPaise: 120000, // ₹1,200
        expenseDate: "2026-12-27T11:00:00.000Z",
        destinationId: destIds[0],
        categoryId: catIds["transportation"],
        sharingType: SharingType.SELECTED_MEMBERS,
        selectedMemberIds: chosen4,
        paymentMode: PaymentMode.CASH,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.splits).toHaveLength(4);
    for (const sp of res.body.data.splits) {
      expect(chosen4).toContain(sp.memberId);
      expect(sp.allocatedAmountPaise).toBe(30000); // ₹300
    }
  });

  it("TEST 4: ₹1,000 custom split (500 / 300 / 200) and rejects mismatched sum", async () => {
    const badRes = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId,
        title: "Invalid Custom Split",
        amountPaise: 100000,
        expenseDate: "2026-12-28T09:00:00.000Z",
        destinationId: destIds[1],
        categoryId: catIds["food-beverages"],
        sharingType: SharingType.CUSTOM_SPLIT,
        customSplits: [
          { memberId: memberIds[0], allocatedAmountPaise: 50000 },
          { memberId: memberIds[1], allocatedAmountPaise: 30000 },
        ],
      });
    expect(badRes.status).toBe(400);

    const okRes = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId,
        title: "Custom Dinner Split",
        amountPaise: 100000,
        expenseDate: "2026-12-28T20:00:00.000Z",
        destinationId: destIds[1],
        categoryId: catIds["food-beverages"],
        sharingType: SharingType.CUSTOM_SPLIT,
        customSplits: [
          { memberId: memberIds[0], allocatedAmountPaise: 50000 },
          { memberId: memberIds[1], allocatedAmountPaise: 30000 },
          { memberId: memberIds[2], allocatedAmountPaise: 20000 },
        ],
      });

    expect(okRes.status).toBe(201);
    const splitsByMember = new Map(
      okRes.body.data.splits.map((s: { memberId: string; allocatedAmountPaise: number }) => [
        s.memberId,
        s.allocatedAmountPaise,
      ])
    );
    expect(splitsByMember.get(memberIds[0])).toBe(50000);
    expect(splitsByMember.get(memberIds[1])).toBe(30000);
    expect(splitsByMember.get(memberIds[2])).toBe(20000);
  });

  it("TEST 5: All dashboard, family, individual, category & destination totals reconcile exactly", async () => {
    const [ovRes, famRes, indRes, catRes, destRes] = await Promise.all([
      request(app).get(`/api/analytics/overview?tripId=${tripId}`).set("Authorization", `Bearer ${adminToken}`),
      request(app).get(`/api/analytics/families?tripId=${tripId}`).set("Authorization", `Bearer ${adminToken}`),
      request(app).get(`/api/analytics/individuals?tripId=${tripId}`).set("Authorization", `Bearer ${adminToken}`),
      request(app).get(`/api/analytics/categories?tripId=${tripId}`).set("Authorization", `Bearer ${adminToken}`),
      request(app).get(`/api/analytics/destinations?tripId=${tripId}`).set("Authorization", `Bearer ${adminToken}`),
    ]);

    // Total from Tests 1-4 = ₹1,000 + ₹3,000 + ₹1,200 + ₹1,000 = ₹6,200 = 620,000 paise
    const expectedTotal = 620000;
    expect(ovRes.body.data.summary.totalExpenditurePaise).toBe(expectedTotal);
    expect(ovRes.body.data.summary.totalFamilyReconciledPaise).toBe(expectedTotal);

    const famSum = famRes.body.data.reduce((s: number, f: { totalPaise: number }) => s + f.totalPaise, 0);
    const indSum = indRes.body.data.reduce((s: number, m: { totalPaise: number }) => s + m.totalPaise, 0);
    const catSum = catRes.body.data.reduce((s: number, c: { totalPaise: number }) => s + c.totalPaise, 0);
    const destSum = destRes.body.data.reduce((s: number, d: { totalPaise: number }) => s + d.totalPaise, 0);

    expect(famSum).toBe(expectedTotal);
    expect(indSum).toBe(expectedTotal);
    expect(catSum).toBe(expectedTotal);
    expect(destSum).toBe(expectedTotal);
  });

  it("TEST 6: Edit an expense reverses old allocations and applies new allocations cleanly", async () => {
    const createRes = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId,
        title: "Editable Petrol Bill",
        amountPaise: 100000, // ₹1,000 all 10
        expenseDate: "2026-12-28T12:00:00.000Z",
        destinationId: destIds[1],
        categoryId: catIds["transportation"],
        sharingType: SharingType.ALL_MEMBERS,
      });
    const expId = createRes.body.data.id;

    // Edit to ₹2,000 assigned only to Family 2 (3 members -> ₹666.67 etc)
    const editRes = await request(app)
      .patch(`/api/expenses/${expId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        amountPaise: 200000,
        sharingType: SharingType.FAMILY_WISE,
        selectedFamilyIds: [familyIds[1]],
      });

    expect(editRes.status).toBe(200);
    expect(editRes.body.data.splits).toHaveLength(3);
    const sumSplits = editRes.body.data.splits.reduce(
      (s: number, x: { allocatedAmountPaise: number }) => s + x.allocatedAmountPaise,
      0
    );
    expect(sumSplits).toBe(200000);
    for (const sp of editRes.body.data.splits) {
      expect(sp.familyId).toBe(familyIds[1]);
    }

    // Total now = 620,000 + 200,000 = 820,000
    const ovRes = await request(app)
      .get(`/api/analytics/overview?tripId=${tripId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(ovRes.body.data.summary.totalExpenditurePaise).toBe(820000);
  });

  it("TEST 7: Delete an expense excludes it from summaries and preserves deletion in audit log", async () => {
    const createRes = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId,
        title: "Temporary Mistake Bill",
        amountPaise: 50000,
        expenseDate: "2026-12-28T14:00:00.000Z",
        destinationId: destIds[1],
        categoryId: catIds["food-beverages"],
        sharingType: SharingType.ALL_MEMBERS,
      });
    const expId = createRes.body.data.id;

    const delRes = await request(app)
      .delete(`/api/expenses/${expId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);

    // Overview should remain at 820,000 paise (excluded)
    const ovRes = await request(app)
      .get(`/api/analytics/overview?tripId=${tripId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(ovRes.body.data.summary.totalExpenditurePaise).toBe(820000);

    // Audit log must preserve DELETE_EXPENSE record
    const auditRes = await request(app)
      .get(`/api/trips/${tripId}/activity-logs`)
      .set("Authorization", `Bearer ${adminToken}`);
    const deleteLog = auditRes.body.data.find(
      (l: { action: string; entityId: string }) =>
        l.action === "DELETE_EXPENSE" && l.entityId === expId
    );
    expect(deleteLog).toBeDefined();
  });

  it("TEST 8: Offline expense synchronization with clientId is idempotent (no duplicates)", async () => {
    const clientId = "offline-uuid-test-123456";
    const payload = {
      clientId,
      tripId,
      title: "Offline Roadside Tea",
      amountPaise: 20000, // ₹200
      expenseDate: "2026-12-28T16:00:00.000Z",
      destinationId: destIds[1],
      categoryId: catIds["food-beverages"],
      sharingType: SharingType.ALL_MEMBERS,
    };

    const first = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(payload);
    expect(first.status).toBe(201);

    // Retry sync with same clientId
    const second = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(payload);
    expect(second.status).toBe(200);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(second.body.meta?.deduplicated).toBe(true);

    // Confirm only one record in DB and total increased once (820,000 + 20,000 = 840,000)
    const ovRes = await request(app)
      .get(`/api/analytics/overview?tripId=${tripId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(ovRes.body.data.summary.totalExpenditurePaise).toBe(840000);
  });

  it("Security: Trip Member is strictly read-only and gets 403 on write endpoints", async () => {
    const r1 = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ title: "Hack" });
    expect(r1.status).toBe(403);

    const r2 = await request(app)
      .post("/api/categories")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tripId, name: "Hack Cat" });
    expect(r2.status).toBe(403);

    const r3 = await request(app)
      .post("/api/members")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tripId, familyId: familyIds[0], name: "Hack Member" });
    expect(r3.status).toBe(403);

    const r4 = await request(app)
      .post("/api/budgets")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tripId, allocatedAmountPaise: 100 });
    expect(r4.status).toBe(403);

    // Member CAN read overview analytics
    const okRead = await request(app)
      .get(`/api/analytics/overview?tripId=${tripId}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(okRead.status).toBe(200);
  });

  it("Reports: Generates valid PDF and 7-sheet Excel exports", async () => {
    const pdfRes = await request(app)
      .get(`/api/reports/trip?tripId=${tripId}&format=pdf`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers["content-type"]).toContain("application/pdf");
    expect(pdfRes.body.slice(0, 4).toString()).toBe("%PDF");

    const xlsxRes = await request(app)
      .get(`/api/reports/trip?tripId=${tripId}&format=xlsx`)
      .set("Authorization", `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(xlsxRes.status).toBe(200);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.body);
    const sheetNames = wb.worksheets.map((s) => s.name);
    expect(sheetNames).toEqual([
      "Overview",
      "All Expenses",
      "Family Summary",
      "Individual Summary",
      "Category Summary",
      "Daily Summary",
      "Destination Summary",
    ]);
  });
});
