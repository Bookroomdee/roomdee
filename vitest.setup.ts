/// <reference types="vitest/globals" />
// server-only throws when imported outside Next.js server context.
// In tests we mock it to a no-op so server action files can be imported.
vi.mock("server-only", () => ({}));
