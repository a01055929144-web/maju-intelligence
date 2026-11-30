import { afterEach, expect, it, vi } from "vitest";
import { mergeOrderRows, startOrderAutoRefresh } from "../lib/order-live-refresh";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("refreshes by 15 seconds, pauses hidden views, resumes once, reports failures and cleans up", async () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const win = Object.assign(new EventTarget(), { setInterval, clearInterval });
  vi.stubGlobal("document", doc); vi.stubGlobal("window", win);
  const load = vi.fn().mockResolvedValue(undefined), error = vi.fn();
  const stop = startOrderAutoRefresh(load, error);
  await vi.advanceTimersByTimeAsync(14999); expect(load).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1); expect(load).toHaveBeenCalledTimes(1);
  doc.visibilityState = "hidden";
  await vi.advanceTimersByTimeAsync(30000); expect(load).toHaveBeenCalledTimes(1);
  doc.visibilityState = "visible";
  doc.dispatchEvent(new Event("visibilitychange"));
  await Promise.resolve(); expect(load).toHaveBeenCalledTimes(2);
  load.mockRejectedValueOnce(new Error("offline"));
  await vi.advanceTimersByTimeAsync(15000); expect(error).toHaveBeenCalledOnce();
  stop();
  win.dispatchEvent(new Event("focus"));
  await vi.advanceTimersByTimeAsync(15000); expect(load).toHaveBeenCalledTimes(3);
});

it("does not overlap slow requests and preserves unchanged row references", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("window", Object.assign(new EventTarget(), { setInterval, clearInterval }));
  const load = vi.fn(() => new Promise<void>(() => undefined));
  const stop = startOrderAutoRefresh(load, vi.fn());
  await vi.advanceTimersByTimeAsync(45000); expect(load).toHaveBeenCalledOnce(); stop();
  const old = [{ id: "same", status: "submitted" }, { id: "changed", status: "submitted" }];
  const next = mergeOrderRows(old, [{ ...old[0] }, { id: "changed", status: "received" }, { id: "new", status: "submitted" }]);
  expect(next[0]).toBe(old[0]); expect(next[1]).not.toBe(old[1]); expect(next[1].status).toBe("received");
  expect(next.map(row => row.id)).toEqual(["same", "changed", "new"]);
});
