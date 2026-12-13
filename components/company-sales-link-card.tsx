"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { copyText } from "@/lib/copy-text";

export function CompanySalesLinkCard({ url, qr, blocked, reviewHref }: { url: string; qr: string; blocked: string | null; reviewHref: string }) {
  const [message, setMessage] = useState("");
  return <Card>
    <CardHeader><CardTitle className="flex flex-wrap items-center gap-2">회사 영업 링크
      <StatusBadge tone={blocked ? "warning" : "success"}>{blocked ? "아직 열리지 않음" : "사용 중"}</StatusBadge></CardTitle></CardHeader>
    <CardContent className="space-y-3">
      {blocked ? <p className="text-sm font-semibold text-amber-800">{blocked}</p> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {blocked ? null : <img alt="회사 영업 링크 QR 코드" className="h-40 w-40 shrink-0 self-center rounded-md border border-slate-200" src={qr} />}
        <div className="min-w-0 space-y-3">
          <p className="break-all text-sm font-semibold text-slate-900">{url}</p>
          <p className="text-sm text-slate-600">새 매장에 이 링크 하나만 전하면 됩니다. 매장이 가입하면 승인 대기로 들어오고, 승인하면서 단가표를 지정합니다.</p>
          <p className="text-sm text-slate-600">링크를 받은 사람은 기본 단가표의 품목과 가격을 볼 수 있습니다.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={Boolean(blocked)} onClick={async () => setMessage(await copyText(url) ? "링크를 복사했습니다." : "복사하지 못했습니다. 주소를 직접 선택해 주세요.")} type="button">링크 복사</Button>
            {blocked ? null : <a className={buttonClass({ variant: "outline" })} download="영업링크-QR.png" href={qr}>QR 저장</a>}
            <Link className={buttonClass({ variant: "outline" })} href={reviewHref}>승인 대기 매장</Link>
          </div>
          {message ? <p className="text-sm font-semibold text-slate-800" role="status">{message}</p> : null}
        </div>
      </div>
    </CardContent>
  </Card>;
}
