import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  call: vi.fn(), detect: vi.fn(), ensure: vi.fn(), probe: vi.fn(),
  client: vi.fn(async (): Promise<unknown> => null), session: vi.fn(), skin: vi.fn(), files: vi.fn(),
  active: { id: "alice", kind: "offline" },
  instance: { id: "instance", name: "Test", minecraft_version: "1.21.4", loader: "vanilla",
    loader_version: null, instance_dir: "test-instance", java_path: null as string | null,
    min_ram_mb: 512, max_ram_mb: 2048, jvm_args: "", game_args: "" },
  settings: { autoDetectJava: true, defaultJavaPath: "", launchWidth: 854, launchHeight: 480 },
}));
vi.mock("./core-bridge", () => ({ coreBridge: Object.assign(new EventEmitter(), { call: state.call }) }));
vi.mock("./database", () => ({ getDb: () => ({ prepare: () => ({ get: () => state.instance, run: vi.fn() }) }) }));
vi.mock("./accounts", () => ({ getActiveAccount: () => state.active, resolveMinecraftSession: state.session }));
vi.mock("./skins", () => ({ carrySkinIntoInstance: state.skin }));
vi.mock("./running-games", () => ({ earlierGames: () => [], stopEarlierGame: async () => false }));
vi.mock("./settings", () => ({ getSettings: () => state.settings }));
vi.mock("./java", () => ({ detectJava: state.detect, ensureJavaRuntime: state.ensure, testJavaPath: state.probe }));
vi.mock("./game-files", () => ({ ensureVersionAssetsAndLibraries: state.files }));
vi.mock("./fabric", () => ({ getFabricVersionDetail: vi.fn() }));
vi.mock("./client", () => ({ prepareClient: state.client, clientOutput: vi.fn(), clientExit: vi.fn(() => false) }));
vi.mock("./quilt", () => ({ getQuiltVersionDetail: vi.fn() }));
vi.mock("./forge", () => ({ installForge: vi.fn() }));
vi.mock("./neoforge", () => ({ installNeoForge: vi.fn() }));
vi.mock("./instances", () => ({ listInstances: () => [state.instance] }));
vi.mock("./presence", async (importOriginal) => ({
  ...await importOriginal<typeof import("./presence")>(),
  presence: { onLaunchStart: vi.fn(), onLaunchFailed: vi.fn(), onGameStarted: vi.fn(), onGameExited: vi.fn(),
    onServerTried: vi.fn(), onPlace: vi.fn(), onServerDisconnected: vi.fn() },
}));
vi.mock("./logger", () => ({ logger: { debug: vi.fn(), warn: vi.fn() } }));
vi.mock("node:fs", () => ({ default: { existsSync: (file: string) => file !== "missing-java" } }));

import { coreBridge } from "./core-bridge";
import { launchInstance, killInstance, takeUserStopped } from "./launch";
import { presence } from "./presence";
import { getFabricVersionDetail } from "./fabric";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const exit = () => coreBridge.emit("game.exit", { instanceId: "instance", code: 1, crashed: true });
const launched = () => state.call.mock.calls.filter(([method]) => method === "launch.start");

describe("game output presence", () => {
  it("does not publish a connection attempt as an established multiplayer session", () => {
    coreBridge.emit("game.output", { instanceId: "instance", stream: "stdout",
      line: "[12:00:00] [Render thread/INFO]: Connecting to example.org, 25565" });
    expect(presence.onPlace).not.toHaveBeenCalled();
    expect(presence.onServerTried).toHaveBeenCalledWith("instance", "example.org");
  });

  it("believes the game about the place, but not a chat message", () => {
    vi.mocked(presence.onPlace).mockClear(); vi.mocked(presence.onServerTried).mockClear();
    const say = (line: string) => coreBridge.emit("game.output", { instanceId: "instance", stream: "stdout", line });
    say("[12:00:00] [Render thread/INFO]: [CHAT] <Steve> @noxara at server"); say("[12:00:00] [Render thread/INFO]: [CHAT] Connecting to bad.example.com");
    expect(presence.onPlace).not.toHaveBeenCalled(); expect(presence.onServerTried).not.toHaveBeenCalled();
    say("[12:00:00] [Render thread/INFO]: [STDOUT]: @noxara at world");
    expect(presence.onPlace).toHaveBeenCalledWith("instance", { place: "world" });
  });

  it("continues clearing server presence on disconnect", () => {
    coreBridge.emit("game.output", { instanceId: "instance", stream: "stdout",
      line: "[12:00:00] [Render thread/INFO]: Disconnected from server" });
    expect(presence.onServerDisconnected).toHaveBeenCalledWith("instance");
  });
});

