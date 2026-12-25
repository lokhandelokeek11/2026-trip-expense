import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { AppError, sendSuccess } from "../utils/apiResponse";
import {
  AnalyticsFilter,
  getCategoryAnalytics,
  getDailyAnalytics,
  getDestinationAnalytics,
  getFamilyAnalytics,
  getIndividualAnalytics,
  getOverviewAnalytics,
} from "../services/analytics.service";
import { prisma } from "../config/prisma";

const router = Router();
router.use(authenticate);

async function resolveTripId(queryTripId?: unknown): Promise<string> {
  if (typeof queryTripId === "string" && queryTripId.trim()) {
    return queryTripId.trim();
  }
  const activeTrip = await prisma.trip.findFirst({
    where: { isActive: true },
    select: { id: true },
  });
  if (!activeTrip) {
    throw new AppError("No active trip found", 404);
  }
  return activeTrip.id;
}

function parseFilters(query: Record<string, unknown>): AnalyticsFilter {
  return {
    dateFrom: typeof query.dateFrom === "string" ? query.dateFrom : undefined,
    dateTo: typeof query.dateTo === "string" ? query.dateTo : undefined,
    destinationId: typeof query.destinationId === "string" ? query.destinationId : undefined,
    familyId: typeof query.familyId === "string" ? query.familyId : undefined,
    memberId: typeof query.memberId === "string" ? query.memberId : undefined,
    categoryId: typeof query.categoryId === "string" ? query.categoryId : undefined,
  };
}

router.get("/overview", async (req, res, next) => {
  try {
    const tripId = await resolveTripId(req.query.tripId);
    const data = await getOverviewAnalytics(tripId, parseFilters(req.query));
    return sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

router.get("/families", async (req, res, next) => {
  try {
    const tripId = await resolveTripId(req.query.tripId);
    const data = await getFamilyAnalytics(tripId, parseFilters(req.query));
    return sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

router.get("/individuals", async (req, res, next) => {
  try {
    const tripId = await resolveTripId(req.query.tripId);
    const data = await getIndividualAnalytics(tripId, parseFilters(req.query));
    return sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

router.get("/categories", async (req, res, next) => {
  try {
    const tripId = await resolveTripId(req.query.tripId);
    const data = await getCategoryAnalytics(tripId, parseFilters(req.query));
    return sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

router.get("/daily", async (req, res, next) => {
  try {
    const tripId = await resolveTripId(req.query.tripId);
    const data = await getDailyAnalytics(tripId, parseFilters(req.query));
    return sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

router.get("/destinations", async (req, res, next) => {
  try {
    const tripId = await resolveTripId(req.query.tripId);
    const data = await getDestinationAnalytics(tripId, parseFilters(req.query));
    return sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

export default router;
