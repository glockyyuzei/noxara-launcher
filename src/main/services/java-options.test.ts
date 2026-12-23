import { describe, expect, it } from "vitest";
import { mojangJavaOptions } from "./java-options";

// As in Mojang's file for Minecraft 26.3.
const detail = { arguments: { "default-user-jvm": [
  { value: ["-Xms2G", "-Xmx4G", "-XX:+UseCompactObjectHeaders", "-XX:+AlwaysPreTouch", "-XX:+UseStringDeduplication"] },
  { rules: [{ action: "allow", os: { name: "osx" } }, { action: "allow", os: { name: "linux" } }, { action: "allow", os: { name: "windows", versionRange: { min: "10.0.17134" } } }], value: ["-XX:+UseZGC"] },
  { rules: [{ action: "allow", os: { name: "windows", versionRange: { max: "10.0.17134" } } }], value: ["-XX:+UnlockExperimentalVMOptions", "-XX:+UseG1GC", "-XX:G1NewSizePercent=20", "-XX:MaxGCPauseMillis=50"] },
] } };
const win = (release: string) => ({ platform: "win32" as const, arch: "x64", release });

describe("Mojang's Java options", () => {
  it("gives Windows 11 the options of the official launcher, without the memory", () => {
    expect(mojangJavaOptions(detail, [], 4096, win("10.0.26100"))).toEqual(["-XX:+IgnoreUnrecognizedVMOptions", "-XX:+UseCompactObjectHeaders", "-XX:+AlwaysPreTouch", "-XX:+UseStringDeduplication", "-XX:+UseZGC"]);
  });
  it("gives an old Windows the other collector", () => {
    const o = mojangJavaOptions(detail, [], 4096, win("10.0.16299"));
    expect(o).toContain("-XX:+UseG1GC"); expect(o).not.toContain("-XX:+UseZGC");
  });
  it("leaves out ZGC when there is little memory", () => {
    const o = mojangJavaOptions(detail, [], 2048, win("10.0.26100"));
    expect(o).not.toContain("-XX:+UseZGC"); expect(o).toContain("-XX:+UseCompactObjectHeaders");
  });
  it("never works against what the player wrote", () => {
    expect(mojangJavaOptions(detail, ["-XX:+UseG1GC", "-XX:-AlwaysPreTouch"], 8192, win("10.0.26100"))).toEqual(["-XX:+IgnoreUnrecognizedVMOptions", "-XX:+UseCompactObjectHeaders", "-XX:+UseStringDeduplication"]);
  });
  it("only takes options that tune Java, and old versions get none", () => {
    const bad = { arguments: { "default-user-jvm": ["-javaagent:C:/x.jar", "-XX:OnOutOfMemoryError=calc.exe /c", "-cp", "-XX:+UseZGC", 5, null] } };
    expect(mojangJavaOptions(bad, [], 8192, win("10.0.26100"))).toEqual(["-XX:+IgnoreUnrecognizedVMOptions", "-XX:+UseZGC"]);
    expect(mojangJavaOptions({ arguments: { jvm: [] } }, [], 8192)).toEqual([]);
    expect(mojangJavaOptions(null, [], 8192)).toEqual([]);
  });
});
