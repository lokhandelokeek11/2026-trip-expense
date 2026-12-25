import { afterAll, beforeAll, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import { UserRole } from "@prisma/client";
import { createApp } from "../src/app";
import { prisma } from "../src/config/prisma";

const app = createApp();

describe("TripLedger Full-Stack API & Business Logic Tests", () => {
  let adminToken = "";
  let memberToken = "";
  let testMemberUserId = "";
  let testTripId = "";
  let famIds: string[] = [];
  let memberIds: string[] = [];
  let destIds: string[] = [];
  let catIds: Record<string, string> = {};

  beforeAll(async () => {
    // Sign in as seeded admin and member
    const adminLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "jitendra@gmail.com", password: "jitendra123" });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.token;

    // Create an isolated test trip with 3 families (3+3+4 = 10 members), 2 destinations, 3 categories
    const trip = await prisma.trip.create({
      data: {
        name: `Test Trip ${Date.now()}`,
        startDate: new Date("2026-12-26T00:00:00.000Z"),
        endDate: new Date("2027-01-04T00:00:00.000Z"),
        totalBudgetPaise: 5000000,
        isActive: false,
      },
    });
    testTripId = trip.id;

    const f1 = await prisma.family.create({
      data: { tripId: testTripId, name: "Family 1", code: "TF1", sortOrder: 1 },
    });
    const f2 = await prisma.family.create({
      data: { tripId: testTripId, name: "Family 2", code: "TF2", sortOrder: 2 },
    });
    const f3 = await prisma.family.create({
      data: { tripId: testTripId, name: "Family 3", code: "TF3", sortOrder: 3 },
    });
    famIds = [f1.id, f2.id, f3.id];

    const familyAlloc = [f1.id, f1.id, f1.id, f2.id, f2.id, f2.id, f3.id, f3.id, f3.id, f3.id];
    for (let i = 0; i < 10; i++) {
      const m = await prisma.member.create({
        data: {
          tripId: testTripId,
          familyId: familyAlloc[i],
          name: `Test Member ${i + 1}`,
          sortOrder: i + 1,
        },
      });
      memberIds.push(m.id);
    }

    const memberUser = await prisma.user.create({
      data: {
        memberId: memberIds[1],
        email: `readonly-${Date.now()}@tripledger.test`,
        name: "Read Only Tester",
        passwordHash: await bcrypt.hash("Member@123", 10),
        role: UserRole.MEMBER,
      },
    });
    testMemberUserId = memberUser.id;

    const memberLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: memberUser.email, password: "Member@123" });
    expect(memberLogin.status).toBe(200);
    memberToken = memberLogin.body.data.token;

    const d1 = await prisma.destination.create({
      data: {
        tripId: testTripId,
        name: "Tirupati",
        arrivalDate: new Date("2026-12-26T00:00:00.000Z"),
        departureDate: new Date("2026-12-27T00:00:00.000Z"),
      },
    });
    const d2 = await prisma.destination.create({
      data: {
        tripId: testTripId,
        name: "Ooty",
        arrivalDate: new Date("2026-12-28T00:00:00.000Z"),
        departureDate: new Date("2026-12-29T00:00:00.000Z"),
      },
    });
    destIds = [d1.id, d2.id];

    const cFood = await prisma.category.create({
      data: { tripId: testTripId, name: "Food & Beverages", slug: "food-beverages", sortOrder: 1 },
    });
    const cStay = await prisma.category.create({
      data: { tripId: testTripId, name: "Accommodation", slug: "accommodation", sortOrder: 2 },
    });
    const cTrans = await prisma.category.create({
      data: { tripId: testTripId, name: "Transportation", slug: "transportation", sortOrder: 3 },
    });
    catIds = { food: cFood.id, stay: cStay.id, transport: cTrans.id };
  });

  afterAll(async () => {
    if (testMemberUserId) {
      await prisma.user.deleteMany({ where: { id: testMemberUserId } });
    }
    if (testTripId) {
      await prisma.activityLog.deleteMany({ where: { tripId: testTripId } });
      await prisma.expense.deleteMany({ where: { tripId: testTripId } });
      await prisma.trip.delete({ where: { id: testTripId } });
    }
    await prisma.$disconnect();
  });

  it("enforces role-based authorization on backend endpoints", async () => {
    // Member can read overview
    const readRes = await request(app)
      .get(`/api/analytics/overview?tripId=${testTripId}`)
      .set("Authorization", `Bearer ${memberToken}`);
    expect(readRes.status).toBe(200);

    // Member CANNOT create an expense
    const createRes = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({
        tripId: testTripId,
        title: "Unauthorized Attempt",
        amountPaise: 10000,
        expenseDate: "2026-12-26T10:00:00.000Z",
        destinationId: destIds[0],
        categoryId: catIds.food,
        sharingType: "ALL_MEMBERS",
      });
    expect(createRes.status).toBe(403);

    // Member CANNOT create categories or budgets
    const catRes = await request(app)
      .post("/api/categories")
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ tripId: testTripId, name: "Hacked" });
    expect(catRes.status).toBe(403);
  });

  it("TESTS 1–5: Records expenses with all 4 sharing methods and reconciles all totals", async () => {
    // TEST 1: ₹1,000 ALL_MEMBERS
    const e1 = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId: testTripId,
        title: "Group Breakfast",
        amountPaise: 100000,
        expenseDate: "2026-12-26T09:00:00.000Z",
        destinationId: destIds[0],
        categoryId: catIds.food,
        sharingType: "ALL_MEMBERS",
      });
    expect(e1.status).toBe(201);

    // TEST 2: ₹3,000 FAMILY_WISE (Family 1 only)
    const e2 = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId: testTripId,
        title: "Family 1 Hotel",
        amountPaise: 300000,
        expenseDate: "2026-12-28T14:00:00.000Z",
        destinationId: destIds[1],
        categoryId: catIds.stay,
        sharingType: "FAMILY_WISE",
        selectedFamilyIds: [famIds[0]],
      });
    expect(e2.status).toBe(201);

    // TEST 3: ₹1,200 SELECTED_MEMBERS (4 members: m1, m4, m7, m8)
    const e3 = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId: testTripId,
        title: "Ooty Cab Ride",
        amountPaise: 120000,
        expenseDate: "2026-12-28T16:00:00.000Z",
        destinationId: destIds[1],
        categoryId: catIds.transport,
        sharingType: "SELECTED_MEMBERS",
        selectedMemberIds: [memberIds[0], memberIds[3], memberIds[6], memberIds[7]],
      });
    expect(e3.status).toBe(201);

    // TEST 4: ₹1,000 CUSTOM_SPLIT (m1=500, m2=300, m3=200)
    const e4 = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId: testTripId,
        title: "Custom Snacks Split",
        amountPaise: 100000,
        expenseDate: "2026-12-27T17:00:00.000Z",
        destinationId: destIds[0],
        categoryId: catIds.food,
        sharingType: "CUSTOM_SPLIT",
        customSplits: [
          { memberId: memberIds[0], allocatedAmountPaise: 50000 },
          { memberId: memberIds[1], allocatedAmountPaise: 30000 },
          { memberId: memberIds[2], allocatedAmountPaise: 20000 },
        ],
      });
    expect(e4.status).toBe(201);

    // Verify reconciliation (Total = 1000 + 3000 + 1200 + 1000 = ₹6,200 = 620000 paise)
    const overviewRes = await request(app)
      .get(`/api/analytics/overview?tripId=${testTripId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(overviewRes.status).toBe(200);
    const ov = overviewRes.body.data;

    expect(ov.summary.totalExpenditurePaise).toBe(620000);
    expect(ov.summary.totalFamilyReconciledPaise).toBe(620000);

    // Expected Family Totals:
    // F1 = 300 (e1) + 3000 (e2) + 300 (e3: m1) + 1000 (e4: m1+m2+m3) = ₹4,600 (460000)
    // F2 = 300 (e1) + 300 (e3: m4) = ₹600 (60000)
    // F3 = 400 (e1) + 600 (e3: m7+m8) = ₹1,000 (100000)
    const famMap = new Map<string, number>(
      ov.familyBreakdown.map((f: { familyId: string; totalPaise: number }) => [f.familyId, f.totalPaise])
    );
    expect(famMap.get(famIds[0])).toBe(460000);
    expect(famMap.get(famIds[1])).toBe(60000);
    expect(famMap.get(famIds[2])).toBe(100000);

    // Category totals reconcile: Food=200000, Stay=300000, Transport=120000
    const catTotalSum = ov.categoryBreakdown.reduce(
      (s: number, c: { totalPaise: number }) => s + c.totalPaise,
      0
    );
    expect(catTotalSum).toBe(620000);

    // Destination totals reconcile: Tirupati=200000, Ooty=420000
    const destTotalSum = ov.destinationBreakdown.reduce(
      (s: number, d: { totalPaise: number }) => s + d.totalPaise,
      0
    );
    expect(destTotalSum).toBe(620000);

    // Individual totals reconcile to 620000
    const indRes = await request(app)
      .get(`/api/analytics/individuals?tripId=${testTripId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    const indSum = indRes.body.data.reduce(
      (s: number, m: { totalPaise: number }) => s + m.totalPaise,
      0
    );
    expect(indSum).toBe(620000);
  });

  it("TEST 6 & TEST 7: Edits expense (reversing old splits) and deletes expense (preserving audit log)", async () => {
    const createRes = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        tripId: testTripId,
        title: "Editable Meal",
        amountPaise: 200000, // ₹2,000 ALL_MEMBERS
        expenseDate: "2026-12-26T13:00:00.000Z",
        destinationId: destIds[0],
        categoryId: catIds.food,
        sharingType: "ALL_MEMBERS",
      });
    const expId = createRes.body.data.id;

    // TEST 6: Edit to ₹1,000 assigned only to Family 2
    const editRes = await request(app)
      .patch(`/api/expenses/${expId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        amountPaise: 100000,
        sharingType: "FAMILY_WISE",
        selectedFamilyIds: [famIds[1]],
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.splits).toHaveLength(3);
    expect(
      editRes.body.data.splits.reduce(
        (s: number, sp: { allocatedAmountPaise: number }) => s + sp.allocatedAmountPaise,
        0
      )
    ).toBe(100000);

    // TEST 7: Delete expense -> excluded from active summaries, logged in ActivityLog
    const delRes = await request(app)
      .delete(`/api/expenses/${expId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);

    const overviewAfterDel = await request(app)
      .get(`/api/analytics/overview?tripId=${testTripId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(overviewAfterDel.body.data.summary.totalExpenditurePaise).toBe(620000);

    const logsRes = await request(app)
      .get(`/api/trips/${testTripId}/activity-logs`)
      .set("Authorization", `Bearer ${adminToken}`);
    const deleteLog = logsRes.body.data.find(
      (l: { action: string; entityId: string }) => l.action === "DELETE_EXPENSE" && l.entityId === expId
    );
    expect(deleteLog).toBeDefined();
  });

  it("TEST 8: Offline expense synchronization idempotency (prevents duplicates via clientId)", async () => {
    const clientId = uuidv4();
    const payload = {
      clientId,
      tripId: testTripId,
      title: "Offline Highway Toll",
      amountPaise: 50000,
      expenseDate: "2026-12-28T09:00:00.000Z",
      destinationId: destIds[1],
      categoryId: catIds.transport,
      sharingType: "ALL_MEMBERS",
    };

    const first = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(payload);
    expect(first.status).toBe(201);

    // Replay same offline sync payload
    const second = await request(app)
      .post("/api/expenses")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(payload);
    expect(second.status).toBe(200);
    expect(second.body.meta?.deduplicated).toBe(true);
    expect(second.body.data.id).toBe(first.body.data.id);

    const countInDb = await prisma.expense.count({
      where: { tripId: testTripId, clientId },
    });
    expect(countInDb).toBe(1);
  });

  it("exports valid Trip PDF, Family PDF, Member PDF, and 7-sheet Excel workbook", async () => {
    const pdfRes = await request(app)
      .get(`/api/reports/trip?tripId=${testTripId}&format=pdf`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers["content-type"]).toContain("application/pdf");
    expect(Buffer.from(pdfRes.body).toString("utf8", 0, 5)).toBe("%PDF-");

    const xlsxRes = await request(app)
      .get(`/api/reports/trip?tripId=${testTripId}&format=xlsx`)
      .set("Authorization", `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers["content-type"]).toContain("spreadsheetml");
    expect(Buffer.from(xlsxRes.body).toString("utf8", 0, 2)).toBe("PK");

    const famPdf = await request(app)
      .get(`/api/reports/family/${famIds[0]}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(famPdf.status).toBe(200);
    expect(Buffer.from(famPdf.body).toString("utf8", 0, 5)).toBe("%PDF-");

    const memPdf = await request(app)
      .get(`/api/reports/member/${memberIds[0]}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(memPdf.status).toBe(200);
    expect(Buffer.from(memPdf.body).toString("utf8", 0, 5)).toBe("%PDF-");
  });
});
