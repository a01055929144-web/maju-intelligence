import type { Page } from "@playwright/test";

export async function installKakaoMapStub(page: Page) {
  await page.addInitScript(() => {
    const listeners = new WeakMap<object, Map<string, Set<() => void>>>();
    const maps: FakeMap[] = [];
    const fire = (target: object, name: string) => listeners.get(target)?.get(name)?.forEach((listener) => listener());

    class LatLng {
      constructor(private lat: number, private lng: number) {}
      getLat() { return this.lat; }
      getLng() { return this.lng; }
    }
    class LatLngBounds {
      private south = 90; private west = 180; private north = -90; private east = -180;
      extend(point: LatLng) {
        this.south = Math.min(this.south, point.getLat()); this.north = Math.max(this.north, point.getLat());
        this.west = Math.min(this.west, point.getLng()); this.east = Math.max(this.east, point.getLng());
      }
      getSouthWest() { return new LatLng(this.south, this.west); }
      getNorthEast() { return new LatLng(this.north, this.east); }
    }
    class FakeMap {
      private bounds = new LatLngBounds();
      private center: LatLng;
      private level: number;
      constructor(readonly element: HTMLElement, options: { center: LatLng; level: number }) {
        this.center = options.center; this.level = options.level; maps.push(this);
        this.bounds.extend(new LatLng(37.4, 126.8)); this.bounds.extend(new LatLng(37.9, 127.4));
        setTimeout(() => fire(this, "idle"), 0);
      }
      getBounds() { return this.bounds; }
      getCenter() { return this.center; }
      getLevel() { return this.level; }
      relayout() {}
      setBounds(bounds: LatLngBounds) { this.bounds = bounds; }
      setCenter(center: LatLng) { this.center = center; }
      setLevel(level: number) { this.level = level; fire(this, "zoom_changed"); }
    }
    class CustomOverlay {
      private map: FakeMap | null;
      constructor(private options: { content: HTMLElement; map?: FakeMap; position: LatLng; zIndex?: number }) {
        this.map = options.map || null;
        options.content.dataset.mapFixture = String(options.position.getLat());
        if (this.map) this.map.element.appendChild(options.content);
      }
      setContent(content: HTMLElement) { this.options.content.replaceWith(content); this.options.content = content; }
      setMap(map: FakeMap | null) { this.map = map; if (map) map.element.appendChild(this.options.content); else this.options.content.remove(); }
      setPosition(position: LatLng) { this.options.position = position; }
      setZIndex(zIndex: number) { this.options.zIndex = zIndex; }
    }
    class Geocoder {
      addressSearch(address: string, callback: (result: unknown[], status: string) => void) {
        if (address.includes("주소해석")) callback([{ x: "127.003", y: "37.503" }], "OK");
        else if (address.includes("미정")) callback([], "ZERO_RESULT");
        else callback([{ x: "126.91", y: "37.45" }], "OK");
      }
    }

    (window as unknown as { kakao: unknown; __setKakaoBounds: (bounds: [number, number, number, number]) => void }).kakao = {
      maps: {
        CustomOverlay, LatLng, LatLngBounds, Map: FakeMap,
        event: {
          addListener(target: object, name: string, listener: () => void) {
            const targetListeners = listeners.get(target) || new Map<string, Set<() => void>>();
            const named = targetListeners.get(name) || new Set<() => void>(); named.add(listener);
            targetListeners.set(name, named); listeners.set(target, targetListeners);
          },
          preventMap() {},
          removeListener(target: object, name: string, listener: () => void) { listeners.get(target)?.get(name)?.delete(listener); }
        },
        load(callback: () => void) { callback(); },
        services: { Geocoder, Status: { OK: "OK" } }
      }
    };
    (window as unknown as { __setKakaoBounds: (bounds: [number, number, number, number]) => void }).__setKakaoBounds = ([south, west, north, east]) => {
      const map = maps.at(-1); if (!map) throw new Error("map stub is not ready");
      const bounds = new LatLngBounds(); bounds.extend(new LatLng(south, west)); bounds.extend(new LatLng(north, east));
      map.setBounds(bounds); fire(map, "idle");
    };
  });
}