beforeEach(() => {
  exit();
  takeUserStopped("instance");
  vi.clearAllMocks();
  state.active = { id: "alice", kind: "offline" };
  state.instance.java_path = null;
  state.settings.autoDetectJava = true;
  state.settings.defaultJavaPath = "";
  state.detect.mockResolvedValue([{ path: "java21", majorVersion: 21 }]);
  state.ensure.mockResolvedValue("managed-java21");
  state.probe.mockResolvedValue(null);
  state.session.mockImplementation(async (id: string) => ({ username: id, uuid: id, accessToken: "", userType: "legacy" }));
  state.skin.mockReturnValue({ ok: true });
  state.files.mockResolvedValue({ clientJarPath: "client.jar", librariesDirPath: "libraries", assetsDirPath: "assets" });
  state.call.mockImplementation(async (method: string) => {
    if (method === "mojang.getVersionManifest") return { versions: [{ id: "1.21.4" }] };
    if (method === "mojang.getVersionDetail") return { detail: { javaVersion: { component: "java-runtime-delta" } }, recommendedJavaMajor: 21 };
    if (method === "launch.start") return { started: true };
    if (method === "launch.stop") return { stopped: true };
    throw new Error(`Unexpected RPC ${method}`);
  });
});

describe("Java selection", () => {
  it.each(["instance", "default"])("rejects a missing explicit %s runtime instead of silently substituting", async (source) => {
    if (source === "instance") state.instance.java_path = "missing-java";
    else {
      state.settings.autoDetectJava = false;
      state.settings.defaultJavaPath = "missing-java";
    }
    await expect(launchInstance("instance")).rejects.toThrow(/Java.*missing-java.*settings/i);
    expect(launched()).toHaveLength(0);
  });

  it("rejects an explicit file that is not a working Java executable", async () => {
    state.instance.java_path = "not-java.exe";
    await expect(launchInstance("instance")).rejects.toThrow(/Java.*not-java.exe.*settings/i);
    expect(launched()).toHaveLength(0);
  });

  it("honors a working explicit runtime override", async () => {
    state.instance.java_path = "custom-java";
    state.probe.mockResolvedValue({ path: "custom-java", majorVersion: 25 });
    await launchInstance("instance");
    expect(launched()[0][1].instance.java_path).toBe("custom-java");
  });

  it("installs the requested major rather than selecting an arbitrary newer JVM", async () => {
    state.detect.mockResolvedValue([{ path: "java25", majorVersion: 25 }]);
    await launchInstance("instance");
    expect(launched()[0][1].instance.java_path).toBe("managed-java21");
    expect(state.ensure).toHaveBeenCalledWith("java-runtime-delta", 21, expect.any(String));
  });
});

