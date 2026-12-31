import { afterEach, describe, expect, it, vi } from "vitest";
import { readSourceObject, sourceUploadUrl } from "../src/services/source-storage.service.js";

describe("private MinIO sources", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
    });

    it("keeps local uploads independent of storage", async () => {
        vi.stubEnv("MINIO_PUBLIC_URL", "");
        expect(await sourceUploadUrl("sources/a/doc.pdf")).toBeNull();
        expect(await readSourceObject("sources/a/doc.pdf", 4)).toBeNull();
    });

    it("signs a short-lived PUT and checks the bytes of a signed GET", async () => {
        vi.stubEnv("MINIO_PUBLIC_URL", "https://storage.invalid:9443");
        vi.stubEnv("MINIO_ACCESS_KEY", "test-only");
        vi.stubEnv("MINIO_SECRET_KEY", "secret-never-returned");
        const key = "sources/a/doc.pdf";
        const put = new URL((await sourceUploadUrl(key))!);
        expect(put.pathname).toBe("/sopiskill/" + key);
        expect(put.searchParams.get("X-Amz-Expires")).toBe("900");
        expect(put.searchParams.has("X-Amz-Signature")).toBe(true);
        expect(put.href).not.toContain("secret-never-returned");
        const get = vi.fn().mockResolvedValueOnce(new Response("test", { headers: { "content-length": "4" } }))
            .mockResolvedValueOnce(new Response("oversized", { headers: { "content-length": "4" } }))
            .mockResolvedValueOnce(new Response(null, { status: 404 }));
        vi.stubGlobal("fetch", get);
        expect((await readSourceObject(key, 4))?.toString()).toBe("test");
        const url = new URL(get.mock.calls[0][0]);
        expect(url.pathname).toBe(put.pathname);
        expect(url.searchParams.get("X-Amz-Expires")).toBe("60");
        expect(get.mock.calls[0][1].redirect).toBe("error");
        await expect(readSourceObject(key, 4)).rejects.toMatchObject({ code: "INVALID_INPUT" });
        await expect(readSourceObject(key, 4)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    });
});
