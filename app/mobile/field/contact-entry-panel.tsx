"use client";

import { useEffect, useState } from "react";
import { evaluateGeofence, geofenceAllowsSave, type GeoPoint } from "@/domains/field/geofence";
import { fieldContactHolidayDates, nextFieldContactFollowUp, type FieldHoliday, type MetPerson } from "@/domains/lead/follow-up-rule";
import { shrinkPhoto } from "@/lib/field-records/client";

const materials = [["flyer", "전단지"], ["price_sheet", "단가표"], ["quote", "견적서"], ["sample", "샘플"], ["card", "명함"]] as const;
const people = [["representative", "대표"], ["keyman", "키맨"], ["staff", "직원"], ["absent", "부재"]] as const;
type Position = GeoPoint & { accuracyMeters: number };

export function ContactEntryPanel({ leadId, store, targetName, holidays }: { leadId?: string; store?: GeoPoint | null; targetName?: string; holidays: FieldHoliday[] }) {
  const [photo, setPhoto] = useState<File | null>(null);
  const [card, setCard] = useState<File | null>(null);
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([]);
  const [person, setPerson] = useState<MetPerson | null>(null);
  const [memo, setMemo] = useState("");
  const [phone, setPhone] = useState("");
  const [position, setPosition] = useState<Position | null>(null);
  const [capturedAt, setCapturedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ followUpAt: string; phoneLast4?: string } | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((value) => setPosition({ lat: value.coords.latitude, lng: value.coords.longitude, accuracyMeters: value.coords.accuracy }), () => setPosition(null), { enableHighAccuracy: true, timeout: 12000 });
  }, []);

  const geo = evaluateGeofence({ position, store });
  const normalizedPhone = phone.replace(/[\s-]/g, "");
  const phoneValid = !phone.trim() || /^010\d{8}$/.test(normalizedPhone);
  const followUpAt = person ? nextFieldContactFollowUp(capturedAt || new Date().toISOString(), person, selectedMaterials.length > 0,
    fieldContactHolidayDates(holidays, capturedAt || new Date().toISOString())) : null;
  const canSave = Boolean(leadId && photo && person && phoneValid && geofenceAllowsSave(geo) && !busy);

  async function choose(file: File | undefined, set: (file: File | null) => void, primary = false) {
    if (!file) return;
    setError("");
    try {
      const ready = await shrinkPhoto(file);
      if (primary) {
        setCapturedAt(new Date().toISOString());
        const location = await new Promise<Position | null>((resolve) => navigator.geolocation?.getCurrentPosition(
          (value) => resolve({ lat: value.coords.latitude, lng: value.coords.longitude, accuracyMeters: value.coords.accuracy }),
          () => resolve(null), { enableHighAccuracy: true, timeout: 12000 }
        ) ?? resolve(null));
        setPosition(location);
      }
      set(ready);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "사진을 준비하지 못했습니다."); }
  }

  async function save() {
    if (!canSave || !photo || !person || !leadId) return;
    setBusy(true); setError(""); setSaved(null);
    const time = capturedAt || new Date().toISOString();
    if (!capturedAt) setCapturedAt(time);
    try {
      const files = [photo, ...(card ? [card] : [])];
      const signed = await fetch("/api/field-records/upload-urls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idempotencyKey: key, files: files.map((file) => ({ mimeType: file.type, size: file.size })) }) });
      const uploadBody = await signed.json().catch(() => ({}));
      if (!signed.ok) throw new Error(uploadBody.message || "사진 업로드 주소를 받지 못했습니다.");
      const uploads = uploadBody.uploads as Array<{ path: string; uploadUrl: string }>;
      if (uploads?.length !== files.length) throw new Error("사진 업로드 주소를 확인하지 못했습니다.");
      for (let index = 0; index < files.length; index += 1) {
        const put = await fetch(uploads[index].uploadUrl, { method: "PUT", headers: { "Content-Type": files[index].type, "x-upsert": "true" }, body: files[index] });
        if (!put.ok) throw new Error("사진을 올리지 못했습니다. 다시 눌러 주세요.");
      }
      const response = await fetch("/mobile/field/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        leadId, idempotencyKey: key, capturedAt: time, position, memo, phone: normalizedPhone || undefined, person, materials: selectedMaterials,
        media: uploads.map((upload, index) => ({ path: upload.path, mimeType: files[index].type, size: files[index].size, kind: index === 0 ? "photo" : "business_card" }))
      }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "현장 컨택을 저장하지 못했습니다.");
      setSaved({ followUpAt: body.followUpAt, phoneLast4: body.phoneLast4 });
      setPhoto(null); setCard(null); setMemo(""); setPhone(""); setSelectedMaterials([]); setPerson(null); setCapturedAt(""); setKey(crypto.randomUUID());
    } catch (cause) { setError(cause instanceof Error ? cause.message : "현장 컨택을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }

  if (!leadId) return <section className="mobile-card rounded-lg border p-4"><h2 className="font-bold">현장 컨택</h2><p className="mt-2 text-sm">리드를 선택한 뒤 현장 기록을 열어 주세요.</p><a className="mobile-primary-action mt-3 inline-flex min-h-11 items-center rounded-lg px-4" href="/mobile/leads">리드 목록 열기</a></section>;
  return <section aria-label="현장 컨택" className="mobile-card space-y-3 rounded-lg border p-3">
    <h2 className="font-bold">{targetName ? `${targetName} 현장 컨택` : "현장 컨택"}</h2>
    <label className="mobile-secondary-action flex min-h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold">매장·자료 사진 {photo ? "✓" : ""}<input accept="image/*" capture="environment" className="sr-only" onChange={(event) => void choose(event.target.files?.[0], setPhoto, true)} type="file" /></label>
    <label className="mobile-secondary-action flex min-h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold">명함 사진(선택) {card ? "✓" : ""}<input accept="image/*" capture="environment" className="sr-only" onChange={(event) => void choose(event.target.files?.[0], setCard)} type="file" /></label>
    <fieldset><legend className="text-sm font-semibold">준 자료</legend><div className="mt-1 flex flex-wrap gap-2">{materials.map(([value, label]) => <label className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm" key={value}><input checked={selectedMaterials.includes(value)} onChange={(event) => setSelectedMaterials((current) => event.target.checked ? [...current, value] : current.filter((item) => item !== value))} type="checkbox" />{label}</label>)}</div></fieldset>
    <fieldset><legend className="text-sm font-semibold">만난 사람</legend><div className="mt-1 flex flex-wrap gap-2">{people.map(([value, label]) => <label className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm" key={value}><input checked={person === value} onChange={() => setPerson(value)} type="radio" name="metPerson" />{label}</label>)}</div></fieldset>
    <label className="block text-sm font-semibold">메모(선택)<textarea className="maju-input mt-1 w-full" maxLength={500} onChange={(event) => setMemo(event.target.value)} rows={2} value={memo} /></label>
    <label className="block text-sm font-semibold">휴대폰 번호(선택)<input className="maju-input mt-1 w-full" inputMode="tel" onChange={(event) => setPhone(event.target.value)} placeholder="01012345678" type="tel" value={phone} /></label>
    {!phoneValid ? <p className="text-sm text-rose-700" role="alert">010으로 시작하는 11자리 번호를 입력해 주세요.</p> : null}
    {followUpAt ? <p className="text-sm font-semibold">재컨택일: {followUpAt.slice(0, 10)} 오전 9시</p> : null}
    <p className="text-xs text-slate-600">{geo.status === "inside" ? "위치 인증됨" : geo.status === "outside" ? "매장 반경 밖입니다. 가까이에서 다시 시도해 주세요." : "위치 확인 필요 · 기록은 저장할 수 있습니다."}</p>
    {error ? <p className="text-sm text-rose-700" role="alert">{error}</p> : null}
    {saved ? <p className="text-sm text-teal-700" role="status">저장했습니다. 재컨택일 {saved.followUpAt.slice(0, 10)}{saved.phoneLast4 ? ` · 번호 끝 4자리 ${saved.phoneLast4}` : ""}</p> : null}
    <button className="mobile-primary-action min-h-12 w-full rounded-lg font-bold disabled:opacity-50" disabled={!canSave} onClick={() => void save()} type="button">{busy ? "저장 중…" : "저장"}</button>
  </section>;
}
