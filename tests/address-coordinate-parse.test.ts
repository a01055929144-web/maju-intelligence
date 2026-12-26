import { describe, expect, it } from "vitest";
import { parseGeoPointFromText } from "../lib/tmap";

describe("12/27 주소 속 숫자를 좌표로 읽지 않는다", () => {
  it.each([
    "서울특별시 서대문구 신촌로9길 12, 1층 좌측호 (창천동)",
    "서울특별시 송파구 백제고분로50길 11, 103호 (방이동)",
    "서울특별시 성동구 서울숲2길 19-8, 1층 (성수동1가)",
    "경기도 이천시 모가면 진상미로1163번길 151, 1층"
  ])("주소 %s → 좌표 없음(지오코딩으로 넘김)", (address) => {
    expect(parseGeoPointFromText(address)).toBeNull();
  });
  it("글 전체가 한국 안 좌표 한 쌍이면 읽는다(위도·경도 순서가 바뀌어도)", () => {
    expect(parseGeoPointFromText("37.5665, 126.9780")).toEqual({ lat: 37.5665, lng: 126.978 });
    expect(parseGeoPointFromText("(126.9780, 37.5665)")).toEqual({ lat: 37.5665, lng: 126.978 });
  });
  it("한국 밖 좌표 한 쌍은 버린다", () => {
    expect(parseGeoPointFromText("12.0, 1.0")).toBeNull();
    expect(parseGeoPointFromText("40.7128, -74.0060")).toBeNull();
  });
});
