import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs/promises";
import { createClient } from "@supabase/supabase-js";
import { StorageProvider } from "@prisma/client";
import { v4 as uuidv4 } from "uuid";
import { env, hasSupabaseStorage } from "../config/env";
import { prisma } from "../config/prisma";
import { authenticate, requireAdmin } from "../middleware/auth";
import { AppError, paramStr, sendSuccess } from "../utils/apiResponse";
import { recordAuditLog } from "../utils/audit";

const router = Router();
router.use(authenticate);

const ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "application/pdf"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES.has(file.mimetype)) {
      cb(new Error("Invalid file type. Only JPG, JPEG, PNG, and PDF files are allowed."));
      return;
    }
    cb(null, true);
  },
});

const LOCAL_UPLOAD_DIR = path.resolve(process.cwd(), "uploads");

function getSupabaseAdmin() {
  return createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false },
  });
}

router.get("/expenses/:id/receipts", async (req, res, next) => {
  try {
    const expense = await prisma.expense.findFirst({
      where: { id: paramStr(req.params.id), deletedAt: null },
      select: { id: true },
    });
    if (!expense) {
      throw new AppError("Expense not found", 404);
    }

    const receipts = await prisma.receipt.findMany({
      where: { expenseId: expense.id },
      orderBy: { createdAt: "desc" },
    });
    return sendSuccess(res, receipts);
  } catch (err) {
    next(err);
  }
});

router.post(
  "/expenses/:id/receipts",
  requireAdmin,
  upload.single("receipt"),
  async (req, res, next) => {
    try {
      const expense = await prisma.expense.findFirst({
        where: { id: paramStr(req.params.id), deletedAt: null },
      });
      if (!expense) {
        throw new AppError("Expense not found", 404);
      }
      if (!req.file) {
        throw new AppError("No receipt file uploaded (field name: 'receipt')", 400);
      }

      const ext = path.extname(req.file.originalname).toLowerCase() || ".bin";
      const safeName = `${uuidv4()}${ext}`;
      const storagePath = `${expense.tripId}/${expense.id}/${safeName}`;

      let storageProvider: StorageProvider = StorageProvider.LOCAL;
      let publicUrl: string | null = null;

      if (hasSupabaseStorage()) {
        const supabase = getSupabaseAdmin();
        const { error } = await supabase.storage
          .from(env.supabaseReceiptsBucket)
          .upload(storagePath, req.file.buffer, {
            contentType: req.file.mimetype,
            upsert: false,
          });
        if (error) {
          throw new AppError(`Supabase upload failed: ${error.message}`, 502);
        }
        storageProvider = StorageProvider.SUPABASE;
      } else {
        const targetDir = path.join(LOCAL_UPLOAD_DIR, expense.tripId, expense.id);
        await fs.mkdir(targetDir, { recursive: true });
        await fs.writeFile(path.join(LOCAL_UPLOAD_DIR, storagePath), req.file.buffer);
      }

      const receipt = await prisma.receipt.create({
        data: {
          expenseId: expense.id,
          fileName: req.file.originalname,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          storageProvider,
          storagePath,
          publicUrl,
          uploadedBy: req.user!.id,
        },
      });

      await recordAuditLog({
        tripId: expense.tripId,
        userId: req.user!.id,
        actorName: req.user!.name,
        action: "UPLOAD_RECEIPT",
        entityType: "Receipt",
        entityId: receipt.id,
        details: {
          expenseId: expense.id,
          fileName: receipt.fileName,
          storageProvider,
        },
        ipAddress: req.ip,
      });

      return sendSuccess(res, receipt, "Receipt uploaded", 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get("/receipts/:receiptId/file", async (req, res, next) => {
  try {
    const receipt = await prisma.receipt.findUnique({
      where: { id: paramStr(req.params.receiptId) },
    });
    if (!receipt) {
      throw new AppError("Receipt not found", 404);
    }

    res.setHeader("Content-Type", receipt.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(receipt.fileName)}"`);

    if (receipt.storageProvider === StorageProvider.SUPABASE) {
      if (!hasSupabaseStorage()) {
        throw new AppError("Supabase storage credentials not configured", 500);
      }
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.storage
        .from(env.supabaseReceiptsBucket)
        .download(receipt.storagePath);
      if (error || !data) {
        throw new AppError("Failed to retrieve receipt from storage", 404);
      }
      const buffer = Buffer.from(await data.arrayBuffer());
      return res.send(buffer);
    }

    const filePath = path.join(LOCAL_UPLOAD_DIR, receipt.storagePath);
    // Guard against path traversal
    if (!filePath.startsWith(LOCAL_UPLOAD_DIR)) {
      throw new AppError("Invalid receipt path", 400);
    }
    const buffer = await fs.readFile(filePath);
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.delete("/receipts/:receiptId", requireAdmin, async (req, res, next) => {
  try {
    const receipt = await prisma.receipt.findUnique({
      where: { id: paramStr(req.params.receiptId) },
    });
    if (!receipt) {
      throw new AppError("Receipt not found", 404);
    }
    const exp = await prisma.expense.findUnique({
      where: { id: receipt.expenseId },
      select: { tripId: true },
    });

    if (receipt.storageProvider === StorageProvider.LOCAL) {
      const filePath = path.join(LOCAL_UPLOAD_DIR, receipt.storagePath);
      await fs.unlink(filePath).catch(() => undefined);
    } else if (hasSupabaseStorage()) {
      const supabase = getSupabaseAdmin();
      await supabase.storage.from(env.supabaseReceiptsBucket).remove([receipt.storagePath]);
    }

    await prisma.receipt.delete({ where: { id: receipt.id } });
    await recordAuditLog({
      tripId: exp?.tripId ?? null,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "DELETE_RECEIPT",
      entityType: "Receipt",
      entityId: receipt.id,
      details: { fileName: receipt.fileName },
      ipAddress: req.ip,
    });

    return sendSuccess(res, { id: receipt.id }, "Receipt removed");
  } catch (err) {
    next(err);
  }
});

export default router;
