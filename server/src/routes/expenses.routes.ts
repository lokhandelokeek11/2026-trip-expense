import { Router } from "express";
import { PaymentMode, Prisma, SharingType } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, requireAdmin } from "../middleware/auth";
import { AppError, paramStr, sendSuccess } from "../utils/apiResponse";
import { recordAuditLog } from "../utils/audit";
import { parseRupeesToPaise } from "../utils/money";
import { computeExpenseSplits } from "../services/splitEngine";

const router = Router();
router.use(authenticate);

const customSplitItemSchema = z.object({
  memberId: z.string().uuid(),
  allocatedAmountPaise: z.number().int().nonnegative(),
});

const expensePayloadSchema = z.object({
  clientId: z.string().min(4).max(100).optional(),
  tripId: z.string().uuid(),
  title: z.string().min(2).max(160),
  description: z.string().max(1000).nullable().optional(),
  amountPaise: z.number().int().positive().optional(),
  amountRupees: z.union([z.number(), z.string()]).optional(),
  expenseDate: z.string(),
  expenseTime: z.string().max(20).nullable().optional(),
  destinationId: z.string().uuid(),
  categoryId: z.string().uuid(),
  subcategoryId: z.string().uuid().nullable().optional(),
  sharingType: z.nativeEnum(SharingType).default(SharingType.ALL_MEMBERS),
  paymentMode: z.nativeEnum(PaymentMode).default(PaymentMode.UPI),
  vendorName: z.string().max(120).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  tags: z.array(z.string().max(40)).optional(),
  selectedFamilyIds: z.array(z.string().uuid()).optional(),
  selectedMemberIds: z.array(z.string().uuid()).optional(),
  customSplits: z.array(customSplitItemSchema).optional(),
});

const updateExpenseSchema = expensePayloadSchema.partial().omit({ tripId: true, clientId: true });

const expenseInclude = {
  destination: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, slug: true, color: true, icon: true } },
  subcategory: { select: { id: true, name: true } },
  paidByUser: { select: { id: true, name: true } },
  splits: {
    include: {
      member: { select: { id: true, name: true, avatarColor: true } },
      family: { select: { id: true, name: true, code: true } },
    },
    orderBy: { allocatedAmountPaise: "desc" as const },
  },
  receipts: true,
};

function resolveAmountPaise(body: { amountPaise?: number; amountRupees?: number | string }): number {
  if (typeof body.amountPaise === "number") {
    if (!Number.isInteger(body.amountPaise) || body.amountPaise <= 0) {
      throw new AppError("amountPaise must be a positive integer", 400);
    }
    return body.amountPaise;
  }
  if (body.amountRupees !== undefined && body.amountRupees !== "") {
    const parsed = parseRupeesToPaise(body.amountRupees);
    if (parsed <= 0) {
      throw new AppError("Expense amount must be greater than ₹0", 400);
    }
    return parsed;
  }
  throw new AppError("Either amountPaise or amountRupees is required", 400);
}

