import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import { formatINR, paiseToRupeesNumber } from "../utils/money";
import {
  getCategoryAnalytics,
  getDailyAnalytics,
  getDestinationAnalytics,
  getFamilyAnalytics,
  getIndividualAnalytics,
  getOverviewAnalytics,
} from "./analytics.service";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/apiResponse";

function formatDateDisplay(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function addPdfHeader(doc: PDFKit.PDFDocument, title: string, subtitle: string) {
  doc
    .rect(0, 0, doc.page.width, 86)
    .fill("#0f4c3a");
  doc
    .fillColor("#ffffff")
    .fontSize(20)
    .font("Helvetica-Bold")
    .text("TripLedger", 40, 22);
  doc
    .fontSize(10)
    .font("Helvetica")
    .fillColor("#d1fae5")
    .text("Every Rupee. Every Journey. Accounted For.", 40, 48);

  doc
    .fillColor("#ffffff")
    .fontSize(14)
    .font("Helvetica-Bold")
    .text(title, 40, 22, { align: "right", width: doc.page.width - 80 });
  doc
    .fontSize(9.5)
    .font("Helvetica")
    .fillColor("#d1fae5")
    .text(subtitle, 40, 44, { align: "right", width: doc.page.width - 80 });

  doc.moveDown(3);
  doc.fillColor("#0f172a");
  doc.y = 104;
}

function addSectionTitle(doc: PDFKit.PDFDocument, title: string) {
  if (doc.y > doc.page.height - 100) doc.addPage();
  doc.moveDown(0.5);
  doc.font("Helvetica-Bold").fontSize(12).fillColor("#0f4c3a").text(title);
  doc
    .moveTo(40, doc.y + 2)
    .lineTo(doc.page.width - 40, doc.y + 2)
    .strokeColor("#cbd5e1")
    .lineWidth(0.75)
    .stroke();
  doc.moveDown(0.5);
  doc.font("Helvetica").fontSize(9.5).fillColor("#1e293b");
}

function addTwoColRow(doc: PDFKit.PDFDocument, left: string, right: string, bold = false) {
  if (doc.y > doc.page.height - 50) doc.addPage();
  const y = doc.y;
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9.5);
  doc.text(left, 44, y, { width: 340 });
  doc.text(right, 384, y, { width: doc.page.width - 428, align: "right" });
  doc.y = Math.max(doc.y, y + 14);
}

export async function generateTripPdfBuffer(tripId: string): Promise<Buffer> {
  const [overview, families, individuals, categories, daily, destinations] = await Promise.all([
    getOverviewAnalytics(tripId),
    getFamilyAnalytics(tripId),
    getIndividualAnalytics(tripId),
    getCategoryAnalytics(tripId),
    getDailyAnalytics(tripId),
    getDestinationAnalytics(tripId),
  ]);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: "A4" });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    addPdfHeader(
      doc,
      "Complete Trip Financial Report",
      `${overview.trip.name} (${formatDateDisplay(overview.trip.startDate)} – ${formatDateDisplay(overview.trip.endDate)})`
    );

    addSectionTitle(doc, "1. Trip Summary");
    addTwoColRow(doc, "Total Trip Expenditure", formatINR(overview.summary.totalExpenditurePaise), true);
    addTwoColRow(doc, "Number of Travellers", String(overview.trip.memberCount));
    addTwoColRow(doc, "Average Expenditure Per Person", formatINR(overview.summary.avgPerPersonPaise));
    addTwoColRow(doc, "Total Expenses Recorded", String(overview.summary.expenseCount));
    addTwoColRow(doc, "Average Daily Expenditure", formatINR(overview.summary.avgDailyPaise));
    addTwoColRow(doc, "Configured Trip Budget", formatINR(overview.summary.totalBudgetPaise));
    addTwoColRow(doc, "Remaining Budget", formatINR(overview.summary.remainingBudgetPaise));

    addSectionTitle(doc, "2. Family-Wise Expenditure Summary");
    for (const fam of families) {
      addTwoColRow(
        doc,
        `${fam.familyName} (${fam.memberCount} members | Avg ${formatINR(fam.avgPerMemberPaise)}/person)`,
        formatINR(fam.totalPaise),
        true
      );
    }

    addSectionTitle(doc, "3. Individual Traveller Summary");
    for (const ind of individuals) {
      addTwoColRow(doc, `${ind.name} (${ind.familyName})`, formatINR(ind.totalPaise));
    }

    addSectionTitle(doc, "4. Category-Wise Breakdown");
    for (const cat of categories) {
      if (cat.totalPaise > 0 || cat.expenseCount > 0) {
        addTwoColRow(doc, `${cat.name} (${cat.expenseCount} expenses, ${cat.sharePct}%)`, formatINR(cat.totalPaise));
      }
    }

    addSectionTitle(doc, "5. Destination-Wise Breakdown");
    for (const dest of destinations) {
      addTwoColRow(doc, `${dest.name} (${dest.expenseCount} expenses)`, formatINR(dest.totalPaise));
    }

    addSectionTitle(doc, "6. Daily Expenditure Summary");
    for (const day of daily) {
      addTwoColRow(
        doc,
        `Day ${day.dayNumber || "-"} — ${formatDateDisplay(day.date)} (${day.destinationName || "-"}, ${day.expenseCount} items)`,
        formatINR(day.totalPaise)
      );
    }

    doc.end();
  });
}

