import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { authenticate } from "../middleware/auth";
import { AppError, paramStr, sendSuccess } from "../utils/apiResponse";
import { recordAuditLog } from "../utils/audit";
import { syncTripCalendar } from "../services/tripCalendar.service";

const router = Router();
router.use(authenticate);

const createDestinationSchema = z.object({
  tripId: z.string().uuid(),
  name: z.string().min(2).max(100),
  arrivalDate: z.string(),
  departureDate: z.string(),
  sortOrder: z.number().int().optional(),
  notes: z.string().max(1000).nullable().optional(),
  hotelName: z.string().max(150).nullable().optional(),
  hotelAddress: z.string().max(300).nullable().optional(),
  hotelPhone: z.string().max(40).nullable().optional(),
  hotelCheckIn: z.string().max(40).nullable().optional(),
  hotelCheckOut: z.string().max(40).nullable().optional(),
});

const updateDestinationSchema = createDestinationSchema.partial().omit({ tripId: true });

router.get("/", async (req, res, next) => {
  try {
    const tripId = typeof req.query.tripId === "string" ? req.query.tripId : undefined;
    const destinations = await prisma.destination.findMany({
      where: tripId ? { tripId } : undefined,
      orderBy: { sortOrder: "asc" },
    });
    return sendSuccess(res, destinations);
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const body = createDestinationSchema.parse(req.body);
    const arrival = new Date(body.arrivalDate);
    const departure = new Date(body.departureDate);
    if (isNaN(arrival.getTime()) || isNaN(departure.getTime()) || departure < arrival) {
      throw new AppError("Invalid arrival/departure dates", 400);
    }

    const destination = await prisma.destination.create({
      data: {
        ...body,
        arrivalDate: arrival,
        departureDate: departure,
      },
    });

    await recordAuditLog({
      tripId: destination.tripId,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "CREATE_DESTINATION",
      entityType: "Destination",
      entityId: destination.id,
      details: { name: destination.name },
      ipAddress: req.ip,
    });

    await syncTripCalendar(destination.tripId);

    return sendSuccess(res, destination, "Destination created", 201);
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const body = updateDestinationSchema.parse(req.body);
    const existing = await prisma.destination.findUnique({ where: { id: paramStr(req.params.id) } });
    if (!existing) {
      throw new AppError("Destination not found", 404);
    }

    const arrival = body.arrivalDate ? new Date(body.arrivalDate) : existing.arrivalDate;
    const departure = body.departureDate ? new Date(body.departureDate) : existing.departureDate;
    if (isNaN(arrival.getTime()) || isNaN(departure.getTime()) || departure < arrival) {
      throw new AppError("Invalid arrival/departure dates", 400);
    }

    const destination = await prisma.destination.update({
      where: { id: existing.id },
      data: {
        ...body,
        ...(body.arrivalDate ? { arrivalDate: arrival } : {}),
        ...(body.departureDate ? { departureDate: departure } : {}),
      },
    });

    await recordAuditLog({
      tripId: destination.tripId,
      userId: req.user!.id,
      actorName: req.user!.name,
      action: "UPDATE_DESTINATION",
      entityType: "Destination",
      entityId: destination.id,
      details: body as Record<string, unknown>,
      ipAddress: req.ip,
    });

    await syncTripCalendar(destination.tripId);

    return sendSuccess(res, destination, "Destination updated");
  } catch (err) {
    next(err);
  }
});

export default router;
