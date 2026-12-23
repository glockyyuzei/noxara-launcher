import { describe, expect, it } from "vitest";
import { javaForMinecraft } from "./javaNeeds";

describe("javaForMinecraft", () => {
  it("knows the version for each release", () => {
    const cases: Array<[string, number | null]> = [
      ["1.8.9", 8], ["1.16.5", 8], ["1.17.1", 16], ["1.18", 17], ["1.20.1", 17], ["1.20.4", 17],
      ["1.20.5", 21], ["1.21", 21], ["1.21.11", 21], ["26.1", 25], ["24w14a", null], ["1.21-pre1", null], ["", null],
    ];
    for (const [version, java] of cases) expect(javaForMinecraft(version), version).toBe(java);
  });
});
