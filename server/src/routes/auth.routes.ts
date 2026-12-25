import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate, signAuthToken } from "../middleware/auth";
import { AppError, sendSuccess } from "../utils/apiResponse";
import { recordAuditLog } from "../utils/audit";

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        member: {
          include: {
            family: { select: { id: true, name: true, code: true } },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new AppError("Invalid email or password", 401);
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new AppError("Invalid email or password", 401);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = signAuthToken({ id: user.id, role: user.role });

    await recordAuditLog({
      tripId: user.member?.tripId ?? null,
      userId: user.id,
      actorName: user.name,
      action: "USER_LOGIN",
      entityType: "User",
      entityId: user.id,
      ipAddress: req.ip,
    });

    return sendSuccess(res, {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        memberId: user.memberId,
        familyId: user.member?.familyId ?? null,
        familyName: user.member?.family?.name ?? null,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", authenticate, async (req, res, next) => {
  try {
    await recordAuditLog({
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "USER_LOGOUT",
      entityType: "User",
      entityId: req.user!.id,
      ipAddress: req.ip,
    });
    return sendSuccess(res, { loggedOut: true }, "Logged out successfully");
  } catch (err) {
    next(err);
  }
});

router.get("/me", authenticate, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: {
        member: {
          include: {
            family: { select: { id: true, name: true, code: true, allowMemberExport: true } },
          },
        },
      },
    });
    if (!user) {
      throw new AppError("User not found", 404);
    }
    return sendSuccess(res, {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      memberId: user.memberId,
      familyId: user.member?.familyId ?? null,
      family: user.member?.family ?? null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
