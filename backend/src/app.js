import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import path from "path";
import { env } from "./config/environment.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { AppError } from "./utils/AppError.js";

import authRoutes from "./modules/auth/auth.routes.js";
import restaurantRoutes from "./modules/restaurants/restaurant.routes.js";
import staffRoutes from "./modules/staff/staff.routes.js";
import tableRoutes from "./modules/tables/table.routes.js";
import menuRoutes from "./modules/menu/menu.routes.js";
import orderRoutes from "./modules/orders/order.routes.js";
import kitchenRoutes from "./modules/kitchen/kitchen.routes.js";
import serviceRequestRoutes from "./modules/service-requests/serviceRequest.routes.js";
import billingRoutes from "./modules/billing/billing.routes.js";
import paymentRoutes from "./modules/payments/payment.routes.js";
import analyticsRoutes from "./modules/analytics/analytics.routes.js";
import publicRoutes from "./modules/customers/public.routes.js";

import "./jobs/email.jobs.js";
import "./jobs/payment.jobs.js";
import "./jobs/report.jobs.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" }
    })
  );

  const allowedOrigins = env.clientUrl
    .split(",")
    .map((u) => u.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  app.use(
    cors({
      origin: env.nodeEnv === "production" ? allowedOrigins : true,
      credentials: true
    })
  );

  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());

  app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      service: "TableOS Multi-Tenant Restaurant API",
      health: "/api/v1/health"
    });
  });

  app.get("/api/v1/health", (_req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    res.status(dbConnected ? 200 : 503).json({
      success: dbConnected,
      data: {
        status: dbConnected ? "ok" : "degraded",
        database: dbConnected ? "connected" : "disconnected",
        architecture: "modular-monolith",
        integrations: {
          redis: env.hasRedis ? "redis" : "in-memory-fallback",
          storage: env.hasCloudinary ? "cloudinary" : "local-uploads",
          payments: env.hasRazorpay ? "razorpay-live" : "sandbox-simulator"
        }
      }
    });
  });

  app.use("/api/v1/auth", authRoutes);
  app.use("/api/v1/restaurants", restaurantRoutes);
  app.use("/api/v1/staff", staffRoutes);
  app.use("/api/v1/tables", tableRoutes);
  app.use("/api/v1/menu", menuRoutes);
  app.use("/api/v1/orders", orderRoutes);
  app.use("/api/v1/kitchen", kitchenRoutes);
  app.use("/api/v1/service-requests", serviceRequestRoutes);
  app.use("/api/v1/bills", billingRoutes);
  app.use("/api/v1/payments", paymentRoutes);
  app.use("/api/v1/analytics", analyticsRoutes);
  app.use("/api/v1/public", publicRoutes);

  app.use((req, _res, next) => {
    next(new AppError(`Route ${req.method} ${req.originalUrl} not found`, 404, "ROUTE_NOT_FOUND"));
  });

  app.use(errorHandler);

  return app;
}
