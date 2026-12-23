import type { NextFunction, Request, Response } from "express";
import {
    authCredentialsSchema,
    authLoginResponseSchema,
    authRegisterResponseSchema,
    authRefreshResponseSchema,
    authMeResponseSchema,
} from "@sopiskill/shared";

import { AppError, formatZodIssues } from "../lib/errors.js";
import {
    clearAuthCookies,
    parseCookies,
    REFRESH_COOKIE_NAME,
    setAuthCookies,
    validateOriginAndCsrf,
} from "../lib/cookies.js";
import {
    getCurrentUser,
    updateCurrentUserDisplayName,
    loginUser,
    registerUser,
    revokeRefreshSession,
    rotateRefreshSession,
} from "../services/auth.service.js";
import { signAccessToken } from "../lib/jwt.js";

function parseCredentials(req: Request): { email: string; password: string } {
    const parsed = authCredentialsSchema.safeParse(req.body);
    if (!parsed.success) {
        throw new AppError(
            400,
            "INVALID_INPUT",
            "Thông tin xác thực không hợp lệ",
            formatZodIssues(parsed.error.issues),
        );
    }
    return parsed.data;
}

export async function registerHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const credentials = parseCredentials(req);
        const user = await registerUser(credentials);
        const response = authRegisterResponseSchema.parse({
            data: { user },
        });
        res.status(201).json(response);
    } catch (error) {
        next(error);
    }
}

export async function loginHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const credentials = parseCredentials(req);
        const result = await loginUser(credentials);
        const { refreshToken, csrfToken, ...loginResult } = result;
        setAuthCookies(res, { refreshToken, csrfToken });
        const response = authLoginResponseSchema.parse({ data: loginResult });
        res.status(200).json(response);
    } catch (error) {
        next(error);
    }
}

export async function refreshHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        validateOriginAndCsrf(req);
        const cookies = parseCookies(req.header("cookie"));
        const refreshToken = cookies[REFRESH_COOKIE_NAME];
        if (!refreshToken) {
            throw new AppError(
                401,
                "REFRESH_TOKEN_INVALID",
                "Thiếu phiên làm mới",
            );
        }

        const rotated = await rotateRefreshSession(refreshToken);
        const accessToken = signAccessToken(rotated.userId);
        setAuthCookies(res, {
            refreshToken: rotated.refreshToken,
            csrfToken: rotated.csrfToken,
        });
        const response = authRefreshResponseSchema.parse({
            data: {
                accessToken,
                tokenType: "Bearer",
                expiresIn: 900,
            },
        });
        res.status(200).json(response);
    } catch (error) {
        if (
            error instanceof AppError &&
            error.statusCode === 401
        ) {
            clearAuthCookies(res);
        }
        next(error);
    }
}

export async function logoutHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        validateOriginAndCsrf(req);
        const cookies = parseCookies(req.header("cookie"));
        const refreshToken = cookies[REFRESH_COOKIE_NAME];
        if (refreshToken) {
            await revokeRefreshSession(refreshToken);
        }
        clearAuthCookies(res);
        res.status(204).send();
    } catch (error) {
        next(error);
    }
}

export async function meHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        if (!req.auth?.userId) {
            throw new AppError(401, "UNAUTHORIZED", "Chưa xác thực người dùng");
        }
        const user = await getCurrentUser(req.auth.userId);
        const response = authMeResponseSchema.parse({ data: user });
        res.status(200).json(response);
    } catch (error) {
        next(error);
    }
}

export async function updateMeHandler(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        if (!req.auth?.userId) {
            throw new AppError(401, "UNAUTHORIZED", "Chưa xác thực người dùng");
        }
        const displayName =
            typeof req.body?.displayName === "string" ? req.body.displayName : "";
        const user = await updateCurrentUserDisplayName(req.auth.userId, displayName);
        const response = authMeResponseSchema.parse({ data: user });
        res.status(200).json(response);
    } catch (error) {
        next(error);
    }
}
