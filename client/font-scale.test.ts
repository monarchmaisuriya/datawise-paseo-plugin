import { describe, expect, it } from "vitest";
import { fontSize } from "./font-scale";

const paseo = { code: 12, content: 15, sm: 12, base: 14, lg: 16, xl: 18, "2xl": 20, "3xl": 22, "4xl": 26 };

describe("font scale", () => {
  it("keeps the original size when the app sends no sizes", () => {
    expect(fontSize({}, "base", 13)).toBe(13);
  });

  it("keeps the original size at Paseo's default sizes", () => {
    expect(fontSize({ fontSize: paseo }, "base", 13)).toBe(13);
    expect(fontSize({ fontSize: paseo }, "lg", 15)).toBe(15);
  });

  it("moves in proportion to Paseo's size for the same role", () => {
    const larger = { ...paseo, sm: 15, base: 17, code: 15 };
    expect(fontSize({ fontSize: larger }, "sm", 11)).toBe(14);
    expect(fontSize({ fontSize: larger }, "base", 13)).toBe(16);
    expect(fontSize({ fontSize: larger }, "code", 14)).toBe(18);
  });
});
