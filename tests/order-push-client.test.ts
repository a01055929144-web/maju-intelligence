import { afterEach, expect, it, vi } from "vitest";
import { enableOrderPushSubscription, matchesOrderPushKey, readOrderPushKey, syncOrderAppBadge } from "@/lib/order-push-client";

const key = readOrderPushKey(Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString("base64url"));
const otherKey = key.slice();
otherKey[64] = 1;

function makeSubscription(name: string, applicationServerKey: ArrayBuffer) {
  const endpoint = `https://fcm.googleapis.com/${name}`;
  return {
    endpoint, expirationTime: null, options: { applicationServerKey, userVisibleOnly: true },
    unsubscribe: vi.fn().mockResolvedValue(true), getKey: () => null, toJSON: () => ({ endpoint }),
  } satisfies PushSubscription;
}

afterEach(() => vi.unstubAllGlobals());

it.each(["Android", "iPhone", "Windows"])("uses the platform badge API outside Android (%s)", async userAgent => {
  const setAppBadge = vi.fn(), clearAppBadge = vi.fn();
  vi.stubGlobal("navigator", { userAgent, setAppBadge, clearAppBadge });
  await syncOrderAppBadge(2);
  await syncOrderAppBadge(0);
  expect(setAppBadge.mock.calls).toEqual(userAgent === "Android" ? [] : [[2]]);
  expect(clearAppBadge.mock.calls).toEqual(userAgent === "Android" ? [] : [[]]);
});

it("removes an old key subscription before subscribing and saving with the current key", async () => {
  const old = makeSubscription("synthetic-old", otherKey.buffer);
  const fresh = makeSubscription("synthetic-new", key.buffer);
  const subscribe = vi.fn().mockResolvedValue(fresh);
  const fetchMock = vi.fn().mockImplementation(async () => Response.json({ enabled: true }));
  vi.stubGlobal("fetch", fetchMock);

  expect(matchesOrderPushKey(old, key)).toBe(false);
  await enableOrderPushSubscription({ subscribe }, old, key);

  expect(old.unsubscribe).toHaveBeenCalledExactlyOnceWith();
  expect(subscribe).toHaveBeenCalledExactlyOnceWith({ userVisibleOnly: true, applicationServerKey: key });
  expect(old.unsubscribe.mock.invocationCallOrder[0]).toBeLessThan(subscribe.mock.invocationCallOrder[0]);
  expect(fetchMock.mock.calls.map(([, options]) => [options.method, JSON.parse(options.body).endpoint])).toEqual([
    ["DELETE", old.endpoint], ["POST", fresh.endpoint],
  ]);
});

it("reuses a matching browser subscription when the server registration is missing", async () => {
  const current = makeSubscription("synthetic-current", key.buffer.slice(0));
  const subscribe = vi.fn();
  const fetchMock = vi.fn().mockImplementation(async () => Response.json({ enabled: true }));
  vi.stubGlobal("fetch", fetchMock);

  await enableOrderPushSubscription({ subscribe }, current, key);

  expect(current.unsubscribe).not.toHaveBeenCalled();
  expect(subscribe).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/customer/order-push", expect.objectContaining({ method: "POST" }));
});
