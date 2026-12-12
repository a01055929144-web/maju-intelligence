import { describe, expect, it } from "vitest";
import { filterOfflineQueueItems, flushOfflineRequests, upsertOfflineQueueItem, type OfflineQueueItem } from "../lib/offline-queue";

const item = (id: string, idempotencyKey = id): OfflineQueueItem => ({
  createdAt: `2026-12-02T00:00:0${id}.000Z`, id, idempotencyKey, kind: "delivery_completion", payload: { synthetic: true },
});

describe("offline request queue", () => {
  it("keeps one request for an idempotency key and preserves chronological order", () => {
    expect(upsertOfflineQueueItem([item("1", "same"), item("2")], item("3", "same"))).toEqual([item("2"), item("3", "same")]);
  });

  it("removes only successfully transmitted requests", async () => {
    const items = [item("1"), item("2"), item("3")];
    expect(await flushOfflineRequests(items, async (queued) => queued.id !== "2")).toEqual([item("2")]);
  });

  it("keeps a request when transmission throws", async () => {
    const queued = item("1");
    expect(await flushOfflineRequests([queued], async () => { throw new Error("offline"); })).toEqual([queued]);
  });

  it("sends the same idempotency key once when automatic and manual flush overlap", async () => {
    const queued = item("1");
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const sending = new Promise<void>((resolve) => { started = resolve; });
    let calls = 0;
    const send = async () => { calls += 1; started(); await gate; return true; };

    const automatic = flushOfflineRequests([queued], send);
    await sending;
    const manual = await flushOfflineRequests([queued], send);
    release();

    expect(manual).toEqual([queued]);
    expect(await automatic).toEqual([]);
    expect(calls).toBe(1);
  });

  it("counts only the queue kind owned by the current screen", () => {
    const fieldRecord = { ...item("2"), kind: "field_record" as const };
    expect(filterOfflineQueueItems([item("1"), fieldRecord], "delivery_completion")).toEqual([item("1")]);
  });

  it("keeps another company's delivery requests out of the current queue", () => {
    const first = { ...item("1"), payload: { companyId: "company-a" } };
    const second = { ...item("2"), payload: { companyId: "company-b" } };
    expect(filterOfflineQueueItems([first, second], "delivery_completion", (queued) => queued.payload.companyId === "company-a")).toEqual([first]);
  });
});
