import { existsSync } from "node:fs";
import { resolve } from "node:path";

process.env.NODE_ENV = "test";

const dbEnvPath = resolve(import.meta.dirname, "../../packages/db/.env");
if (!process.env.DATABASE_URL && existsSync(dbEnvPath)) {
    process.loadEnvFile(dbEnvPath);
}
if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL =
        "postgresql://sopiskill:test-only@127.0.0.1:55432/sopiskill_test";
}

const databaseName = (() => {
    try {
        return new URL(process.env.DATABASE_URL).pathname.replace(/^\//, "");
    } catch {
        return "";
    }
})();

if (
    !databaseName.toLowerCase().includes("test") &&
    process.env.ALLOW_NON_TEST_DB !== "1"
) {
    throw new Error(
        `Refusing to run tests against non-test database "${databaseName}". ` +
        "Use a DATABASE_URL whose database name contains 'test', or set ALLOW_NON_TEST_DB=1 explicitly.",
    );
}

if (!process.env.JWT_ACCESS_SECRET && !process.env.JWT_SECRET) {
    process.env.JWT_ACCESS_SECRET =
        "sopiskill-test-jwt-access-secret-fixture-only-32chars";
}

// Vitest must never inherit a billable provider key from the development environment.
delete process.env.LLM_API_KEY;
