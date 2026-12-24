import { afterEach, describe, expect, it, vi } from "vitest";
import DesignSystemPage from "@/app/design-system/page";

const notFoundMock = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
);

vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
}));

describe("DesignSystemPage production restriction", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("invokes notFound() when NODE_ENV is production", () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(() => DesignSystemPage()).toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });
});
