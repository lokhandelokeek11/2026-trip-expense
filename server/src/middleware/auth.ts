import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { UserRole } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/apiResponse";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  memberId: string | null;
  familyId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface JwtPayload {
  userId: string;
  role: UserRole;
}

export function signAuthToken(user: { id: string; role: UserRole }): string {
  return jwt.sign({ userId: user.id, role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    let token: string | undefined;

    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    } else if (typeof req.query.token === "string" && req.query.token.trim()) {
      // Allows direct download links (PDF/Excel/receipt view) when Authorization header isn't attached
      token = req.query.token.trim();
    }

    if (!token) {
      throw new AppError("Authentication required", 401);
    }

    const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: { member: { select: { id: true, familyId: true } } },
    });

    if (!user || !user.isActive) {
      throw new AppError("Invalid or inactive account", 401);
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      memberId: user.memberId,
      familyId: user.member?.familyId ?? null,
    };

    next();
  } catch (err) {
    if (err instanceof AppError) {
      return next(err);
    }
    return next(new AppError("Invalid or expired authentication token", 401));
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(new AppError("Authentication required", 401));
  }
  if (req.user.role !== UserRole.ADMIN) {
    return next(new AppError("Trip Admin privileges required for this action", 403));
  }
  return next();
}