router.get("/", async (req, res, next) => {
  try {
    const {
      tripId,
      destinationId,
      categoryId,
      familyId,
      memberId,
      paymentMode,
      dateFrom,
      dateTo,
      search,
      page = "1",
      limit = "50",
    } = req.query as Record<string, string | undefined>;

    const pageNum = Math.max(1, parseInt(page || "1", 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit || "50", 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const where: Prisma.ExpenseWhereInput = {
      deletedAt: null,
      ...(tripId ? { tripId } : {}),
      ...(destinationId ? { destinationId } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(paymentMode ? { paymentMode: paymentMode as PaymentMode } : {}),
      ...(dateFrom || dateTo
        ? {
            expenseDate: {
              ...(dateFrom ? { gte: new Date(`${dateFrom.slice(0, 10)}T00:00:00.000Z`) } : {}),
              ...(dateTo ? { lte: new Date(`${dateTo.slice(0, 10)}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
      ...(familyId || memberId
        ? {
            splits: {
              some: {
                ...(familyId ? { familyId } : {}),
                ...(memberId ? { memberId } : {}),
              },
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
              { vendorName: { contains: search, mode: "insensitive" } },
              { notes: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [total, expenses] = await Promise.all([
      prisma.expense.count({ where }),
      prisma.expense.findMany({
        where,
        include: expenseInclude,
        orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
        skip,
        take: limitNum,
      }),
    ]);

    return sendSuccess(res, expenses, undefined, 200, {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
    });
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const expense = await prisma.expense.findFirst({
      where: { id: paramStr(req.params.id), deletedAt: null },
      include: expenseInclude,
    });
    if (!expense) {
      throw new AppError("Expense not found", 404);
    }
    return sendSuccess(res, expense);
  } catch (err) {
    next(err);
  }
});

router.post("/", requireAdmin, async (req, res, next) => {
  try {
    const body = expensePayloadSchema.parse(req.body);
    const amountPaise = resolveAmountPaise(body);

    // Offline sync idempotency check
    if (body.clientId) {
      const existingByClientId = await prisma.expense.findUnique({
        where: { clientId: body.clientId },
        include: expenseInclude,
      });
      if (existingByClientId) {
        return sendSuccess(res, existingByClientId, "Expense already synced (idempotent)", 200, {
          deduplicated: true,
        });
      }
    }

    const expenseDate = new Date(body.expenseDate);
    if (isNaN(expenseDate.getTime())) {
      throw new AppError("Invalid expenseDate", 400);
    }

    // Validate foreign keys belong to trip
    const [trip, destination, category, allMembers] = await Promise.all([
      prisma.trip.findUnique({ where: { id: body.tripId } }),
      prisma.destination.findUnique({ where: { id: body.destinationId } }),
      prisma.category.findUnique({ where: { id: body.categoryId } }),
      prisma.member.findMany({
        where: { tripId: body.tripId },
        orderBy: { sortOrder: "asc" },
      }),
    ]);

    if (!trip) throw new AppError("Trip not found", 404);
    if (!destination || destination.tripId !== body.tripId) {
      throw new AppError("Invalid destination for this trip", 400);
    }
    if (!category || category.tripId !== body.tripId) {
      throw new AppError("Invalid category for this trip", 400);
    }
    if (body.subcategoryId) {
      const sub = await prisma.subcategory.findUnique({ where: { id: body.subcategoryId } });
      if (!sub || sub.categoryId !== body.categoryId) {
        throw new AppError("Subcategory does not belong to selected category", 400);
      }
    }

    const computedSplits = computeExpenseSplits({
      amountPaise,
      sharingType: body.sharingType,
      allMembers,
      selectedFamilyIds: body.selectedFamilyIds,
      selectedMemberIds: body.selectedMemberIds,
      customSplits: body.customSplits,
    });

    const created = await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.create({
        data: {
          clientId: body.clientId ?? null,
          tripId: body.tripId,
          title: body.title,
          description: body.description ?? null,
          amountPaise,
          expenseDate,
          expenseTime: body.expenseTime ?? null,
          destinationId: body.destinationId,
          categoryId: body.categoryId,
          subcategoryId: body.subcategoryId ?? null,
          sharingType: body.sharingType,
          paymentMode: body.paymentMode,
          vendorName: body.vendorName ?? null,
          notes: body.notes ?? null,
          tags: body.tags ?? [],
          selectedFamilyIds:
            body.sharingType === SharingType.FAMILY_WISE ? body.selectedFamilyIds ?? [] : [],
          paidByUserId: req.user!.id,
          createdBy: req.user!.id,
          splits: {
            create: computedSplits,
          },
        },
        include: expenseInclude,
      });

      await recordAuditLog(
        {
          tripId: body.tripId,
          userId: req.user!.id,
          actorName: req.user!.name,
          action: "CREATE_EXPENSE",
          entityType: "Expense",
          entityId: expense.id,
          details: {
            title: expense.title,
            amountPaise: expense.amountPaise,
            sharingType: expense.sharingType,
            splitCount: computedSplits.length,
            clientId: expense.clientId,
          },
          ipAddress: req.ip,
        },
        tx
      );

      return expense;
    });

    return sendSuccess(res, created, "Expense recorded", 201);
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", requireAdmin, async (req, res, next) => {
  try {
    const body = updateExpenseSchema.parse(req.body);
    const existing = await prisma.expense.findFirst({
      where: { id: paramStr(req.params.id), deletedAt: null },
    });
    if (!existing) {
      throw new AppError("Expense not found", 404);
    }
    const existingSplits = await prisma.expenseSplit.findMany({
      where: { expenseId: existing.id },
    });

    const amountPaise =
      body.amountPaise !== undefined || body.amountRupees !== undefined
        ? resolveAmountPaise(body)
        : existing.amountPaise;

    const sharingType = body.sharingType ?? existing.sharingType;
    const categoryId = body.categoryId ?? existing.categoryId;
    const destinationId = body.destinationId ?? existing.destinationId;

    if (body.destinationId) {
      const dest = await prisma.destination.findUnique({ where: { id: destinationId } });
      if (!dest || dest.tripId !== existing.tripId) {
        throw new AppError("Invalid destination for this trip", 400);
      }
    }
    if (body.categoryId) {
      const cat = await prisma.category.findUnique({ where: { id: categoryId } });
      if (!cat || cat.tripId !== existing.tripId) {
        throw new AppError("Invalid category for this trip", 400);
      }
    }
    if (body.subcategoryId) {
      const sub = await prisma.subcategory.findUnique({ where: { id: body.subcategoryId } });
      if (!sub || sub.categoryId !== categoryId) {
        throw new AppError("Subcategory does not belong to selected category", 400);
      }
    }

    const allMembers = await prisma.member.findMany({
      where: { tripId: existing.tripId },
      orderBy: { sortOrder: "asc" },
    });

    // Recompute splits if amount, sharingType, or split targets changed
    const shouldRecomputeSplits =
      body.amountPaise !== undefined ||
      body.amountRupees !== undefined ||
      body.sharingType !== undefined ||
      body.selectedFamilyIds !== undefined ||
      body.selectedMemberIds !== undefined ||
      body.customSplits !== undefined;

    let computedSplits = existingSplits.map((s) => ({
      memberId: s.memberId,
      familyId: s.familyId,
      allocatedAmountPaise: s.allocatedAmountPaise,
    }));

    if (shouldRecomputeSplits) {
      const selectedFamilyIds =
        body.selectedFamilyIds ??
        (sharingType === SharingType.FAMILY_WISE ? existing.selectedFamilyIds : undefined);
      const selectedMemberIds =
        body.selectedMemberIds ??
        (sharingType === SharingType.SELECTED_MEMBERS
          ? existingSplits.map((s) => s.memberId)
          : undefined);
      const customSplits =
        body.customSplits ??
        (sharingType === SharingType.CUSTOM_SPLIT
          ? existingSplits.map((s) => ({
              memberId: s.memberId,
              allocatedAmountPaise: s.allocatedAmountPaise,
            }))
          : undefined);

      computedSplits = computeExpenseSplits({
        amountPaise,
        sharingType,
        allMembers,
        selectedFamilyIds,
        selectedMemberIds,
        customSplits,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (shouldRecomputeSplits) {
        // Reverse old splits and apply new splits atomically
        await tx.expenseSplit.deleteMany({ where: { expenseId: existing.id } });
      }

      const exp = await tx.expense.update({
        where: { id: existing.id },
        data: {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          amountPaise,
          ...(body.expenseDate ? { expenseDate: new Date(body.expenseDate) } : {}),
          ...(body.expenseTime !== undefined ? { expenseTime: body.expenseTime } : {}),
          destinationId,
          categoryId,
          ...(body.subcategoryId !== undefined ? { subcategoryId: body.subcategoryId } : {}),
          sharingType,
          ...(body.paymentMode ? { paymentMode: body.paymentMode } : {}),
          ...(body.vendorName !== undefined ? { vendorName: body.vendorName } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          ...(body.tags !== undefined ? { tags: body.tags } : {}),
          ...(sharingType === SharingType.FAMILY_WISE
            ? { selectedFamilyIds: body.selectedFamilyIds ?? existing.selectedFamilyIds }
            : { selectedFamilyIds: [] }),
          ...(shouldRecomputeSplits
            ? {
                splits: {
                  create: computedSplits,
                },
              }
            : {}),
        },
        include: expenseInclude,
      });

      await recordAuditLog(
        {
          tripId: existing.tripId,
          userId: req.user!.id,
          actorName: req.user!.name,
          action: "UPDATE_EXPENSE",
          entityType: "Expense",
          entityId: existing.id,
          details: {
            previousAmountPaise: existing.amountPaise,
            newAmountPaise: amountPaise,
            previousSharingType: existing.sharingType,
            newSharingType: sharingType,
          },
          ipAddress: req.ip,
        },
        tx
      );

      return exp;
    });

    return sendSuccess(res, updated, "Expense updated");
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", requireAdmin, async (req, res, next) => {
  try {
    const existing = await prisma.expense.findFirst({
      where: { id: paramStr(req.params.id), deletedAt: null },
    });
    if (!existing) {
      throw new AppError("Expense not found", 404);
    }

    const deletedAt = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.expense.update({
        where: { id: existing.id },
        data: { deletedAt },
      });

      await recordAuditLog(
        {
          tripId: existing.tripId,
          userId: req.user!.id,
          actorName: req.user!.name,
          action: "DELETE_EXPENSE",
          entityType: "Expense",
          entityId: existing.id,
          details: {
            title: existing.title,
            amountPaise: existing.amountPaise,
            deletedAt: deletedAt.toISOString(),
          },
          ipAddress: req.ip,
        },
        tx
      );
    });

    return sendSuccess(res, { id: existing.id, deletedAt }, "Expense deleted");
  } catch (err) {
    next(err);
  }
});

export default router;
