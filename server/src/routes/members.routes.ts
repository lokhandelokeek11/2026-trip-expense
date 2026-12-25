import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, requireAdmin } from "../middleware/auth";
import { AppError, paramStr, sendSuccess } from "../utils/apiResponse";
import { recordAuditLog } from "../utils/audit";

const router = Router();
router.use(authenticate);

const createMemberSchema = z.object({
  tripId: z.string().uuid(),
  familyId: z.string().uuid(),
  name: z.string().min(2).max(80),
  email: z.string().email().nullable().optional(),
  phone: z.string().max(20).nullable().optional(),
  isAdmin: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  avatarColor: z.string().max(20).optional(),
});

const updateMemberSchema = z.object({
  familyId: z.string().uuid().optional(),
  name: z.string().min(2).max(80).optional(),
  email: z.string().email().nullable().optional(),
  phone: z.string().max(20).nullable().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  avatarColor: z.string().max(20).optional(),
});

router.get("/", async (req, res, next) => {
  try {
    const tripId = typeof req.query.tripId === "string" ? req.query.tripId : undefined;
    const members = await prisma.member.findMany({
      where: tripId ? { tripId } : undefined,
      orderBy: { sortOrder: "asc" },
      include: {
        family: { select: { id: true, name: true, code: true } },
      },
    });
    return sendSuccess(res, members);
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const member = await prisma.member.findUnique({
      where: { id: paramStr(req.params.id) },
      include: {
        family: { select: { id: true, name: true, code: true } },
      },
    });
    if (!member) {
      throw new AppError("Member not found", 404);
    }
    return sendSuccess(res, member);
  } catch (err) {
    next(err);
  }
});

router.post("/", requireAdmin, async (req, res, next) => {
  try {
    const body = createMemberSchema.parse(req.body);
    const family = await prisma.family.findUnique({ where: { id: body.familyId } });
    if (!family || family.tripId !== body.tripId) {
      throw new AppError("Family does not belong to this trip", 400);
    }

    const member = await prisma.member.create({
      data: body,
      include: { family: { select: { id: true, name: true, code: true } } },
    });

    await recordAuditLog({
      tripId: member.tripId,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "CREATE_MEMBER",
      entityType: "Member",
      entityId: member.id,
      details: { name: member.name, familyId: member.familyId },
      ipAddress: req.ip,
    });
    return sendSuccess(res, member, "Member created", 201);
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", requireAdmin, async (req, res, next) => {
  try {
    const body = updateMemberSchema.parse(req.body);
    const existing = await prisma.member.findUnique({ where: { id: paramStr(req.params.id) } });
    if (!existing) {
      throw new AppError("Member not found", 404);
    }
    if (body.familyId) {
      const fam = await prisma.family.findUnique({ where: { id: body.familyId } });
      if (!fam || fam.tripId !== existing.tripId) {
        throw new AppError("Target family does not belong to this trip", 400);
      }
    }

    const member = await prisma.member.update({
      where: { id: paramStr(req.params.id) },
      data: body,
      include: { family: { select: { id: true, name: true, code: true } } },
    });

    await recordAuditLog({
      tripId: member.tripId,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "UPDATE_MEMBER",
      entityType: "Member",
      entityId: member.id,
      details: body as Record<string, unknown>,
      ipAddress: req.ip,
    });
    return sendSuccess(res, member, "Member updated");
  } catch (err) {
    next(err);
  }
});

export default router;
