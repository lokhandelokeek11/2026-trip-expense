import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../config/prisma";

type DbClient = PrismaClient | Prisma.TransactionClient;

export interface AuditInput {
  tripId?: string | null;
  userId?: string | null;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function recordAuditLog(input: AuditInput, db: DbClient = prisma) {
  return db.activityLog.create({
    data: {
      tripId: input.tripId ?? null,
      userId: input.userId ?? null,
      actorName: input.actorName,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      details: (input.details ?? {}) as Prisma.InputJsonValue,
      ipAddress: input.ipAddress ?? null,
    },
  });
}
