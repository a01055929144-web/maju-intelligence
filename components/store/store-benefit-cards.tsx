"use client";

import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PartnerConsultation } from "@/components/public-partner-menu-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { publicCategories, type partnerBenefits } from "@/domains/partner/public-menu";
import { formatKstDate } from "@/domains/shared/kst-date";
import { cn } from "@/lib/utils";

type Props = {
  cards: ReturnType<typeof partnerBenefits>;
  region: string;
  companyCode: string;
};

export function StoreBenefitCards({ cards, region, companyCode }: Props) {
  const list = useRef<HTMLUListElement>(null);
  function move(direction: number) {
    const track = list.current;
    if (track?.firstElementChild) track.scrollBy({ left: direction * track.firstElementChild.clientWidth });
  }

  return <section aria-label="우리 지역 제휴 혜택" className="min-w-0 space-y-2">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-base font-bold">우리 지역 제휴 혜택</h2>
      {cards.length > 1 && <div className={cn("flex shrink-0 gap-1", cards.length === 2 && "sm:hidden", cards.length === 3 && "xl:hidden")}>
        <Button type="button" size="icon" variant="outline" aria-label="이전 혜택" onClick={() => move(-1)}><ChevronLeft aria-hidden /></Button>
        <Button type="button" size="icon" variant="outline" aria-label="다음 혜택" onClick={() => move(1)}><ChevronRight aria-hidden /></Button>
      </div>}
    </div>
    <ul ref={list} className="-mx-1 flex snap-x snap-mandatory overflow-x-auto pb-2">
      {cards.map(({ id, option, title, condition, startsAt, endsAt }) =>
        <li className="w-full min-w-0 shrink-0 snap-start px-1 sm:w-1/2 xl:w-1/3" key={id}>
          <Card className="flex h-full flex-col break-words">
            <CardHeader>
              <p className="text-sm text-slate-600">{option.category === "ads" ? "전국 광고" : publicCategories[option.category]} · {option.partner}</p>
              <CardTitle className="text-xl">{title}</CardTitle>
            </CardHeader>
            <CardContent className="mt-auto space-y-3">
              <div className="space-y-1 text-sm text-slate-600">
                {condition && <p>{condition}</p>}
                <p>{formatKstDate(startsAt, "datetime")} ~ {formatKstDate(endsAt, "datetime")}</p>
              </div>
              <PartnerConsultation option={option} region={region} companyCode={companyCode} />
            </CardContent>
          </Card>
        </li>)}
    </ul>
  </section>;
}
