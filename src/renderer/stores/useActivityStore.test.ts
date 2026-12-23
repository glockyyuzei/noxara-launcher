import { describe, expect, it } from "vitest";
import { useActivityStore } from "./useActivityStore";
import type { ActivityRecord } from "@shared/types/ipc";

describe("backend download telemetry", () => {
  it("preserves known backend speed and ETA on the first progress event", () => {
    const activity: ActivityRecord = {
      id: "backend-speed", type: "mod", title: "Download", status: "downloading",
      progress: { currentBytes: 560, totalBytes: 1000, speedBytesPerSec: 100, etaSeconds: 5 },
      cancellable: true, retryable: false, createdAt: 1, updatedAt: 1,
    };
    useActivityStore.setState({ activities: [], recentIds: new Set() });
    useActivityStore.getState().applyUpdate({ activity, terminal: false });
    expect(useActivityStore.getState().activities[0].progress).toMatchObject({
      speedBytesPerSec: 100, etaSeconds: 5,
    });
  });
});
