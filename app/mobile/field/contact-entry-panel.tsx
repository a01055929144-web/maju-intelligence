"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { evaluateGeofence, geofenceAllowsSave, type GeoPoint } from "@/domains/field/geofence";
import { fieldContactHolidayDates, nextFieldContactFollowUp, type FieldHoliday, type MetPerson } from "@/domains/lead/follow-up-rule";
import { shrinkPhoto } from "@/lib/field-records/client";
import { enqueueOfflineRequest, flushOfflineRequests, listOfflineRequests, removeOfflineRequest, type OfflineQueueItem } from "@/lib/offline-queue";
import { hasPendingContactForLead, isOwnContact, sendQueuedContact, type ContactPayload } from "./contact-offline";

const materials = [["flyer", "전단지"], ["price_sheet", "단가표"], ["quote", "견적서"], ["sample", "샘플"], ["card", "명함"]] as const;
const people = [["representative", "대표"], ["keyman", "키맨"], ["staff", "직원"], ["absent", "부재"]] as const;
type Position = GeoPoint & { accuracyMeters: number };

function currentPosition(): Promise<Position | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(null); return; }
    try {
      navigator.geolocation.getCurrentPosition(
        (value) => resolve({ lat: value.coords.latitude, lng: value.coords.longitude, accuracyMeters: value.coords.accuracy }),
        () => resolve(null), { enableHighAccuracy: true, timeout: 12000 }
      );
    } catch { resolve(null); }
  });
}

/** Take the timestamp and start GPS at selection time, before image processing. */
export async function prepareContactPhoto(file: File, isCurrent: () => boolean) {
  const capturedAt = new Date().toISOString();
  const location = currentPosition();
  const ready = await shrinkPhoto(file);
  if (!isCurrent()) return null;
  const position = await location;
  return isCurrent() ? { photo: ready, capturedAt, position } : null;
}

export function ContactEntryPanel({ companyId, userId, leadId, store, targetName, holidays }: { companyId: string; userId: string; leadId?: string; store?: GeoPoint | null; targetName?: string; holidays: FieldHoliday[] }) {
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
  const [pending, setPending] = useState(0);
  const [pendingLead, setPendingLead] = useState(false);
  const [queueReady, setQueueReady] = useState(false);
  const [queued, setQueued] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const photoSelection = useRef(0);

  const flush = useCallback(async () => {
    try {
      const mine = (await listOfflineRequests<ContactPayload>()).filter((item) => isOwnContact(item, companyId, userId));
      setPending(mine.length);
      setPendingLead(Boolean(leadId && hasPendingContactForLead(mine, companyId, userId, leadId)));
      setQueueReady(true);
      if (!navigator.onLine || !mine.length) return;
      let failed = false;
      await flushOfflineRequests(mine, async (item) => {
        try {
          const result = await sendQueuedContact(item);
          await removeOfflineRequest(item.idempotencyKey);
          if (item.payload.leadId === leadId) setSaved(result);
          window.dispatchEvent(new Event("field-record-saved"));
          return true;
        } catch { failed = true; return false; }
      });
      const left = (await listOfflineRequests<ContactPayload>()).filter((item) => isOwnContact(item, companyId, userId));
      setPending(left.length);
      setPendingLead(Boolean(leadId && hasPendingContactForLead(left, companyId, userId, leadId)));
      if (!left.length) setQueued(false);
      if (failed) setError("아직 전송하지 못했습니다. 연결·로그인을 확인해 주세요.");
    } catch { setQueueReady(false); setError("전송 대기 기록을 확인하지 못했습니다. 화면을 다시 열어 주세요."); }
  }, [companyId, userId, leadId]);

  useEffect(() => {
    void flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [flush]);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (value) => { if (photoSelection.current === 0) setPosition({ lat: value.coords.latitude, lng: value.coords.longitude, accuracyMeters: value.coords.accuracy }); },
      () => { if (photoSelection.current === 0) setPosition(null); },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }, []);

  const geo = evaluateGeofence({ position, store });
  const normalizedPhone = phone.replace(/[\s-]/g, "");
  const phoneValid = !phone.trim() || /^010\d{8}$/.test(normalizedPhone);
  const followUpAt = person ? nextFieldContactFollowUp(capturedAt || new Date().toISOString(), person, selectedMaterials.length > 0,
    fieldContactHolidayDates(holidays, capturedAt || new Date().toISOString())) : null;
  const canSave = Boolean(leadId && photo && person && phoneValid && geofenceAllowsSave(geo) && queueReady && !pendingLead && !busy);

  async function choose(file: File | undefined, set: (file: File | null) => void, primary = false) {
    if (!file) return;
    setError("");
    const selection = primary ? ++photoSelection.current : 0;
    if (primary) { setPhoto(null); setCapturedAt(""); setPosition(null); }
    try {
      if (primary) {
        const ready = await prepareContactPhoto(file, () => selection === photoSelection.current);
        if (!ready) return;
        setCapturedAt(ready.capturedAt); setPosition(ready.position); set(ready.photo);
      } else set(await shrinkPhoto(file));
    } catch (cause) {
      if (!primary || selection === photoSelection.current) setError(cause instanceof Error ? cause.message : "사진을 준비하지 못했습니다.");
    }
  }

  async function save() {
    if (!canSave || !photo || !person || !leadId) return;
    setBusy(true); setError(""); setSaved(null);
    const time = capturedAt || new Date().toISOString();
    if (!capturedAt) setCapturedAt(time);
    try {
      if (hasPendingContactForLead(await listOfflineRequests<ContactPayload>(), companyId, userId, leadId)) {
        setPendingLead(true);
        setError("이 매장의 기록이 전송 대기 중입니다. 전송된 뒤 새 기록을 저장해 주세요.");
        return;
      }
      const item: OfflineQueueItem<ContactPayload> = { id: key, idempotencyKey: key, kind: "field_record", createdAt: time,
        payload: { flow: "field_contact_v1", companyId, userId, leadId, capturedAt: time, position, memo, phone: normalizedPhone, person, materials: selectedMaterials, photo, card } };
      await enqueueOfflineRequest(item);
      setQueued(true);
      setPendingLead(true);
      setPhoto(null); setCard(null); setMemo(""); setPhone(""); setSelectedMaterials([]); setPerson(null); setCapturedAt(""); setKey(crypto.randomUUID());
      await flush();
    } catch { setError("이 기기에 전송 대기 기록을 저장하지 못했습니다. 다시 시도해 주세요."); }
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
    {queued || pending ? <p className="text-sm text-amber-800" role="status">전송 대기 {pending}건 · 연결되면 자동 전송합니다.</p> : null}
    {pendingLead ? <p className="text-sm text-amber-800">이 매장의 기록이 전송 대기 중입니다. 전송된 뒤 새 기록을 저장할 수 있습니다.</p> : null}
    {saved ? <p className="text-sm text-teal-700" role="status">저장했습니다. 재컨택일 {saved.followUpAt.slice(0, 10)}{saved.phoneLast4 ? ` · 번호 끝 4자리 ${saved.phoneLast4}` : ""}</p> : null}
    <button className="mobile-primary-action min-h-12 w-full rounded-lg font-bold disabled:opacity-50" disabled={!canSave} onClick={() => void save()} type="button">{busy ? "저장 중…" : "저장"}</button>
  </section>;
}
