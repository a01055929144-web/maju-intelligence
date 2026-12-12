import { orderLineRequestText } from "@/domains/order/order-line-request";
import { Badge } from "../ui/badge";

/** Render only the request projection provided by the scoped order API. */
export function OrderLineRequestNote({ memo, memoKind, memoTags }: {
  memo?: string; memoKind?: string | null; memoTags?: string[];
}) {
  const text = orderLineRequestText({ memo, memoTags });
  if (!text) return null;
  return <p className="mt-1 whitespace-pre-wrap break-words text-sm font-normal text-slate-600">
    {memoKind === "store_request" ? <><Badge>매장 요청</Badge>{" "}</> : null}{text}
  </p>;
}
