import { Router } from "express";

import {
    logoutHandler,
    loginHandler,
    meHandler,
    refreshHandler,
    registerHandler,
    updateMeHandler,
} from "../controllers/auth.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";

export const authRouter = Router();

authRouter.post("/register", registerHandler);
authRouter.post("/login", loginHandler);
authRouter.post("/refresh", refreshHandler);
authRouter.post("/logout", logoutHandler);
authRouter.get("/me", requireAuth, meHandler);
authRouter.patch("/me", requireAuth, updateMeHandler);
