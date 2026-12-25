import { Router } from "express";
import { UserRole } from "@prisma/client";
import { prisma } from "../config/prisma";
import { authenticate } from "../middleware/auth";
import { AppError } from "../utils/apiResponse";
import {
  generateFamilyPdfBuffer,
  generateMemberPdfBuffer,
  generateTripExcelBuffer,
  generateTripPdfBuffer,
} from "../services/report.service";

const router = Router();
router.use(authenticate);

async function resolveTripId(queryTripId?: unknown): Promise<string> {
  if (typeof queryTripId === "string" && queryTripId.trim()) {
    return queryTripId.trim();
  }
  const trip = await prisma.trip.findFirst({ where: { isActive: true }, select: { id: true } });
  if (!trip) throw new AppError("No active trip found", 404);
  return trip.id;
}

router.get("/trip", async (req, res, next) => {
  try {
    if (req.user!.role !== UserRole.ADMIN) {
      throw new AppError("Only Trip Admin can export complete trip reports", 403);
    }
    const tripId = await resolveTripId(req.query.tripId);
    const format = String(req.query.format || "pdf").toLowerCase();

    if (format === "xlsx" || format === "excel") {
      const buf = await generateTripExcelBuffer(tripId);
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      res.setHeader("Content-Disposition", 'attachment; filename="tripledger-trip-report.xlsx"');
      return res.send(buf);
    }

    const buf = await generateTripPdfBuffer(tripId);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'attachment; filename="tripledger-trip-report.pdf"');
    return res.send(buf);
  } catch (err) {
    next(err);
  }
});

router.get("/family/:id", async (req, res, next) => {
  try {
    const family = await prisma.family.findUnique({ where: { id: req.params.id } });
    if (!family) throw new AppError("Family not found", 404);

    if (req.user!.role !== UserRole.ADMIN) {
      if (!family.allowMemberExport) {
        throw new AppError("Family report export is disabled by Trip Admin", 403);
      }
      if (req.user!.familyId && req.user!.familyId !== family.id) {
        throw new AppError("Members can only export their own family statement", 403);
      }
    }

    const buf = await generateFamilyPdfBuffer(family.id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="tripledger-family-${family.code || family.id}.pdf"`
    );
    return res.send(buf);
  } catch (err) {
    next(err);
  }
});

router.get("/member/:id", async (req, res, next) => {
  try {
    const member = await prisma.member.findUnique({ where: { id: req.params.id } });
    if (!member) throw new AppError("Member not found", 404);

    if (req.user!.role !== UserRole.ADMIN) {
      if (req.user!.memberId && req.user!.memberId !== member.id) {
        // Allow viewing/exporting within same family if allowMemberExport, or own statement
        const fam = await prisma.family.findUnique({ where: { id: member.familyId } });
        if (!fam?.allowMemberExport || req.user!.familyId !== member.familyId) {
          throw new AppError("Members can only export their own individual statement", 403);
        }
      }
    }

    const buf = await generateMemberPdfBuffer(member.id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="tripledger-member-${member.name.toLowerCase().replace(/\s+/g, "-")}.pdf"`
    );
    return res.send(buf);
  } catch (err) {
    next(err);
  }
});

export default router;
