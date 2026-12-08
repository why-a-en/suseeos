import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Two projects, because they have different costs and run at different
// times:
//
// - unit — pure logic under src/ (`*.test.ts` next to the code). No
//   database, no network, milliseconds. Runs in the pre-commit hook and CI.
//   Anything that touches the database belongs in tests/ instead.
//
// - db — tests/, against the real Neon database. The tenant boundary is
//   enforced by Postgres RLS, so anything that stubs the database out would
//   be testing a mock rather than the thing that actually protects a
//   client's data. That means DATABASE_URL must point at the `app_user`
//   role: RLS does not apply to the owner (see docs/TECH_STACK.md). Runs in
//   CI on every PR, and locally with `pnpm test:db`.
export default defineConfig({
  test: {
    environment: "node",
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "db",
          include: ["tests/**/*.test.ts"],
          // These are round-trips to Singapore, not unit tests.
          testTimeout: 30_000,
          hookTimeout: 30_000,
          setupFiles: ["./tests/setup.ts"],
          // The isolation test asserts on rows it creates; parallel files
          // sharing one database would see each other's fixtures.
          fileParallelism: false,
        },
      },
    ],
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
