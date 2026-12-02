import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Notice } from "./ui/notice";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

export function StoreAutoOrderSettings({ enabled }: { enabled: boolean }) {
  if (!enabled) return null;
  return <Card aria-label="자동 주문 설정" role="region">
    <CardHeader><CardTitle>장바구니 자동 주문</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input disabled type="checkbox" /> 담아 둔 장바구니 자동 주문
      </label>
      <fieldset className="space-y-3" disabled>
        <legend className="text-sm font-semibold">자동 주문 요일</legend>
        <div className="flex flex-wrap gap-2">{weekdays.map(day => <label className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg border px-3" key={day}><input type="checkbox" />{day}</label>)}</div>
        <label className="block text-sm font-semibold">자동 주문 시간
          <input className="mt-1 min-h-11 w-full rounded-lg border px-3 sm:max-w-48" defaultValue="22:30" type="time" />
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" />지난번 주문과 같게 담기</label>
      </fieldset>
      <Notice kind="success">자동 주문 30분 전에 알림을 보내드려요. 이번 주문에서 뺄 품목은 알림에서 바로 확인할 수 있습니다.</Notice>
      <p className="text-xs text-slate-500">설정 저장은 자동 주문 데이터 준비가 끝난 뒤 열립니다.</p>
    </CardContent>
  </Card>;
}
