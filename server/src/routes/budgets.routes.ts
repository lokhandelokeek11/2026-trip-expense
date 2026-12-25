import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, requireAdmin } from "../middleware/auth";
import { AppError, paramStr, sendSuccess } from "../utils/apiResponse";
import { recordAuditLog } from "../utils/audit";
import { parseRupeesToPaise } from "../utils/money";

const router = Router();
router.use(authenticate);

const budgetSchema = z.object({
  tripId: z.string().uuid(),
  categoryId: z.string().uuid().nullable().optional(),
  allocatedAmountPaise: z.number().int().nonnegative().optional(),
  allocatedAmountRupees: z.union([z.number(), z.string()]).optional(),
  alertThresholdPct: z.number().int().min(10).max(100).default(80),
  notes: z.string().max(300).nullable().optional(),
});

const updateBudgetSchema = z.object({
  allocatedAmountPaise: z.number().int().nonnegative().optional(),
  allocatedAmountRupees: z.union([z.number(), z.string()]).optional(),
  alertThresholdPct: z.number().int().min(10).max(100).optional(),
  notes: z.string().max(300).nullable().optional(),
});

function getPaise(body: { allocatedAmountPaise?: number; allocatedAmountRupees?: number | string }): number {
  if (typeof body.allocatedAmountPaise === "number") return body.allocatedAmountPaise;
  if (body.allocatedAmountRupees !== undefined && body.allocatedAmountRupees !== "") {
    return parseRupeesToPaise(body.allocatedAmountRupees);
  }
  throw new AppError("allocatedAmountPaise or allocatedAmountRupees is required", 400);
}

router.get("/", async (req, res, next) => {
  try {
    const tripId = typeof req.query.tripId === "string" ? req.query.tripId : undefined;
    if (!tripId) {
      throw new AppError("tripId query parameter is required", 400);
    }

    const [budgets, expenses] = await Promise.all([
      prisma.budget.findMany({
        where: { tripId },
        include: { category: { select: { id: true, name: true, slug: true, color: true, icon: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.expense.findMany({
        where: { tripId, deletedAt: null },
        select: { categoryId: true, amountPaise: true },
      }),
    ]);

    const totalSpentPaise = expenses.reduce((sum, e) => sum + e.amountPaise, 0);
    const spentByCategory = new Map<string, number>();
    for (const exp of expenses) {
      spentByCategory.set(
        exp.categoryId,
        (spentByCategory.get(exp.categoryId) || 0) + exp.amountPaise
      );
    }

    const enriched = budgets.map((b) => {
      const spentPaise = b.categoryId ? spentByCategory.get(b.categoryId) || 0 : totalSpentPaise;
      const remainingPaise = b.allocatedAmountPaise - spentPaise;
      const usedPct =
        b.allocatedAmountPaise > 0
          ? Math.round((spentPaise / b.allocatedAmountPaise) * 1000) / 10
          : 0;
      return {
        ...b,
        spentPaise,
        remainingPaise,
        usedPct,
        isOverBudget: b.allocatedAmountPaise > 0 && spentPaise > b.allocatedAmountPaise,
        isNearThreshold: b.allocatedAmountPaise > 0 && usedPct >= b.alertThresholdPct,
      };
    });

    return sendSuccess(res, enriched);
  } catch (err) {
    next(err);
  }
});

router.post("/", requireAdmin, async (req, res, next) => {
  try {
    const body = budgetSchema.parse(req.body);
    const allocatedAmountPaise = getPaise(body);
    const categoryId = body.categoryId ?? null;

    // Enforce single trip-level budget (categoryId IS NULL) or upsert category budget
    const existing = await prisma.budget.findFirst({
      where: { tripId: body.tripId, categoryId },
    });

    const budget = await prisma.$transaction(async (tx) => {
      let saved;
      if (existing) {
        saved = await tx.budget.update({
          where: { id: existing.id },
          data: {
            allocatedAmountPaise,
            alertThresholdPct: body.alertThresholdPct,
            notes: body.notes ?? existing.notes,
          },
          include: { category: true },
        });
      } else {
        saved = await tx.budget.create({
          data: {
            tripId: body.tripId,
            categoryId,
            allocatedAmountPaise,
            alertThresholdPct: body.alertThresholdPct,
            notes: body.notes ?? null,
          },
          include: { category: true },
        });
      }

      if (categoryId === null) {
        await tx.trip.update({
          where: { id: body.tripId },
          data: { totalBudgetPaise: allocatedAmountPaise },
        });
      }

      await recordAuditLog(
        {
          tripId: body.tripId,
          userId: req.user!.id,
          actorName: req.user!.name,
          action: existing ? "UPDATE_BUDGET" : "CREATE_BUDGET",
          entityType: "Budget",
          entityId: saved.id,
          details: { categoryId, allocatedAmountPaise },
          ipAddress: req.ip,
        },
        tx
      );
      return saved;
    });

    return sendSuccess(res, budget, "Budget saved", existing ? 200 : 201);
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", requireAdmin, async (req, res, next) => {
  try {
    const body = updateBudgetSchema.parse(req.body);
    const existing = await prisma.budget.findUnique({ where: { id: paramStr(req.params.id) } });
    if (!existing) {
      throw new AppError("Budget not found", 404);
    }

    const allocatedAmountPaise =
      body.allocatedAmountPaise !== undefined || body.allocatedAmountRupees !== undefined
        ? getPaise(body)
        : existing.allocatedAmountPaise;

    const updated = await prisma.$transaction(async (tx) => {
      const b = await tx.budget.update({
        where: { id: existing.id },
        data: {
          allocatedAmountPaise,
          ...(body.alertThresholdPct !== undefined
            ? { alertThresholdPct: body.alertThresholdPct }
            : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
        },
        include: { category: true },
      });

      if (existing.categoryId === null) {
        await tx.trip.update({
          where: { id: existing.tripId },
          data: { totalBudgetPaise: allocatedAmountPaise },
        });
      }

      await recordAuditLog(
        {
          tripId: existing.tripId,
          userId: req.user!.id,
          actorName: req.user!.name,
          action: "UPDATE_BUDGET",
          entityType: "Budget",
          entityId: b.id,
          details: { allocatedAmountPaise },
          ipAddress: req.ip,
        },
        tx
      );
      return b;
    });

    return sendSuccess(res, updated, "Budget updated");
  } catch (err) {
    next(err);
  }
});

export default router;
