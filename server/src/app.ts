import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { errorHandler } from "./middleware/error";
import authRoutes from "./routes/auth.routes";
import tripsRoutes from "./routes/trips.routes";
import familiesRoutes from "./routes/families.routes";
import membersRoutes from "./routes/members.routes";
import categoriesRoutes from "./routes/categories.routes";
import destinationsRoutes from "./routes/destinations.routes";
import expensesRoutes from "./routes/expenses.routes";
import budgetsRoutes from "./routes/budgets.routes";
import analyticsRoutes from "./routes/analytics.routes";
import receiptsRoutes from "./routes/receipts.routes";
import reportsRoutes from "./routes/reports.routes";

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  const allowedOrigins = new Set(
    [
      ...env.clientUrl.split(",").map((s) => s.trim()),
      "http://localhost:5173",
      "https://client-lake-theta-38.vercel.app",
      "https://sdl-trip-2026.vercel.app",
    ].filter(Boolean)
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));

  if (env.nodeEnv !== "test") {
    app.use(morgan("dev"));
  }

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use("/api", apiLimiter);
  app.use("/api/auth/login", authLimiter);

  app.get(["/", "/api/health"], (_req, res) => {
    res.json({
      success: true,
      service: "TripLedger API",
      status: "ok",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/health/db", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        success: true,
        service: "TripLedger API",
        database: "ok",
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err && typeof err.code === "string"
          ? err.code
          : err instanceof Error
            ? err.name
            : "UNKNOWN";
      console.error("Database health check failed:", err);
      res.status(503).json({
        success: false,
        service: "TripLedger API",
        database: "error",
        code,
      });
    }
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/trips", tripsRoutes);
  app.use("/api/families", familiesRoutes);
  app.use("/api/members", membersRoutes);
  app.use("/api/categories", categoriesRoutes);
  app.use("/api/destinations", destinationsRoutes);
  app.use("/api/expenses", expensesRoutes);
  app.use("/api/budgets", budgetsRoutes);
  app.use("/api/analytics", analyticsRoutes);
  app.use("/api/reports", reportsRoutes);
  app.use("/api", receiptsRoutes);

  app.use((_req, res) => {
    res.status(404).json({ success: false, message: "Endpoint not found" });
  });

  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
