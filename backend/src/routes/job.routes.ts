import { Router } from "express";

import { getGenerationJobHandler } from "../controllers/generation.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";

export const jobRouter = Router();

jobRouter.use(requireAuth);

// GEN-02: GET /api/v1/jobs/:jobId
jobRouter.get("/:jobId", getGenerationJobHandler);

