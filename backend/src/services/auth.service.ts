import bcrypt from "bcryptjs";

import type { AuthCredentials } from "@sopiskill/shared";

import { AppError } from "../lib/errors.js";
import { signAccessToken } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";
import { generateToken, hashToken } from "../lib/refresh-token.js";

interface RegisteredUserDTO {
    id: string;
    email: string;
    createdAt: string;
}

const DUMMY_PASSWORD_HASH =
    "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
export const REFRESH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function isUniqueConstraintError(error: unknown): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: unknown }).code === "P2002"
    );
}

export async function registerUser(
    input: AuthCredentials,
): Promise<RegisteredUserDTO> {
    const existing = await prisma.user.findUnique({
        where: { email: input.email },
        select: { id: true },
    });
    if (existing) {
        throw new AppError(
            409,
            "EMAIL_ALREADY_EXISTS",
            "Email đã được sử dụng",
        );
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    try {
        const user = await prisma.user.create({
            data: {
                email: input.email,
                passwordHash,
            },
            select: {
                id: true,
                email: true,
                createdAt: true,
            },
        });

        return {
            id: user.id,
            email: user.email,
            createdAt: user.createdAt.toISOString(),
        };
    } catch (error) {
        if (isUniqueConstraintError(error)) {
            throw new AppError(
                409,
                "EMAIL_ALREADY_EXISTS",
                "Email đã được sử dụng",
            );
        }
        throw error;
    }
}

export async function loginUser(input: AuthCredentials): Promise<{
    accessToken: string;
    tokenType: "Bearer";
    expiresIn: number;
    user: { id: string; email: string };
    refreshToken: string;
    csrfToken: string;
}> {
    const user = await prisma.user.findUnique({
        where: { email: input.email },
        select: {
            id: true,
            email: true,
            passwordHash: true,
        },
    });

    const passwordMatches = await bcrypt.compare(
        input.password,
        user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );

    if (!user || !passwordMatches) {
        throw new AppError(
            401,
            "INVALID_CREDENTIALS",
            "Email hoặc mật khẩu không đúng",
        );
    }

    const accessToken = signAccessToken(user.id);
    const refreshToken = generateToken();
    const csrfToken = generateToken();
    await createRefreshSession(user.id, refreshToken);

    return {
        accessToken,
        tokenType: "Bearer",
        expiresIn: 900,
        user: {
            id: user.id,
            email: user.email,
        },
        refreshToken,
        csrfToken,
    };
}

export async function createRefreshSession(
    userId: string,
    refreshToken: string,
): Promise<void> {
    const now = new Date();
    await prisma.refreshSession.create({
        data: {
            userId,
            tokenHash: hashToken(refreshToken),
            createdAt: now,
            expiresAt: new Date(now.getTime() + REFRESH_SESSION_TTL_MS),
        },
    });
}

export async function rotateRefreshSession(refreshToken: string): Promise<{
    userId: string;
    refreshToken: string;
    csrfToken: string;
}> {
    const tokenHash = hashToken(refreshToken);
    const session = await prisma.refreshSession.findUnique({
        where: { tokenHash },
    });
    if (!session) {
        throw new AppError(401, "REFRESH_TOKEN_INVALID", "Phiên làm mới không hợp lệ");
    }
    if (session.expiresAt.getTime() <= Date.now()) {
        throw new AppError(401, "REFRESH_TOKEN_EXPIRED", "Phiên làm mới đã hết hạn");
    }
    if (session.rotatedAt) {
        await prisma.refreshSession.updateMany({
            where: { userId: session.userId, expiresAt: { gt: new Date() }, revokedAt: null },
            data: { revokedAt: new Date() },
        });
        throw new AppError(401, "REFRESH_TOKEN_INVALID", "Phiên làm mới đã được dùng lại");
    }
    if (session.revokedAt) {
        throw new AppError(401, "REFRESH_TOKEN_INVALID", "Phiên làm mới đã bị thu hồi");
    }

    const now = new Date();
    const newRefreshToken = generateToken();
    const csrfToken = generateToken();

    const rotationResult = await prisma.$transaction(async (tx) => {
        const rotated = await tx.refreshSession.updateMany({
            where: {
                id: session.id,
                rotatedAt: null,
                revokedAt: null,
                expiresAt: { gt: now },
            },
            data: { rotatedAt: now, revokedAt: now },
        });
        if (rotated.count !== 1) {
            return "reused" as const;
        }
        await tx.refreshSession.create({
            data: {
                userId: session.userId,
                tokenHash: hashToken(newRefreshToken),
                createdAt: now,
                expiresAt: new Date(now.getTime() + REFRESH_SESSION_TTL_MS),
            },
        });
        return "rotated" as const;
    });

    if (rotationResult === "reused") {
        await prisma.refreshSession.updateMany({
            where: { userId: session.userId, expiresAt: { gt: now }, revokedAt: null },
            data: { revokedAt: now },
        });
        throw new AppError(401, "REFRESH_TOKEN_INVALID", "Phiên làm mới đã được dùng lại");
    }

    return { userId: session.userId, refreshToken: newRefreshToken, csrfToken };
}

export async function revokeRefreshSession(refreshToken: string): Promise<void> {
    const tokenHash = hashToken(refreshToken);
    await prisma.refreshSession.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
    });
}

export async function updateCurrentUserDisplayName(
    userId: string,
    displayName: string,
): Promise<{
    id: string;
    email: string;
    displayName: string;
    createdAt: string;
}> {
    const trimmed = displayName.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
        throw new AppError(400, "INVALID_INPUT", "Tên hiển thị phải từ 1 đến 80 ký tự");
    }
    const user = await prisma.user.update({
        where: { id: userId },
        data: { displayName: trimmed },
        select: { id: true, email: true, displayName: true, createdAt: true },
    });
    return {
        id: user.id,
        email: user.email,
        displayName: user.displayName ?? user.email.split("@")[0],
        createdAt: user.createdAt.toISOString(),
    };
}

export async function getCurrentUser(userId: string): Promise<{
    id: string;
    email: string;
    displayName: string;
    createdAt: string;
}> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, displayName: true, createdAt: true },
    });
    if (!user) {
        throw new AppError(401, "UNAUTHORIZED", "Người dùng không còn tồn tại");
    }
    return {
        id: user.id,
        email: user.email,
        displayName: user.displayName ?? user.email.split("@")[0],
        createdAt: user.createdAt.toISOString(),
    };
}