export async function generateFamilyPdfBuffer(familyId: string): Promise<Buffer> {
  const family = await prisma.family.findUnique({ where: { id: familyId } });
  if (!family) throw new AppError("Family not found", 404);

  const [trip, families] = await Promise.all([
    prisma.trip.findUnique({ where: { id: family.tripId } }),
    getFamilyAnalytics(family.tripId),
  ]);
  const famData = families.find((f) => f.familyId === familyId);
  if (!famData || !trip) throw new AppError("Family analytics not found", 404);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: "A4" });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    addPdfHeader(doc, `Family Statement — ${famData.familyName}`, trip.name);

    addSectionTitle(doc, "Family Overview");
    addTwoColRow(doc, "Family Name", famData.familyName, true);
    addTwoColRow(doc, "Members Count", String(famData.memberCount));
    addTwoColRow(doc, "Total Family Expenditure", formatINR(famData.totalPaise), true);
    addTwoColRow(doc, "Average Per Member", formatINR(famData.avgPerMemberPaise));

    addSectionTitle(doc, "Individual Member Expenditure");
    for (const m of famData.members) {
      addTwoColRow(doc, m.name, formatINR(m.totalPaise));
    }

    addSectionTitle(doc, "Category-Wise Expenditure");
    for (const c of famData.categoryBreakdown) {
      addTwoColRow(doc, c.name, formatINR(c.totalPaise));
    }

    addSectionTitle(doc, "Allocated Transactions");
    for (const tx of famData.transactions) {
      addTwoColRow(
        doc,
        `${formatDateDisplay(tx.expenseDate)} | ${tx.title} (${tx.destinationName} • ${tx.categoryName})`,
        formatINR(tx.familyAllocatedPaise)
      );
    }

    doc.end();
  });
}

export async function generateMemberPdfBuffer(memberId: string): Promise<Buffer> {
  const member = await prisma.member.findUnique({ where: { id: memberId } });
  if (!member) throw new AppError("Member not found", 404);

  const [trip, individuals] = await Promise.all([
    prisma.trip.findUnique({ where: { id: member.tripId } }),
    getIndividualAnalytics(member.tripId),
  ]);
  const indData = individuals.find((m) => m.memberId === memberId);
  if (!indData || !trip) throw new AppError("Member analytics not found", 404);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: "A4" });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    addPdfHeader(doc, `Individual Statement — ${indData.name}`, `${indData.familyName} | ${trip.name}`);

    addSectionTitle(doc, "Member Summary");
    addTwoColRow(doc, "Traveller", indData.name, true);
    addTwoColRow(doc, "Family", indData.familyName);
    addTwoColRow(doc, "Total Allocated Expenditure", formatINR(indData.totalPaise), true);

    addSectionTitle(doc, "Category Totals");
    for (const c of indData.categoryBreakdown) {
      addTwoColRow(doc, c.name, formatINR(c.totalPaise));
    }

    addSectionTitle(doc, "Chronological Expense History");
    for (const tx of indData.transactions) {
      addTwoColRow(
        doc,
        `${formatDateDisplay(tx.expenseDate)} | ${tx.title} (${tx.categoryName} • ${tx.destinationName})`,
        formatINR(tx.allocatedAmountPaise)
      );
    }

    doc.end();
  });
}

