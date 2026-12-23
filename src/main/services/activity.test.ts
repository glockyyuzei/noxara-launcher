import { afterEach, describe, expect, it } from "vitest";
import { clearCompletedActivities, failActivity, listActivities, retryActivity, startActivity, succeedActivity, cancelActivity } from "./activity";
import { registerDownload, unregisterDownload } from "./download-control";

afterEach(() => { unregisterDownload("audit-retry"); clearCompletedActivities(); });
describe("activity terminal state", () => {
  it("keeps a successful retried operation completed and present exactly once", async () => {
    startActivity("audit-retry", { type: "mod", title: "Test" });
    failActivity("audit-retry", "network");
    registerDownload("audit-retry", { kind: "mod", run: async () => {
      startActivity("audit-retry", { type: "mod", title: "Test" });
      succeedActivity("audit-retry");
    } });
    await retryActivity("audit-retry");
    const records = listActivities().activities.filter((a) => a.id === "audit-retry");
    expect(records).toHaveLength(1);
    expect(records[0].status).toBe("completed");
  });
  it("does not change cancelled to failed when a late rejection arrives", () => {
    startActivity("audit-retry", { type: "mod", title: "Test" });
    cancelActivity("audit-retry");
    failActivity("audit-retry", "fetch aborted");
    expect(listActivities().activities.find((a) => a.id === "audit-retry")?.status).toBe("cancelled");
  });
});
