const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const authRoutes = require("./routes/auth");
const workspaceRoutes = require("./routes/workspaces");
import type { NextFunction, Request, Response } from "express";
import type { AppErrorLike } from "./types";

function createApp() {
  const app = express();

  // Core middleware for browser clients and JSON APIs.
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));
  app.use(morgan("dev"));

  // Lightweight health check for dev and deployment probes.
  app.get("/health", (_req: Request, res: Response) => {
    res.json({ status: "ok", service: "workspace-incident-tracker" });
  });

  // Mount feature routes under stable API prefixes.
  app.use("/api/auth", authRoutes);
  app.use("/api/workspaces", workspaceRoutes);

  // Return JSON for unknown API paths instead of Express's default HTML response.
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ message: "Not found" });
  });

  // Normalize business and validation errors into one JSON shape.
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      return next(error);
    }

    const apiError = error as AppErrorLike;
    const status = apiError.status || 500;
    const payload: {
      message: string;
      currentVersion?: number;
      currentIncident?: unknown;
      details?: unknown;
    } = { message: apiError.message || "Internal server error" };

    if (apiError.currentVersion !== undefined) {
      payload.currentVersion = apiError.currentVersion;
    }

    if (apiError.currentIncident) {
      payload.currentIncident = apiError.currentIncident;
    }

    if (apiError.details) {
      payload.details = apiError.details;
    }

    return res.status(status).json(payload);
  });

  return app;
}

module.exports = { createApp };
