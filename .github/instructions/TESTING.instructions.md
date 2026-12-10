---
applyTo: "src/__tests__/**"
---

## Test Pyramid

**Prefer unit tests.** Only use integration tests when a real database, cache, or network is genuinely required. Always ask: "can I test this without the DB?"

```
        ▲  integration  (slow — spin up DB + caches)
       ▲▲▲  ui           (medium — happy-dom, React)
      ▲▲▲▲▲  unit         (fast — pure logic, no I/O)  ← default choice
```

### Helpers that unlock unit tests for API routes

| Situation                                            | Helper                                       | Where                       |
| ---------------------------------------------------- | -------------------------------------------- | --------------------------- |
| Need an authenticated request without a real DB user | `createMockSessionCookie(userId?)`           | `helpers/apiTestHelpers.ts` |
| Need a typed `NextRequest` with optional body/cookie | `createRequest(url, method, body?, cookie?)` | `helpers/apiTestHelpers.ts` |

**`createMockSessionCookie`** seals `{ userId }` with the same iron-session key the app uses — no register/login round-trip, no DB touch. Use it whenever an API route's error path (401, 400 input validation) fires **before** any cache or DB access.

**Rule of thumb:** read the route handler top-to-bottom. If the early-exit you want to test (auth guard, input validation) comes before the first `UserCache`/`WorldCache`/`getDatabase()` call, the test belongs in `unit/`.

Tests are split into three folders, each mapped to a separate vitest project:

| Folder                       | Vitest project | Environment | DB setup                      | Use for                               |
| ---------------------------- | -------------- | ----------- | ----------------------------- | ------------------------------------- |
| `src/__tests__/unit/`        | `unit`         | node        | none                          | Pure logic, no DB or network          |
| `src/__tests__/integration/` | `integration`  | node        | `setup.ts` (PostgreSQL)       | API routes, caches, DB logic          |
| `src/__tests__/ui/`          | `ui`           | happy-dom   | `setup.ui.ts` (jest-dom only) | React components, hooks               |
| `src/__tests__/helpers/`     | —              | —           | —                             | Shared test utilities, not test files |

**Place every new test file in the correct folder.** The vitest project is determined solely by folder location.

### Relative imports to helpers

The depth of the `helpers/` import depends on where the test file lives:

| Test file location                | Import path                            |
| --------------------------------- | -------------------------------------- |
| `integration/*.test.ts`           | `'../helpers/transactionHelper'`       |
| `integration/api/*.test.ts`       | `'../../helpers/transactionHelper'`    |
| `integration/api/admin/*.test.ts` | `'../../../helpers/transactionHelper'` |
| `integration/lib/*.test.ts`       | `'../../helpers/transactionHelper'`    |

Always use `@/` aliases for source imports (e.g. `@/lib/server/...`) rather than relative paths like `../../lib/`.

### Running a single project

```bash
npm run test src/__tests__/unit/       # fast, no DB needed
npm run test src/__tests__/integration/
npm run test src/__tests__/ui/
```

## Test Isolation Strategy

**Goal:** All integration tests use transaction-based isolation for perfect test independence and reproducibility.

### Transaction Wrapper

- **Every integration test** must wrap its body with `await withTransaction(async () => { ... })`
- Import path depends on folder depth (see table above), e.g. `import { withTransaction } from '../../helpers/transactionHelper';`
- Automatic ROLLBACK after test completion ensures zero data pollution
- Enables future parallel test execution

### Example

```typescript
import { withTransaction } from "../../helpers/transactionHelper";

it("myTest_scenario_expectedOutcome", async () => {
  await withTransaction(async () => {
    // All test code here
    // Database changes automatically rolled back
  });
});
```

### Why Transactions?

- **Perfect Isolation:** Each test starts with clean database state
- **No Manual Cleanup:** No need for DELETE/UPDATE queries in test helpers
- **Deterministic:** Tests always see the same initial data (from seedData)
- **Parallel Ready:** Transaction isolation enables safe parallel execution
- **Catches Bugs:** Exposes issues with background persistence escaping transaction scope

