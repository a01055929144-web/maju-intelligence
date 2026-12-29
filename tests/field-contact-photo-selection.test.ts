import { afterEach, beforeEach, expect, it, vi } from "vitest";

const shrinkPhoto = vi.hoisted(() => vi.fn<(file: File) => Promise<File>>());
vi.mock("@/lib/field-records/client", () => ({ shrinkPhoto }));

import { prepareContactPhoto } from "@/app/mobile/field/contact-entry-panel";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const photo = { name: "synthetic.jpg" } as File;

beforeEach(() => {
  shrinkPhoto.mockReset();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-28T03:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("starts location and records selection time before shrinking finishes", async () => {
  const shrinking = deferred<File>();
  let locationSuccess!: PositionCallback;
  const order: string[] = [];
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (success: PositionCallback) => { order.push("location"); locationSuccess = success; } } });
  shrinkPhoto.mockImplementation(() => { order.push("shrink"); return shrinking.promise; });

  const result = prepareContactPhoto(photo, () => true);
  expect(order).toEqual(["location", "shrink"]);
  vi.setSystemTime(new Date("2026-12-28T04:00:00.000Z"));
  locationSuccess({ coords: { latitude: 37, longitude: 127, accuracy: 8 } } as GeolocationPosition);
  shrinking.resolve(photo);
  await expect(result).resolves.toEqual({ photo, capturedAt: "2026-12-28T03:00:00.000Z", position: { lat: 37, lng: 127, accuracyMeters: 8 } });
});

it("ignores an old photo whose GPS responds after a newer selection", async () => {
  const callbacks: PositionCallback[] = [];
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (success: PositionCallback) => { callbacks.push(success); } } });
  shrinkPhoto.mockResolvedValue(photo);
  let selection = 1;
  const old = prepareContactPhoto(photo, () => selection === 1);
  await Promise.resolve();
  selection = 2;
  const current = prepareContactPhoto(photo, () => selection === 2);
  callbacks[1]({ coords: { latitude: 38, longitude: 128, accuracy: 5 } } as GeolocationPosition);
  await expect(current).resolves.toMatchObject({ position: { lat: 38, lng: 128 } });
  callbacks[0]({ coords: { latitude: 37, longitude: 127, accuracy: 5 } } as GeolocationPosition);
  await expect(old).resolves.toBeNull();
});

it("keeps photo preparation usable when location is denied or unavailable", async () => {
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (_success: PositionCallback, failure: PositionErrorCallback) => failure({} as GeolocationPositionError) } });
  shrinkPhoto.mockResolvedValue(photo);
  await expect(prepareContactPhoto(photo, () => true)).resolves.toMatchObject({ photo, position: null });
  vi.stubGlobal("navigator", {});
  await expect(prepareContactPhoto(photo, () => true)).resolves.toMatchObject({ photo, position: null });
});

it("does not return a photo when image preparation fails", async () => {
  vi.stubGlobal("navigator", {});
  shrinkPhoto.mockRejectedValue(new Error("사진 준비 실패"));
  await expect(prepareContactPhoto(photo, () => true)).rejects.toThrow("사진 준비 실패");
});
