import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, requireAdmin } from "../middleware/auth";
import { AppError, paramStr, sendSuccess } from "../utils/apiResponse";
import { recordAuditLog } from "../utils/audit";

const router = Router();
router.use(authenticate);

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const createCategorySchema = z.object({
  tripId: z.string().uuid(),
  name: z.string().min(2).max(60),
  icon: z.string().max(40).optional(),
  color: z.string().max(20).optional(),
  sortOrder: z.number().int().optional(),
  subcategories: z.array(z.string().min(1).max(60)).optional(),
});

const updateCategorySchema = z.object({
  name: z.string().min(2).max(60).optional(),
  icon: z.string().max(40).optional(),
  color: z.string().max(20).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

const createSubcategorySchema = z.object({
  name: z.string().min(1).max(60),
  sortOrder: z.number().int().optional(),
});

const updateSubcategorySchema = z.object({
  name: z.string().min(1).max(60).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

router.get("/", async (req, res, next) => {
  try {
    const tripId = typeof req.query.tripId === "string" ? req.query.tripId : undefined;
    const includeInactive = req.query.includeInactive === "true";

    const categories = await prisma.category.findMany({
      where: {
        ...(tripId ? { tripId } : {}),
        ...(!includeInactive ? { isActive: true } : {}),
      },
      orderBy: { sortOrder: "asc" },
      include: {
        subcategories: {
          where: !includeInactive ? { isActive: true } : undefined,
          orderBy: { sortOrder: "asc" },
        },
      },
    });
    return sendSuccess(res, categories);
  } catch (err) {
    next(err);
  }
});

router.post("/", requireAdmin, async (req, res, next) => {
  try {
    const body = createCategorySchema.parse(req.body);
    const slug = slugify(body.name);
    if (!slug) {
      throw new AppError("Category name must contain alphanumeric characters", 400);
    }

    const existing = await prisma.category.findFirst({
      where: { tripId: body.tripId, slug },
    });
    if (existing) {
      throw new AppError(`Category "${existing.name}" already exists`, 409);
    }

    const category = await prisma.$transaction(async (tx) => {
      const created = await tx.category.create({
        data: {
          tripId: body.tripId,
          name: body.name,
          slug,
          icon: body.icon || "Tag",
          color: body.color || "#166534",
          sortOrder: body.sortOrder ?? 99,
          isSystem: false,
        },
      });

      if (body.subcategories && body.subcategories.length > 0) {
        for (let i = 0; i < body.subcategories.length; i++) {
          const subName = body.subcategories[i];
          await tx.subcategory.create({
            data: {
              categoryId: created.id,
              name: subName,
              slug: slugify(subName) || `sub-${i + 1}`,
              sortOrder: i + 1,
            },
          });
        }
      }

      await recordAuditLog(
        {
          tripId: body.tripId,
          userId: req.user!.id,
          actorName: req.user!.name,
          action: "CREATE_CATEGORY",
          entityType: "Category",
          entityId: created.id,
          details: { name: created.name },
          ipAddress: req.ip,
        },
        tx
      );

      return tx.category.findUnique({
        where: { id: created.id },
        include: { subcategories: { orderBy: { sortOrder: "asc" } } },
      });
    });

    return sendSuccess(res, category, "Category created", 201);
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", requireAdmin, async (req, res, next) => {
  try {
    const body = updateCategorySchema.parse(req.body);
    const updated = await prisma.category.update({
      where: { id: paramStr(req.params.id) },
      data: {
        ...(body.name ? { name: body.name, slug: slugify(body.name) } : {}),
        ...(body.icon ? { icon: body.icon } : {}),
        ...(body.color ? { color: body.color } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
      },
      include: { subcategories: { orderBy: { sortOrder: "asc" } } },
    });

    await recordAuditLog({
      tripId: updated.tripId,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "UPDATE_CATEGORY",
      entityType: "Category",
      entityId: updated.id,
      details: body as Record<string, unknown>,
      ipAddress: req.ip,
    });

    return sendSuccess(res, updated, "Category updated");
  } catch (err) {
    next(err);
  }
});

router.post("/:id/subcategories", requireAdmin, async (req, res, next) => {
  try {
    const body = createSubcategorySchema.parse(req.body);
    const category = await prisma.category.findUnique({ where: { id: paramStr(req.params.id) } });
    if (!category) {
      throw new AppError("Category not found", 404);
    }

    const sub = await prisma.subcategory.create({
      data: {
        categoryId: category.id,
        name: body.name,
        slug: slugify(body.name) || `sub-${Date.now()}`,
        sortOrder: body.sortOrder ?? 99,
      },
    });

    await recordAuditLog({
      tripId: category.tripId,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "CREATE_SUBCATEGORY",
      entityType: "Subcategory",
      entityId: sub.id,
      details: { categoryId: category.id, name: sub.name },
      ipAddress: req.ip,
    });

    return sendSuccess(res, sub, "Subcategory created", 201);
  } catch (err) {
    next(err);
  }
});

router.patch("/subcategories/:subId", requireAdmin, async (req, res, next) => {
  try {
    const body = updateSubcategorySchema.parse(req.body);
    const sub = await prisma.subcategory.update({
      where: { id: paramStr(req.params.subId) },
      data: {
        ...(body.name ? { name: body.name, slug: slugify(body.name) } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
      },
    });
    const cat = await prisma.category.findUnique({ where: { id: sub.categoryId }, select: { tripId: true } });

    await recordAuditLog({
      tripId: cat?.tripId ?? null,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "UPDATE_SUBCATEGORY",
      entityType: "Subcategory",
      entityId: sub.id,
      details: body as Record<string, unknown>,
      ipAddress: req.ip,
    });

    return sendSuccess(res, sub, "Subcategory updated");
  } catch (err) {
    next(err);
  }
});

export default router;