describe("launch account", () => {
  it("uses the account selected when Play was clicked despite switching during downloads", async () => {
    const files = deferred<{ clientJarPath: string; librariesDirPath: string; assetsDirPath: string }>();
    state.files.mockReturnValueOnce(files.promise);
    const launch = launchInstance("instance");
    await vi.waitFor(() => expect(state.files).toHaveBeenCalled());
    state.active = { id: "bob", kind: "offline" };
    files.resolve({ clientJarPath: "client.jar", librariesDirPath: "libraries", assetsDirPath: "assets" });
    await launch;
    expect(launched()[0][1].account.username).toBe("alice");
    expect(state.skin).toHaveBeenCalledWith("alice", "test-instance");
  });

  it("carries the launching account's skin if the active account changes during authentication", async () => {
    const session = deferred<{ username: string; uuid: string; accessToken: string; userType: string }>();
    state.session.mockReturnValueOnce(session.promise);
    const launch = launchInstance("instance");
    await vi.waitFor(() => expect(state.session).toHaveBeenCalled());
    state.active = { id: "bob", kind: "offline" };
    session.resolve({ username: "alice", uuid: "alice", accessToken: "", userType: "legacy" });
    await launch;
    expect(launched()[0][1].account.username).toBe("alice");
    expect(state.skin).toHaveBeenCalledWith("alice", "test-instance");
  });
});

describe("duplicate launches", () => {
  it("rejects a second launch while preparation is in flight", async () => {
    const files = deferred<{ clientJarPath: string; librariesDirPath: string; assetsDirPath: string }>();
    state.files.mockReturnValueOnce(files.promise);
    const first = launchInstance("instance");
    await vi.waitFor(() => expect(state.files).toHaveBeenCalled());
    const secondError = await launchInstance("instance").then(() => null, (error) => error);
    files.resolve({ clientJarPath: "client.jar", librariesDirPath: "libraries", assetsDirPath: "assets" });
    await first;
    expect(secondError).toBeInstanceOf(Error);
    expect(launched()).toHaveLength(1);
  });

  it.each(["accepted", "started"])("rejects duplicates after the core has %s the launch, then allows relaunch after exit", async (phase) => {
    await launchInstance("instance");
    if (phase === "started") coreBridge.emit("game.started", { instanceId: "instance" });
    const secondError = await launchInstance("instance").then(() => null, (error) => error);
    expect(secondError).toBeInstanceOf(Error);
    expect(launched()).toHaveLength(1);
    exit();
    await expect(launchInstance("instance")).resolves.toEqual({ started: true });
    expect(launched()).toHaveLength(2);
  });

  it("allows retry after a failed preparation", async () => {
    state.files.mockRejectedValueOnce(new Error("download failed"));
    await expect(launchInstance("instance")).rejects.toThrow("download failed");
    await expect(launchInstance("instance")).resolves.toEqual({ started: true });
  });
});

describe("intentional stops", () => {
  it("marks an exit arriving before the stop RPC response as intentional without leaving a stale marker", async () => {
    let intentional = false;
    state.call.mockImplementationOnce(async () => {
      exit();
      intentional = takeUserStopped("instance");
      return { stopped: true };
    });
    await killInstance("instance");
    expect(intentional).toBe(true);
    expect(takeUserStopped("instance")).toBe(false);
  });

  it("clears stop intent when the core reports that no process was stopped", async () => {
    state.call.mockResolvedValueOnce({ stopped: false });
    await killInstance("instance");
    expect(takeUserStopped("instance")).toBe(false);
  });

  it("clears stop intent when stopping fails", async () => {
    state.call.mockRejectedValueOnce(new Error("stop failed"));
    await expect(killInstance("instance")).rejects.toThrow("stop failed");
    expect(takeUserStopped("instance")).toBe(false);
  });
});

