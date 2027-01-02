import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type RequestStatus = { status: "off" | "error" } | { status: "ready"; pendingCount: number | null };
type Props = {
  inquiries?: number | "off" | "error";
  owners: RequestStatus;
  inactive: number | "error" | "off";
  overdue?: number | "off" | "error";
  failures?: number | "error" | "off";
};

export function AdminToday({ inquiries, owners, inactive, failures, overdue }: Props) {
  const items = [
    { label: "배송일 지난 미완료 주문", href: "", count: overdue, unit: "건", hint: "한국 오늘 이전 · 접수됨·확인됨·배송 중" },
    { label: "새 상담", href: "/admin/inquiries", count: inquiries, unit: "건", hint: "최근 100건 중 신규" },
    { label: "점주 요청", href: "/admin/owners", count: owners.status === "ready" ? owners.pendingCount : owners.status, unit: "건", hint: "점주 등록 요청" },
    { label: "7일 미사용 고객사", href: "/admin/companies", count: inactive, unit: "곳", hint: "직원 로그인 기준" },
    { label: "수집 실패", href: "/admin/system#database-checks", count: failures, unit: "건", hint: "오류와 장기 실행" },
  ];
  return <Card>
    <CardHeader><CardTitle>오늘 처리할 것</CardTitle></CardHeader>
    <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {items.map(({ label, href, count, unit, hint }) => {
        if (count === undefined) return null;
        const value = count === null ? "승인 기준 미확정" : count === "off" ? "기능 꺼짐" :
          count === "error" ? "조회 실패" : count.toLocaleString("ko-KR") + unit;
        const content = <>
          <span className="flex items-center justify-between gap-2 text-[15px] font-semibold">
            {label}{href && count !== "off" && <ArrowRight aria-hidden className="size-4" />}
          </span>
          <strong className="block text-lg">{value}</strong>
          <span className="text-sm text-muted-foreground">{hint}</span>
        </>;
        const style = "min-w-0 space-y-2 rounded-lg border p-4";
        return count === "off" || !href ? <div key={href} className={style}>{content}</div> :
          <Link key={href} href={href} className={style}>{content}</Link>;
      })}
    </CardContent>
  </Card>;
}
