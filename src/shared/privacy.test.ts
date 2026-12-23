import { describe, expect, it } from "vitest";
import { discordServerLabel, redactLogText, rememberServerAddress } from "./privacy";

describe("Discord server display policy", () => {
  it.each([
    ["example.com:25565", "Playing on example.com"],
    ["play.example.com", "Playing on play.example.com"],
    ["PLAY.Example.COM", "Playing on play.example.com"],
    ["minecraft://PLAY.Example.COM:25565/some/path?q=value", "Playing on play.example.com"],
    ["203.0.113.1:25565", "Playing multiplayer"],
    ["192.168.1.12", "Playing multiplayer"],
    ["10.1.2.3", "Playing multiplayer"],
    ["172.31.0.5", "Playing multiplayer"],
    ["127.0.0.1", "Playing multiplayer"],
    ["[2001:db8::1]:25565", "Playing multiplayer"],
    ["2001:db8::1", "Playing multiplayer"],
    ["::ffff:192.168.1.1", "Playing multiplayer"],
    ["localhost:25565", "Playing multiplayer"],
    ["LOCALHOST.", "Playing multiplayer"],
    ["foo.localhost", "Playing multiplayer"],
    ["2130706433", "Playing multiplayer"],
    ["0x7f000001", "Playing multiplayer"],
    ["192.168.0.1.nip.io", "Playing multiplayer"],
    ["", "Playing multiplayer"],
    ["bad host!", "Playing multiplayer"],
    ["example.com:99999", "Playing multiplayer"],
    ["user:password@example.com", "Playing multiplayer"],
    ["https://example.com\\@127.0.0.1", "Playing multiplayer"],
    ["/example.com", "Playing multiplayer"],
  ])("%s → %s", (input, expected) => expect(discordServerLabel(input)).toBe(expected));

  it("hides even a valid domain when requested", () => {
    expect(discordServerLabel("play.example.com", "hide")).toBe("Playing multiplayer");
    expect(discordServerLabel("play.example.com", "disabled")).toBe("Playing multiplayer");
  });
});

describe("launcher log privacy", () => {
  it("removes IPs, server connection lines, user paths and token-shaped secrets", () => {
    const text = redactLogText("Connecting to 192.168.1.2, 25565\nC:\\Users\\Alice\\game\\logs\n/home/alice/game\n[2001:db8::1]:25565\nAuthorization: Bearer abc.def.ghi");
    for (const privateValue of ["192.168.1.2", "Alice", "/home/alice", "2001:db8::1", "abc.def.ghi"]) expect(text).not.toContain(privateValue);
  });
  it("removes known server domains from arbitrary messages without hiding Java class names", () => {
    rememberServerAddress("PLAY.EXAMPLE.COM:25565");
    expect(redactLogText("Disconnected: play.example.com")).not.toContain("play.example.com");
    expect(redactLogText("java.lang.OutOfMemoryError: heap space")).toBe("java.lang.OutOfMemoryError: heap space");
  });
  it("keeps messages for the user readable", () => {
    expect(redactLogText("Offline username must be 3-16 characters")).toBe("Offline username must be 3-16 characters");
    expect(redactLogText("request failed for url (https://example.com/a)")).toBe("request failed for url ([URL]");
    expect(redactLogText("Username: Steve")).toBe("[username redacted]");
  });
});