### Background Persistence

- Disabled in test mode (`NODE_ENV === 'test'`), and so is the battle scheduler (tests call `processActiveBattles()` or `startBattleScheduler()` explicitly)
- Cache mutations trigger immediate synchronous persistence instead
- This ensures all database writes happen within the transaction boundary

### Rules That Keep the Shared Test Database Clean

The `unit` and `integration` projects run with `isolate: false` (modules, singletons and the pg pool are shared between the test files of a worker — about 3–4x faster). A write that escapes a transaction is committed to `spacewars_test` and breaks later runs, so:

- **Never write outside `withTransaction()`** — no `DELETE`/`UPDATE` cleanup in `beforeEach`/`afterEach`; the rollback is the cleanup.
- **Await every async cache call** (`await userCache.updateUserInCache(...)`). In test mode it persists immediately; an un-awaited call can run after the rollback and commit.
- **No timers that touch the database** (`setInterval`, schedulers) outside a test transaction.
- Reset singletons through `initializeIntegrationTestServer()` / `shutdownIntegrationTestServer()`; the shutdown flushes caches inside a rolled-back transaction when called outside one.
- Unit tests run `vi.resetModules()` per file (`setup.unit.ts`), so `vi.mock()` keeps working without isolation.
- Use a fixed clock (`const NOW = ...` or `vi.setSystemTime`) instead of comparing two `Date.now()` calls.

If integration tests start failing on seed data (iron, positions, tech levels of users `a`/`dummy`), the test database was polluted. Empty it with `TRUNCATE space_objects, users, messages, battles, inventories, user_events, quest_progress, user_ships RESTART IDENTITY CASCADE` on `spacewars_test` (e.g. `docker compose exec db psql -U spacewars -d spacewars_test -c "..."`); the next run reseeds it.

## Integration Test Bootstrapping

- Prefer using the shared helper `initializeIntegrationTestServer()` from `src/__tests__/helpers/testServer.ts` for any integration-style test.
- This helper calls `resetTestDatabase()` (from `src/lib/server/database.ts`) to ensure a clean PostgreSQL test database, resets all cache singletons, and then runs `initializeServer()` so caches are wired exactly as production code expects.
- Pair every call to the initializer with `shutdownIntegrationTestServer()` in `afterEach`/`afterAll` hooks to flush dirty data, stop background persistence, and reset singletons for the next test.

## PostgreSQL Test Database Behavior

- `getDatabase()` automatically connects to a PostgreSQL test database whenever `NODE_ENV === 'test'`. The database is configured via environment variables (POSTGRES_TEST_DB defaults to 'spacewars_test').
- `resetTestDatabase()` drops all tables and recreates them with seed data, providing a clean state for each test run.
- Avoid manual calls to `createTestDatabase()` for integration tests; rely on `main.initializeServer()` + the test DB to keep schema/seed logic in sync with production.
- For unit tests that truly need isolated DB control, import from `src/__tests__/helpers/testDatabase.ts`, but document the reason in the test to avoid divergence from the standard flow.

## Cache Expectations

- When using the integration helper, do **not** manually call `BattleCache.initialize`, `UserWorldCache.initialize`, `WorldCache.initializeWithWorld`, etc.—they are already initialized via `main.initializeServer()`.
- If a test requires mocking a cache, call the relevant `configureDependencies` (e.g., `BattleCache.configureDependencies`) **before** `initializeIntegrationTestServer()` so the custom wiring is in place for startup.

# Testing Commands

## Avoid Interactive Test Commands

- **NEVER** use commands that require manual input (like pressing 'q' to quit). These will hang in automated environments.
- If a command mentions "watch", "ui", or "interactive" → **DON'T USE IT**

## ✅ Safe Commands to USE

- `npm test`
- `npx vitest run`