describe("unknown launch outcome", () => {
  it("blocks retry after a start timeout and recovers through late started/exit events", async () => {
    const dispatch = state.call.getMockImplementation()!;
    state.call.mockImplementation((method: string, ...args: unknown[]) => {
      if (method === "launch.start") return Promise.reject(Object.assign(new Error("timed out"), { code: "timeout" }));
      return dispatch(method, ...args);
    });
    await expect(launchInstance("instance")).rejects.toMatchObject({ code: "timeout" });
    const retryError = await launchInstance("instance").then(() => null, (error) => error);
    expect(retryError).toBeInstanceOf(Error);
    expect(launched()).toHaveLength(1);
    expect(presence.onLaunchFailed).not.toHaveBeenCalled();

    coreBridge.emit("game.started", { instanceId: "instance" });
    await expect(launchInstance("instance")).rejects.toThrow(/already/i);
    expect(presence.onLaunchFailed).not.toHaveBeenCalled();
    exit();
    state.call.mockImplementation(dispatch);
    await expect(launchInstance("instance")).resolves.toEqual({ started: true });
  });

  it("allows retry after a preparation timeout", async () => {
    state.files.mockRejectedValueOnce(Object.assign(new Error("download timeout"), { code: "timeout" }));
    await expect(launchInstance("instance")).rejects.toThrow("download timeout");
    expect(presence.onLaunchFailed).toHaveBeenCalledWith("instance");
    await expect(launchInstance("instance")).resolves.toEqual({ started: true });
  });

  it("releases an unknown launch when it exits without ever reporting started", async () => {
    const dispatch = state.call.getMockImplementation()!;
    state.call.mockImplementation((method: string, ...args: unknown[]) => {
      if (method === "launch.start") return Promise.reject(Object.assign(new Error("timed out"), { code: "timeout" }));
      return dispatch(method, ...args);
    });
    await expect(launchInstance("instance")).rejects.toMatchObject({ code: "timeout" });
    expect(presence.onLaunchFailed).not.toHaveBeenCalled();
    exit();
    state.call.mockImplementation(dispatch);
    await expect(launchInstance("instance")).resolves.toEqual({ started: true });
  });
});

describe("Noxara in the game", () => {
  it("starts exactly as before when Noxara stays out", async () => {
    state.client.mockResolvedValueOnce(null);
    await launchInstance("instance");
    const [, sent] = launched()[0] as [string, { instance: { extra_jvm_args: string[] } }];
    expect(sent.instance.extra_jvm_args).toEqual([]);
    expect(getFabricVersionDetail).not.toHaveBeenCalled();
  });

  it("gives a Vanilla instance Fabric for one start and adds the client after the player's own options", async () => {
    state.instance.jvm_args = "-Xss2M";
    vi.mocked(getFabricVersionDetail).mockResolvedValueOnce({ detail: { id: "fabric" }, recommendedJavaMajor: 25 });
    state.client.mockResolvedValueOnce({ mode: "client", fabric: "0.20.1", jvmArgs: ["-Dfabric.addMods=C:\\Users\\Some One\\noxara.jar", "-Dnoxara.mode=client"] });
    await launchInstance("instance");
    const [, sent] = launched()[0] as [string, { instance: { extra_jvm_args: string[] }; versionDetail: { id: string } }];
    expect(getFabricVersionDetail).toHaveBeenCalledWith("1.21.4", "0.20.1");
    expect(sent.versionDetail.id).toBe("fabric");
    // A path with a space stays one option.
    expect(sent.instance.extra_jvm_args).toEqual(["-Xss2M", "-Dfabric.addMods=C:\\Users\\Some One\\noxara.jar", "-Dnoxara.mode=client"]);
    state.instance.jvm_args = "";
  });

  it("still starts without the menus when Fabric can't be fetched, but says so for Noxara Client", async () => {
    const row = state.instance as { launch_mode?: string };
    vi.mocked(getFabricVersionDetail).mockRejectedValueOnce(new Error("No internet"));
    state.client.mockResolvedValueOnce({ mode: "standard", fabric: "0.20.1", jvmArgs: ["-Dnoxara.mode=look"] });
    await launchInstance("instance");
    const [, sent] = launched()[0] as [string, { instance: { extra_jvm_args: string[] }; versionDetail: { id?: string } }];
    expect(sent.instance.extra_jvm_args).toEqual([]);
    expect(sent.versionDetail.id).toBeUndefined();

    exit(); row.launch_mode = "client";
    vi.mocked(getFabricVersionDetail).mockRejectedValueOnce(new Error("No internet"));
    state.client.mockResolvedValueOnce({ mode: "client", fabric: "0.20.1", jvmArgs: [] });
    await expect(launchInstance("instance")).rejects.toThrow("No internet");
    expect(launched()).toHaveLength(1);
    delete row.launch_mode;
  });
});
