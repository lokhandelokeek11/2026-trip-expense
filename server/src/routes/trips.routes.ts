import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, requireAdmin } from "../middleware/auth";
import { AppError, paramStr, sendSuccess } from "../utils/apiResponse";
import { recordAuditLog } from "../utils/audit";
import { parseRupeesToPaise } from "../utils/money";

const router = Router();

router.use(authenticate);

const createTripSchema = z.object({
  name: z.string().min(2).max(120),
  tagline: z.string().max(200).optional(),
  startDate: z.string(),
  endDate: z.string(),
  totalBudgetRupees: z.union([z.number(), z.string()]).optional(),
});

const updateTripSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  tagline: z.string().max(200).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  totalBudgetPaise: z.number().int().nonnegative().optional(),
  isActive: z.boolean().optional(),
});

router.get("/", async (_req, res, next) => {
  try {
    const trips = await prisma.trip.findMany({
      orderBy: [{ isActive: "desc" }, { startDate: "asc" }],
      include: {
        _count: {
          select: { families: true, members: true, destinations: true, expenses: true },
        },
      },
    });
    return sendSuccess(res, trips);
  } catch (err) {
    next(err);
  }
});

router.post("/", requireAdmin, async (req, res, next) => {
  try {
    const body = createTripSchema.parse(req.body);
    const start = new Date(body.startDate);
    const end = new Date(body.endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
      throw new AppError("Invalid trip date range", 400);
    }

    const totalBudgetPaise = body.totalBudgetRupees
      ? parseRupeesToPaise(body.totalBudgetRupees)
      : 0;

    const trip = await prisma.$transaction(async (tx) => {
      const created = await tx.trip.create({
        data: {
          name: body.name,
          tagline: body.tagline || "Every Rupee. Every Journey. Accounted For.",
          startDate: start,
          endDate: end,
          totalBudgetPaise,
          isActive: false,
        },
      });

      // Auto-populate TripDay entries across the date range
      const dayMs = 24 * 60 * 60 * 1000;
      const numDays = Math.floor((end.getTime() - start.getTime()) / dayMs) + 1;
      for (let i = 0; i < Math.min(numDays, 60); i++) {
        const d = new Date(start.getTime() + i * dayMs);
        await tx.tripDay.create({
          data: {
            tripId: created.id,
            date: d,
            dayNumber: i + 1,
          },
        });
      }

      await recordAuditLog(
        {
          tripId: created.id,
          userId: req.user!.id,
          actorName: req.user!.name,
          action: "CREATE_TRIP",
          entityType: "Trip",
          entityId: created.id,
          details: { name: created.name },
          ipAddress: req.ip,
        },
        tx
      );
      return created;
    });

    return sendSuccess(res, trip, "Trip created", 201);
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const trip = await prisma.trip.findUnique({
      where: { id: paramStr(req.params.id) },
      include: {
        destinations: { orderBy: { sortOrder: "asc" } },
        tripDays: {
          orderBy: { dayNumber: "asc" },
          include: { destination: { select: { id: true, name: true } } },
        },
        families: {
          orderBy: { sortOrder: "asc" },
          include: { members: { orderBy: { sortOrder: "asc" } } },
        },
      },
    });
    if (!trip) {
      throw new AppError("Trip not found", 404);
    }
    return sendSuccess(res, trip);
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", requireAdmin, async (req, res, next) => {
  try {
    const body = updateTripSchema.parse(req.body);
    const updated = await prisma.$transaction(async (tx) => {
      if (body.isActive === true) {
        await tx.trip.updateMany({ data: { isActive: false } });
      }
      const trip = await tx.trip.update({
        where: { id: paramStr(req.params.id) },
        data: {
          ...(body.name ? { name: body.name } : {}),
          ...(body.tagline ? { tagline: body.tagline } : {}),
          ...(body.startDate ? { startDate: new Date(body.startDate) } : {}),
          ...(body.endDate ? { endDate: new Date(body.endDate) } : {}),
          ...(body.totalBudgetPaise !== undefined ? { totalBudgetPaise: body.totalBudgetPaise } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        },
      });
      await recordAuditLog(
        {
          tripId: trip.id,
          userId: req.user!.id,
          actorName: req.user!.name,
          action: "UPDATE_TRIP",
          entityType: "Trip",
          entityId: trip.id,
          details: body as Record<string, unknown>,
          ipAddress: req.ip,
        },
        tx
      );
      return trip;
    });
    return sendSuccess(res, updated, "Trip updated");
  } catch (err) {
    next(err);
  }
});

router.patch("/:tripId/days/:dayId", requireAdmin, async (req, res, next) => {
  try {
    const schema = z.object({
      destinationId: z.string().uuid().nullable().optional(),
      notes: z.string().max(500).nullable().optional(),
    });
    const body = schema.parse(req.body);
    const updated = await prisma.tripDay.update({
      where: { id: paramStr(req.params.dayId) },
      data: {
        ...(body.destinationId !== undefined ? { destinationId: body.destinationId } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
      include: { destination: { select: { id: true, name: true } } },
    });
    return sendSuccess(res, updated, "Trip day updated");
  } catch (err) {
    next(err);
  }
});

router.get("/:tripId/activity-logs", requireAdmin, async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit || 50), 200);
    const logs = await prisma.activityLog.findMany({
      where: { tripId: paramStr(req.params.tripId) },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return sendSuccess(res, logs);
  } catch (err) {
    next(err);
  }
});

export default router;
