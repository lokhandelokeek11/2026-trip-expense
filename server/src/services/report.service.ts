import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import { paiseToRupeesNumber } from "../utils/money";
import {
  getCategoryAnalytics,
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

function formatRs(paise: number): string {
  const rupees = paiseToRupeesNumber(paise);
  return `Rs. ${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function ensureSpace(doc: PDFKit.PDFDocument, needed = 60) {
  if (doc.y > doc.page.height - needed) {
    doc.addPage();
    doc.y = 48;
  }
}

function addReportHeader(doc: PDFKit.PDFDocument, title: string, subtitle: string) {
  doc.fillColor("#111827").font("Helvetica-Bold").fontSize(16).text("TripLedger", 48, 40);
  doc.font("Helvetica").fontSize(9).fillColor("#4b5563").text("Trip expense report", 48, 60);

  doc.font("Helvetica-Bold").fontSize(13).fillColor("#111827").text(title, 48, 40, {
    align: "right",
    width: doc.page.width - 96,
  });
  doc.font("Helvetica").fontSize(9).fillColor("#4b5563").text(subtitle, 48, 58, {
    align: "right",
    width: doc.page.width - 96,
  });

  doc
    .moveTo(48, 82)
    .lineTo(doc.page.width - 48, 82)
    .strokeColor("#d1d5db")
    .lineWidth(0.8)
    .stroke();

  doc.y = 98;
  doc.fillColor("#111827");
}

function addSectionTitle(doc: PDFKit.PDFDocument, title: string) {
  ensureSpace(doc, 80);
  doc.moveDown(0.6);
  doc.font("Helvetica-Bold").fontSize(11).fillColor("#111827").text(title, 48, doc.y);
  doc.moveDown(0.35);
}

function addTable(
  doc: PDFKit.PDFDocument,
  headers: string[],
  rows: string[][],
  widths: number[]
) {
  const startX = 48;
  const rowHeight = 18;

  const drawHeader = () => {
    ensureSpace(doc, 40);
    const y = doc.y;
    doc.rect(startX, y, widths.reduce((s, w) => s + w, 0), rowHeight).fill("#f3f4f6");
    doc.fillColor("#111827").font("Helvetica-Bold").fontSize(8.5);
    let x = startX;
    headers.forEach((header, i) => {
      const align = i === headers.length - 1 ? "right" : "left";
      doc.text(header, x + 6, y + 5, { width: widths[i] - 12, align });
      x += widths[i];
    });
    doc.y = y + rowHeight;
  };

  drawHeader();

  rows.forEach((row, rowIndex) => {
    if (doc.y > doc.page.height - 56) {
      doc.addPage();
      doc.y = 48;
      drawHeader();
    }
    const y = doc.y;
    if (rowIndex % 2 === 1) {
      doc.rect(startX, y, widths.reduce((s, w) => s + w, 0), rowHeight).fill("#fafafa");
    }
    doc.fillColor("#111827").font("Helvetica").fontSize(8.5);
    let x = startX;
    row.forEach((cell, i) => {
      const align = i === row.length - 1 ? "right" : "left";
      doc.text(cell, x + 6, y + 5, { width: widths[i] - 12, align, ellipsis: true });
      x += widths[i];
    });
    doc.y = y + rowHeight;
  });

  doc
    .moveTo(startX, doc.y)
    .lineTo(startX + widths.reduce((s, w) => s + w, 0), doc.y)
    .strokeColor("#e5e7eb")
    .lineWidth(0.6)
    .stroke();
  doc.moveDown(0.4);
}

function addFooter(doc: PDFKit.PDFDocument) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const previousBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor("#6b7280")
      .text(`Page ${i + 1} of ${range.count}`, 48, doc.page.height - 28, {
        width: doc.page.width - 96,
        align: "right",
        lineBreak: false,
      });
    doc.page.margins.bottom = previousBottom;
  }
}

function keepSectionTogether(doc: PDFKit.PDFDocument, rowCount: number) {
  const needed = 36 + rowCount * 18;
  if (doc.y > doc.page.height - needed - 40) {
    doc.addPage();
    doc.y = 48;
  }
}

export async function generateTripPdfBuffer(tripId: string): Promise<Buffer> {
  const [overview, families, individuals, categories, destinations, expenses] = await Promise.all([
    getOverviewAnalytics(tripId),
    getFamilyAnalytics(tripId),
    getIndividualAnalytics(tripId),
    getCategoryAnalytics(tripId),
    getDestinationAnalytics(tripId),
    prisma.expense.findMany({
      where: { tripId, deletedAt: null },
      include: { destination: true, category: true },
      orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: "A4", bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    addReportHeader(
      doc,
      overview.trip.name,
      `${formatDateDisplay(overview.trip.startDate)} to ${formatDateDisplay(overview.trip.endDate)}`
    );

    addSectionTitle(doc, "1. Summary");
    addTable(
      doc,
      ["Item", "Value"],
      [
        ["Total spent", formatRs(overview.summary.totalExpenditurePaise)],
        ["People", String(overview.trip.memberCount)],
        ["Average per person", formatRs(overview.summary.avgPerPersonPaise)],
        ["Bills recorded", String(overview.summary.expenseCount)],
      ],
      [360, 139]
    );

    addSectionTitle(doc, "2. Family shares");
    addTable(
      doc,
      ["Family", "Members", "Share"],
      families.map((fam) => [fam.familyName, String(fam.memberCount), formatRs(fam.totalPaise)]),
      [250, 90, 159]
    );

    addSectionTitle(doc, "3. Person shares");
    addTable(
      doc,
      ["Name", "Family", "Share"],
      individuals.map((ind) => [ind.name, ind.familyName, formatRs(ind.totalPaise)]),
      [200, 160, 139]
    );

    addSectionTitle(doc, "4. Expenses");
    addTable(
      doc,
      ["Date", "Expense", "Place", "Amount"],
      expenses.map((exp) => [
        formatDateDisplay(exp.expenseDate),
        exp.title,
        exp.destination.name,
        formatRs(exp.amountPaise),
      ]),
      [80, 210, 90, 119]
    );

    keepSectionTogether(doc, destinations.length + 2);
    addSectionTitle(doc, "5. Places");
    addTable(
      doc,
      ["Place", "Bills", "Amount"],
      destinations.map((dest) => [dest.name, String(dest.expenseCount), formatRs(dest.totalPaise)]),
      [250, 90, 159]
    );

    const usedCategories = categories.filter((cat) => cat.totalPaise > 0);
    if (usedCategories.length > 0) {
      keepSectionTogether(doc, usedCategories.length + 2);
      addSectionTitle(doc, "6. Categories");
      addTable(
        doc,
        ["Category", "Bills", "Amount"],
        usedCategories.map((cat) => [cat.name, String(cat.expenseCount), formatRs(cat.totalPaise)]),
        [250, 90, 159]
      );
    }

    addFooter(doc);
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
    const doc = new PDFDocument({ margin: 48, size: "A4", bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    addReportHeader(doc, famData.familyName, trip.name);

    addSectionTitle(doc, "1. Family summary");
    addTable(
      doc,
      ["Item", "Value"],
      [
        ["Members", String(famData.memberCount)],
        ["Family share", formatRs(famData.totalPaise)],
        ["Average per person", formatRs(famData.avgPerMemberPaise)],
      ],
      [360, 139]
    );

    addSectionTitle(doc, "2. Members");
    addTable(
      doc,
      ["Name", "Share"],
      famData.members.map((m) => [m.name, formatRs(m.totalPaise)]),
      [360, 139]
    );

    addSectionTitle(doc, "3. Expenses");
    addTable(
      doc,
      ["Date", "Expense", "Place", "Family share"],
      famData.transactions.map((tx) => [
        formatDateDisplay(tx.expenseDate),
        tx.title,
        tx.destinationName,
        formatRs(tx.familyAllocatedPaise),
      ]),
      [80, 200, 90, 129]
    );

    addFooter(doc);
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
    const doc = new PDFDocument({ margin: 48, size: "A4", bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    addReportHeader(doc, indData.name, `${indData.familyName}  |  ${trip.name}`);

    addSectionTitle(doc, "1. Summary");
    addTable(
      doc,
      ["Item", "Value"],
      [
        ["Family", indData.familyName],
        ["Total share", formatRs(indData.totalPaise)],
      ],
      [360, 139]
    );

    addSectionTitle(doc, "2. Expenses");
    addTable(
      doc,
      ["Date", "Expense", "Place", "Share"],
      indData.transactions.map((tx) => [
        formatDateDisplay(tx.expenseDate),
        tx.title,
        tx.destinationName,
        formatRs(tx.allocatedAmountPaise),
      ]),
      [80, 200, 90, 129]
    );

    addFooter(doc);
    doc.end();
  });
}

function styleSheet(sheet: ExcelJS.Worksheet) {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FF111827" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
  header.alignment = { vertical: "middle" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

function moneyColumn(sheet: ExcelJS.Worksheet, key: string) {
  sheet.getColumn(key).numFmt = "#,##,##0.00";
  sheet.getColumn(key).alignment = { horizontal: "right" };
}

export async function generateTripExcelBuffer(tripId: string): Promise<Buffer> {
  const [overview, families, individuals, destinations, expenses] = await Promise.all([
    getOverviewAnalytics(tripId),
    getFamilyAnalytics(tripId),
    getIndividualAnalytics(tripId),
    getDestinationAnalytics(tripId),
    prisma.expense.findMany({
      where: { tripId, deletedAt: null },
      include: {
        category: true,
        destination: true,
        paidByUser: { select: { name: true } },
      },
      orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const wb = new ExcelJS.Workbook();
  wb.creator = "TripLedger";
  wb.created = new Date();

  const summary = wb.addWorksheet("Summary");
  summary.columns = [
    { header: "Item", key: "item", width: 28 },
    { header: "Value", key: "value", width: 36 },
  ];
  styleSheet(summary);
  summary.addRows([
    { item: "Trip", value: overview.trip.name },
    {
      item: "Dates",
      value: `${formatDateDisplay(overview.trip.startDate)} to ${formatDateDisplay(overview.trip.endDate)}`,
    },
    { item: "People", value: overview.trip.memberCount },
    { item: "Total spent (Rs.)", value: paiseToRupeesNumber(overview.summary.totalExpenditurePaise) },
    { item: "Average per person (Rs.)", value: paiseToRupeesNumber(overview.summary.avgPerPersonPaise) },
    { item: "Bills recorded", value: overview.summary.expenseCount },
  ]);
  summary.getColumn("value").alignment = { horizontal: "left" };

  const expenseSheet = wb.addWorksheet("Expenses");
  expenseSheet.columns = [
    { header: "Date", key: "date", width: 14 },
    { header: "Expense", key: "title", width: 28 },
    { header: "Place", key: "place", width: 14 },
    { header: "Category", key: "category", width: 22 },
    { header: "Paid by", key: "paidBy", width: 22 },
    { header: "Amount (Rs.)", key: "amount", width: 16 },
    { header: "Notes", key: "notes", width: 55 },
  ];
  styleSheet(expenseSheet);
  moneyColumn(expenseSheet, "amount");
  for (const exp of expenses) {
    expenseSheet.addRow({
      date: formatDateDisplay(exp.expenseDate),
      title: exp.title,
      place: exp.destination.name,
      category: exp.category.name,
      paidBy: exp.paidByUser?.name || "-",
      amount: paiseToRupeesNumber(exp.amountPaise),
      notes: exp.notes || "",
    });
  }

  const familySheet = wb.addWorksheet("Families");
  familySheet.columns = [
    { header: "Family", key: "name", width: 24 },
    { header: "Members", key: "members", width: 12 },
    { header: "Share (Rs.)", key: "share", width: 16 },
    { header: "Average per person (Rs.)", key: "avg", width: 24 },
  ];
  styleSheet(familySheet);
  moneyColumn(familySheet, "share");
  moneyColumn(familySheet, "avg");
  for (const family of families) {
    familySheet.addRow({
      name: family.familyName,
      members: family.memberCount,
      share: paiseToRupeesNumber(family.totalPaise),
      avg: paiseToRupeesNumber(family.avgPerMemberPaise),
    });
  }

  const peopleSheet = wb.addWorksheet("People");
  peopleSheet.columns = [
    { header: "Name", key: "name", width: 26 },
    { header: "Family", key: "family", width: 22 },
    { header: "Share (Rs.)", key: "share", width: 16 },
  ];
  styleSheet(peopleSheet);
  moneyColumn(peopleSheet, "share");
  for (const person of individuals) {
    peopleSheet.addRow({
      name: person.name,
      family: person.familyName,
      share: paiseToRupeesNumber(person.totalPaise),
    });
  }

  const placeSheet = wb.addWorksheet("Places");
  placeSheet.columns = [
    { header: "Place", key: "name", width: 16 },
    { header: "From", key: "from", width: 14 },
    { header: "To", key: "to", width: 14 },
    { header: "Bills", key: "bills", width: 10 },
    { header: "Amount (Rs.)", key: "amount", width: 16 },
  ];
  styleSheet(placeSheet);
  moneyColumn(placeSheet, "amount");
  for (const dest of destinations) {
    placeSheet.addRow({
      name: dest.name,
      from: formatDateDisplay(dest.arrivalDate),
      to: formatDateDisplay(dest.departureDate),
      bills: dest.expenseCount,
      amount: paiseToRupeesNumber(dest.totalPaise),
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
