import { Button } from "@/components/ui/button";
import type { BlockerTarget, BlockingReason } from "@/application/pricing/purchase-import-blockers";

/** 버튼이 막힌 이유를 글자로 보여 주고, 누르면 해결할 곳으로 보냅니다(title 말풍선은 휴대폰에서 안 보임). */
export function BlockingReasons({ lead, reasons, onGo }: { lead: string; reasons: BlockingReason[]; onGo: (target: BlockerTarget) => void }) {
  if (!reasons.length) return null;
  return <div aria-label={lead} className="flex flex-wrap items-center gap-x-3 text-sm font-semibold text-amber-800" role="group">
    <span>{lead}:</span>
    {reasons.map((reason) => <Button className="px-0 text-left text-amber-800 underline" key={reason.text} onClick={() => onGo(reason.target)} size="touch" type="button" variant="link">{reason.text}</Button>)}
  </div>;
}
