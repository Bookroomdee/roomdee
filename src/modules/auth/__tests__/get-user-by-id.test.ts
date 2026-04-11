import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.hoisted() runs before vi.mock() factories — required for variables used in factories.
// Without this, const declarations are in the temporal dead zone when vi.mock hoists its call.
const { mockLimit, mockSelect } = vi.hoisted(() => {
  const mockLimit = vi.fn();
  const mockWhere = vi.fn(() => ({ limit: mockLimit }));
  const mockFrom = vi.fn(() => ({ where: mockWhere }));
  const mockSelect = vi.fn(() => ({ from: mockFrom }));
  return { mockLimit, mockSelect };
});

vi.mock("@/shared/db", () => ({
  db: { select: mockSelect },
}));

import { getUserById } from "../queries/get-user-by-id";

describe("getUserById", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when user does not exist", async () => {
    // Drizzle .select({ avatarUrl: users.avatarUrl }) returns camelCase keys
    mockLimit.mockResolvedValue([]);
    const result = await getUserById("non-existent-id");
    expect(result).toBeNull();
  });

  it("returns avatarUrl when user exists with an avatar", async () => {
    mockLimit.mockResolvedValue([{ avatarUrl: "https://example.com/avatar.jpg" }]);
    const result = await getUserById("user-123");
    expect(result).toEqual({ avatarUrl: "https://example.com/avatar.jpg" });
  });

  it("returns avatarUrl as null when user exists but has no avatar", async () => {
    mockLimit.mockResolvedValue([{ avatarUrl: null }]);
    const result = await getUserById("user-456");
    expect(result).toEqual({ avatarUrl: null });
  });
});
