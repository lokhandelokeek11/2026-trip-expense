import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, requireAdmin } from "../middleware/auth";
import { AppError, paramStr, sendSuccess } from "../utils/apiResponse";
import { recordAuditLog } from "../utils/audit";

const router = Router();
router.use(authenticate);

const createFamilySchema = z.object({
  tripId: z.string().uuid(),
  name: z.string().min(2).max(80),
  code: z.string().max(20).optional(),
  description: z.string().max(240).optional(),
  sortOrder: z.number().int().optional(),
  allowMemberExport: z.boolean().optional(),
});

const updateFamilySchema = z.object({
  name: z.string().min(2).max(80).optional(),
  code: z.string().max(20).nullable().optional(),
  description: z.string().max(240).nullable().optional(),
  sortOrder: z.number().int().optional(),
  allowMemberExport: z.boolean().optional(),
});

router.get("/", async (req, res, next) => {
  try {
    const tripId = typeof req.query.tripId === "string" ? req.query.tripId : undefined;
    const families = await prisma.family.findMany({
      where: tripId ? { tripId } : undefined,
      orderBy: { sortOrder: "asc" },
      include: {
        members: { orderBy: { sortOrder: "asc" } },
      },
    });
    return sendSuccess(res, families);
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const family = await prisma.family.findUnique({
      where: { id: paramStr(req.params.id) },
      include: {
        members: { orderBy: { sortOrder: "asc" } },
      },
    });
    if (!family) {
      throw new AppError("Family not found", 404);
    }
    return sendSuccess(res, family);
  } catch (err) {
    next(err);
  }
});

router.post("/", requireAdmin, async (req, res, next) => {
  try {
    const body = createFamilySchema.parse(req.body);
    const family = await prisma.family.create({
      data: body,
      include: { members: true },
    });
    await recordAuditLog({
      tripId: family.tripId,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "CREATE_FAMILY",
      entityType: "Family",
      entityId: family.id,
      details: { name: family.name },
      ipAddress: req.ip,
    });
    return sendSuccess(res, family, "Family created", 201);
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", requireAdmin, async (req, res, next) => {
  try {
    const body = updateFamilySchema.parse(req.body);
    const family = await prisma.family.update({
      where: { id: paramStr(req.params.id) },
      data: body,
      include: { members: { orderBy: { sortOrder: "asc" } } },
    });
    await recordAuditLog({
      tripId: family.tripId,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "UPDATE_FAMILY",
      entityType: "Family",
      entityId: family.id,
      details: body as Record<string, unknown>,
      ipAddress: req.ip,
    });
    return sendSuccess(res, family, "Family updated");
  } catch (err) {
    next(err);
  }
});

export default router;