export async function generateTripExcelBuffer(tripId: string): Promise<Buffer> {
  const [overview, families, individuals, categories, daily, destinations, expenses] = await Promise.all([
    getOverviewAnalytics(tripId),
    getFamilyAnalytics(tripId),
    getIndividualAnalytics(tripId),
    getCategoryAnalytics(tripId),
    getDailyAnalytics(tripId),
    getDestinationAnalytics(tripId),
    prisma.expense.findMany({
      where: { tripId, deletedAt: null },
      include: {
        category: true,
        subcategory: true,
        destination: true,
        splits: { include: { member: true, family: true } },
      },
      orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const wb = new ExcelJS.Workbook();
  wb.creator = "TripLedger";
  wb.created = new Date();

  const styleHeader = (row: ExcelJS.Row) => {
    row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F4C3A" } };
  };

  // 1. Overview
  const sOverview = wb.addWorksheet("Overview");
  sOverview.columns = [
    { header: "Metric", key: "metric", width: 35 },
    { header: "Value", key: "value", width: 28 },
  ];
  styleHeader(sOverview.getRow(1));
  sOverview.addRows([
    { metric: "Trip Name", value: overview.trip.name },
    { metric: "Dates", value: `${formatDateDisplay(overview.trip.startDate)} - ${formatDateDisplay(overview.trip.endDate)}` },
    { metric: "Total Travellers", value: overview.trip.memberCount },
    { metric: "Total Expenditure (INR)", value: paiseToRupeesNumber(overview.summary.totalExpenditurePaise) },
    { metric: "Reconciled Family Total (INR)", value: paiseToRupeesNumber(overview.summary.totalFamilyReconciledPaise) },
    { metric: "Average Per Person (INR)", value: paiseToRupeesNumber(overview.summary.avgPerPersonPaise) },
    { metric: "Total Expenses Recorded", value: overview.summary.expenseCount },
    { metric: "Average Daily Expenditure (INR)", value: paiseToRupeesNumber(overview.summary.avgDailyPaise) },
    { metric: "Configured Trip Budget (INR)", value: paiseToRupeesNumber(overview.summary.totalBudgetPaise) },
    { metric: "Remaining Budget (INR)", value: paiseToRupeesNumber(overview.summary.remainingBudgetPaise) },
  ]);

  // 2. All Expenses
  const sExpenses = wb.addWorksheet("All Expenses");
  sExpenses.columns = [
    { header: "Date", key: "date", width: 14 },
    { header: "Title", key: "title", width: 36 },
    { header: "Destination", key: "destination", width: 16 },
    { header: "Category", key: "category", width: 22 },
    { header: "Subcategory", key: "subcategory", width: 20 },
    { header: "Sharing Type", key: "sharing", width: 18 },
    { header: "Payment Mode", key: "payment", width: 16 },
    { header: "Vendor", key: "vendor", width: 22 },
    { header: "Amount (INR)", key: "amount", width: 15 },
    { header: "Split Summary", key: "splits", width: 45 },
  ];
  styleHeader(sExpenses.getRow(1));
  for (const exp of expenses) {
    sExpenses.addRow({
      date: formatDateDisplay(exp.expenseDate),
      title: exp.title,
      destination: exp.destination.name,
      category: exp.category.name,
      subcategory: exp.subcategory?.name || "-",
      sharing: exp.sharingType,
      payment: exp.paymentMode,
      vendor: exp.vendorName || "-",
      amount: paiseToRupeesNumber(exp.amountPaise),
      splits: exp.splits
        .map((s) => `${s.member.name}: ${formatINR(s.allocatedAmountPaise)}`)
        .join(", "),
    });
  }

  // 3. Family Summary
  const sFamilies = wb.addWorksheet("Family Summary");
  sFamilies.columns = [
    { header: "Family", key: "name", width: 28 },
    { header: "Members", key: "members", width: 10 },
    { header: "Total Expenditure (INR)", key: "total", width: 22 },
    { header: "Avg Per Member (INR)", key: "avg", width: 20 },
    { header: "Food (INR)", key: "food", width: 14 },
    { header: "Transport (INR)", key: "transport", width: 16 },
    { header: "Accommodation (INR)", key: "accommodation", width: 20 },
    { header: "Sightseeing (INR)", key: "sightseeing", width: 16 },
    { header: "Shopping (INR)", key: "shopping", width: 16 },
    { header: "Other (INR)", key: "other", width: 14 },
  ];
  styleHeader(sFamilies.getRow(1));
  for (const f of families) {
    sFamilies.addRow({
      name: f.familyName,
      members: f.memberCount,
      total: paiseToRupeesNumber(f.totalPaise),
      avg: paiseToRupeesNumber(f.avgPerMemberPaise),
      food: paiseToRupeesNumber(f.highlights.foodPaise),
      transport: paiseToRupeesNumber(f.highlights.transportPaise),
      accommodation: paiseToRupeesNumber(f.highlights.accommodationPaise),
      sightseeing: paiseToRupeesNumber(f.highlights.sightseeingPaise),
      shopping: paiseToRupeesNumber(f.highlights.shoppingPaise),
      other: paiseToRupeesNumber(f.highlights.otherPaise),
    });
  }

  // 4. Individual Summary
  const sIndividuals = wb.addWorksheet("Individual Summary");
  sIndividuals.columns = [
    { header: "Member", key: "name", width: 24 },
    { header: "Family", key: "family", width: 26 },
    { header: "Total (INR)", key: "total", width: 15 },
    { header: "Food (INR)", key: "food", width: 14 },
    { header: "Transport (INR)", key: "transport", width: 16 },
    { header: "Accommodation (INR)", key: "accommodation", width: 20 },
    { header: "Sightseeing (INR)", key: "sightseeing", width: 16 },
    { header: "Shopping (INR)", key: "shopping", width: 15 },
    { header: "Miscellaneous (INR)", key: "misc", width: 18 },
  ];
  styleHeader(sIndividuals.getRow(1));
  for (const ind of individuals) {
    sIndividuals.addRow({
      name: ind.name,
      family: ind.familyName,
      total: paiseToRupeesNumber(ind.totalPaise),
      food: paiseToRupeesNumber(ind.highlights.foodPaise),
      transport: paiseToRupeesNumber(ind.highlights.transportPaise),
      accommodation: paiseToRupeesNumber(ind.highlights.accommodationPaise),
      sightseeing: paiseToRupeesNumber(ind.highlights.sightseeingPaise),
      shopping: paiseToRupeesNumber(ind.highlights.shoppingPaise),
      misc: paiseToRupeesNumber(ind.highlights.miscPaise),
    });
  }

  // 5. Category Summary
  const sCategories = wb.addWorksheet("Category Summary");
  sCategories.columns = [
    { header: "Category", key: "name", width: 28 },
    { header: "Expense Count", key: "count", width: 15 },
    { header: "Total (INR)", key: "total", width: 16 },
    { header: "Share (%)", key: "share", width: 12 },
  ];
  styleHeader(sCategories.getRow(1));
  for (const cat of categories) {
    sCategories.addRow({
      name: cat.name,
      count: cat.expenseCount,
      total: paiseToRupeesNumber(cat.totalPaise),
      share: cat.sharePct,
    });
  }

  // 6. Daily Summary
  const sDaily = wb.addWorksheet("Daily Summary");
  sDaily.columns = [
    { header: "Day", key: "day", width: 8 },
    { header: "Date", key: "date", width: 14 },
    { header: "Destination", key: "dest", width: 16 },
    { header: "Count", key: "count", width: 10 },
    { header: "Total (INR)", key: "total", width: 15 },
    { header: "Food (INR)", key: "food", width: 14 },
    { header: "Transport (INR)", key: "transport", width: 16 },
    { header: "Accommodation (INR)", key: "accommodation", width: 18 },
    { header: "Sightseeing (INR)", key: "sightseeing", width: 16 },
    { header: "Other (INR)", key: "other", width: 14 },
  ];
  styleHeader(sDaily.getRow(1));
  for (const d of daily) {
    sDaily.addRow({
      day: d.dayNumber || "-",
      date: formatDateDisplay(d.date),
      dest: d.destinationName || "-",
      count: d.expenseCount,
      total: paiseToRupeesNumber(d.totalPaise),
      food: paiseToRupeesNumber(d.foodPaise),
      transport: paiseToRupeesNumber(d.transportPaise),
      accommodation: paiseToRupeesNumber(d.accommodationPaise),
      sightseeing: paiseToRupeesNumber(d.sightseeingPaise),
      other: paiseToRupeesNumber(d.otherPaise),
    });
  }

  // 7. Destination Summary
  const sDest = wb.addWorksheet("Destination Summary");
  sDest.columns = [
    { header: "Destination", key: "name", width: 22 },
    { header: "Arrival", key: "arrival", width: 14 },
    { header: "Departure", key: "departure", width: 14 },
    { header: "Expense Count", key: "count", width: 15 },
    { header: "Total (INR)", key: "total", width: 16 },
    { header: "Hotel", key: "hotel", width: 28 },
  ];
  styleHeader(sDest.getRow(1));
  for (const d of destinations) {
    sDest.addRow({
      name: d.name,
      arrival: formatDateDisplay(d.arrivalDate),
      departure: formatDateDisplay(d.departureDate),
      count: d.expenseCount,
      total: paiseToRupeesNumber(d.totalPaise),
      hotel: d.hotelName || "-",
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
