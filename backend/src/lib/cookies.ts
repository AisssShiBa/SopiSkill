import type { Request, Response } from "express";

import { AppError } from "./errors.js";
import { constantTimeEqual } from "./refresh-token.js";

export const REFRESH_COOKIE_NAME = "refresh_token";
export const CSRF_COOKIE_NAME = "csrf_token";
export const REFRESH_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
    if (!cookieHeader) return {};

    const parsed: Record<string, string> = {};
    for (const part of cookieHeader.split(";")) {
        const separator = part.indexOf("=");
        if (separator <= 0) continue;
        const name = part.slice(0, separator).trim();
        if (!name) continue;
        const value = part.slice(separator + 1).trim();
        try {
            parsed[name] = decodeURIComponent(value);
        } catch {
            parsed[name] = value;
        }
    }
    return parsed;
}

function cookieSecure(): boolean {
    return process.env.NODE_ENV === "production" ||
        process.env.COOKIE_SECURE?.toLowerCase() === "true";
}

export function setAuthCookies(
    res: Response,
    tokens: { refreshToken: string; csrfToken: string },
): void {
    const secure = cookieSecure();
    res.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/api/v1/auth",
        maxAge: REFRESH_COOKIE_MAX_AGE_SECONDS * 1000,
    });
    res.cookie(CSRF_COOKIE_NAME, tokens.csrfToken, {
        httpOnly: false,
        secure,
        sameSite: "lax",
        path: "/",
        maxAge: REFRESH_COOKIE_MAX_AGE_SECONDS * 1000,
    });
}

export function clearAuthCookies(res: Response): void {
    const secure = cookieSecure();
    res.clearCookie(REFRESH_COOKIE_NAME, {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/api/v1/auth",
    });
    res.clearCookie(CSRF_COOKIE_NAME, {
        httpOnly: false,
        secure,
        sameSite: "lax",
        path: "/",
    });
}

export function validateOriginAndCsrf(req: Request): void {
    const allowedOrigins = process.env.ALLOWED_ORIGINS
        ?.split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);
    const origin = req.header("origin");
    if (origin && allowedOrigins && allowedOrigins.length > 0 && !allowedOrigins.includes(origin)) {
        throw new AppError(403, "CSRF_VALIDATION_FAILED", "Xác thực CSRF thất bại");
    }

    const cookies = parseCookies(req.header("cookie"));
    const cookieCsrf = cookies[CSRF_COOKIE_NAME];
    const headerCsrf = req.header("x-csrf-token");
    if (
        !cookieCsrf ||
        !headerCsrf ||
        !constantTimeEqual(cookieCsrf, headerCsrf)
    ) {
        throw new AppError(403, "CSRF_VALIDATION_FAILED", "Xác thực CSRF thất bại");
    }
}
