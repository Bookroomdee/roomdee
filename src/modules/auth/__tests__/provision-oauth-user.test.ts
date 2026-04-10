import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import type { User } from "@supabase/supabase-js";
import type { provisionOAuthUser as ProvisionFn } from "../actions/provision-oauth-user";

// ─── Mocks (vi.hoisted required — factories run before const declarations) ───

const mocks = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockUpdateUserById: vi.fn(),
  mockTransaction: vi.fn(),
  mockTxInsert: vi.fn(),
  mockSet: vi.fn(),
  mockUpdate: vi.fn(),
  mockGetUserById: vi.fn(),
}));

vi.mock("@/shared/lib/supabase/server", () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: { getUser: mocks.mockGetUser },
  }),
  // createAdminClient is NOT async — use mockReturnValue, not mockResolvedValue
  createAdminClient: vi.fn().mockReturnValue({
    auth: { admin: { updateUserById: mocks.mockUpdateUserById } },
  }),
}));

vi.mock("@/shared/db", () => ({
  db: {
    transaction: mocks.mockTransaction,
    update: mocks.mockUpdate,
  },
}));

vi.mock("../queries/get-user-by-id", () => ({
  getUserById: mocks.mockGetUserById,
}));

vi.mock("@/shared/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

// ─── Import under test ────────────────────────────────────────────────────────
// Use beforeAll + dynamic import to ensure mocks are fully registered first

let provisionOAuthUser: typeof ProvisionFn;

beforeAll(async () => {
  const mod = await import("../actions/provision-oauth-user");
  provisionOAuthUser = mod.provisionOAuthUser;
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeUser(overrides: Partial<User["user_metadata"]> = {}): User {
  return {
    id: "user-abc",
    email: "test@example.com",
    user_metadata: {
      full_name: "Test User",
      avatar_url: "https://lh3.googleusercontent.com/a/photo",
      ...overrides,
    },
    app_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
  } as User;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("provisionOAuthUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Set up mock chain defaults for each test
    mocks.mockUpdateUserById.mockResolvedValue({ data: {}, error: null });
    const mockValues = vi.fn().mockResolvedValue(undefined);
    mocks.mockTxInsert.mockReturnValue({ values: mockValues });
    const mockTx = { insert: mocks.mockTxInsert };
    mocks.mockTransaction.mockImplementation(async (fn: (tx: typeof mockTx) => Promise<void>) =>
      fn(mockTx)
    );
    mocks.mockSet.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mocks.mockUpdate.mockReturnValue({ set: mocks.mockSet });
  });

  it("returns unauthenticated error when getUser fails", async () => {
    mocks.mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: "no session" },
    });

    const result = await provisionOAuthUser();

    expect(result).toEqual({ success: false, error: "unauthenticated" });
    expect(mocks.mockTransaction).not.toHaveBeenCalled();
  });

  // MAJ-001: email guard — user.email is typed string | undefined
  it("returns serverError when OAuth user has no email", async () => {
    const userWithoutEmail = makeUser();
    (userWithoutEmail as Partial<User> & { email: undefined }).email = undefined;
    mocks.mockGetUser.mockResolvedValue({ data: { user: userWithoutEmail }, error: null });

    const result = await provisionOAuthUser();

    expect(result).toEqual({ success: false, error: "serverError" });
    expect(mocks.mockTransaction).not.toHaveBeenCalled();
  });

  it("provisions a new user: inserts users row, userRoles row, sets app_metadata", async () => {
    mocks.mockGetUser.mockResolvedValue({ data: { user: makeUser() }, error: null });
    mocks.mockGetUserById.mockResolvedValue(null); // user does not exist yet

    const result = await provisionOAuthUser();

    expect(result).toEqual({ success: true });
    expect(mocks.mockTransaction).toHaveBeenCalledOnce();
    expect(mocks.mockUpdateUserById).toHaveBeenCalledWith("user-abc", {
      app_metadata: { role: "guest" },
    });
  });

  it("returns success for returning user when avatar has not changed", async () => {
    const avatarUrl = "https://lh3.googleusercontent.com/a/photo";
    mocks.mockGetUser.mockResolvedValue({
      data: { user: makeUser({ avatar_url: avatarUrl }) },
      error: null,
    });
    mocks.mockGetUserById.mockResolvedValue({ avatarUrl }); // same URL already in DB

    const result = await provisionOAuthUser();

    expect(result).toEqual({ success: true });
    expect(mocks.mockTransaction).not.toHaveBeenCalled();
    expect(mocks.mockUpdate).not.toHaveBeenCalled();
  });

  it("updates avatar when returning user has a new avatar URL", async () => {
    const oldUrl = "https://lh3.googleusercontent.com/a/old";
    const newUrl = "https://lh3.googleusercontent.com/a/new";
    mocks.mockGetUser.mockResolvedValue({
      data: { user: makeUser({ avatar_url: newUrl }) },
      error: null,
    });
    mocks.mockGetUserById.mockResolvedValue({ avatarUrl: oldUrl });

    const result = await provisionOAuthUser();

    expect(result).toEqual({ success: true });
    expect(mocks.mockUpdate).toHaveBeenCalledOnce();
    expect(mocks.mockSet).toHaveBeenCalledWith(expect.objectContaining({ avatarUrl: newUrl }));
  });

  it("stores null avatar when Google returns an invalid URL", async () => {
    mocks.mockGetUser.mockResolvedValue({
      data: { user: makeUser({ avatar_url: "not-a-valid-url" }) },
      error: null,
    });
    mocks.mockGetUserById.mockResolvedValue(null); // new user

    const result = await provisionOAuthUser();

    expect(result).toEqual({ success: true });
    // First insert call is for users table — check it received avatarUrl: null
    const valuesCall = mocks.mockTxInsert.mock.results[0]?.value.values.mock.calls[0]?.[0];
    expect(valuesCall).toMatchObject({ avatarUrl: null });
  });

  // MAJ-002: DB transaction failure path must be covered
  it("returns serverError when DB transaction throws (e.g. concurrent insert)", async () => {
    mocks.mockGetUser.mockResolvedValue({ data: { user: makeUser() }, error: null });
    mocks.mockGetUserById.mockResolvedValue(null); // new user
    mocks.mockTransaction.mockRejectedValue(new Error("unique constraint violation"));

    const result = await provisionOAuthUser();

    expect(result).toEqual({ success: false, error: "serverError" });
    // updateUserById must NOT be called — no user row was created
    expect(mocks.mockUpdateUserById).not.toHaveBeenCalled();
  });

  // CRIT-002: Role repair path for returning user missing app_metadata.role
  it("repairs missing app_metadata.role for returning user", async () => {
    const avatarUrl = "https://lh3.googleusercontent.com/a/photo";
    // Returning user — exists in DB but role missing from app_metadata
    const userWithoutRole = makeUser({ avatar_url: avatarUrl });
    (userWithoutRole as User & { app_metadata: Record<string, unknown> }).app_metadata = {};
    mocks.mockGetUser.mockResolvedValue({ data: { user: userWithoutRole }, error: null });
    mocks.mockGetUserById.mockResolvedValue({ avatarUrl });

    const result = await provisionOAuthUser();

    expect(result).toEqual({ success: true });
    // Must call updateUserById to repair the missing role
    expect(mocks.mockUpdateUserById).toHaveBeenCalledWith("user-abc", {
      app_metadata: { role: "guest" },
    });
    // Transaction must NOT run — user already exists
    expect(mocks.mockTransaction).not.toHaveBeenCalled();
  });
});
