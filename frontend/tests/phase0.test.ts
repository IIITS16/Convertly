import { describe, expect, it } from "vitest";
import pkg from "../package.json";

describe("FileForge frontend package contract", () => {
  it("pins compatible TypeScript and ESLint versions for Next.js 16", () => {
    expect(pkg.dependencies.next).toBe("16.5.1");
    expect(pkg.devDependencies.typescript).toMatch(/^5\./);
    expect(pkg.devDependencies.eslint).toMatch(/^9\./);
  });
});
