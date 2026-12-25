import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { AppError, sendError } from "../utils/apiResponse";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof AppError) {
    return sendError(res, err.message, err.statusCode, err.details);
  }

  if (err instanceof ZodError) {
    return sendError(
      res,
      "Validation failed",
      400,
      err.errors.map((e) => ({
        path: e.path.join("."),
        message: e.message,
      }))
    );
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    return sendError(res, "Database connection failed", 503);
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return sendError(res, "Duplicate record violates a unique constraint", 409);
    }
    if (err.code === "P2025") {
      return sendError(res, "Requested record was not found", 404);
    }
    if (err.code === "P2003") {
      return sendError(res, "Referenced record does not exist or is in use", 400);
    }
  }

  if (err instanceof Error && err.message.includes("Invalid file type")) {
    return sendError(res, err.message, 400);
  }

  console.error("Unhandled server error:", err);
  return sendError(res, "Internal server error", 500);
}
