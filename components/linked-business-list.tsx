"use client";

import { useEffect, useState } from "react";
import { ErrorState } from "@/components/ui/state";

export function LinkedBusinessList({ leadId, customerId }: { leadId: string; customerId?: never } | { customerId: string; leadId?: never }) {
  const query = new URLSearchParams(leadId ? { leadId } : { customerId: customerId! }).toString();
  const [result, setResult] = useState<{ query: string; names: string[] | null }>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/leads/link-reviews?" + query + "&names=1", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if ([401, 403, 404].includes(response.status)) return [];
        if (!response.ok) throw new Error();
        return (await response.json()).names as string[];
      })
      .then(names => { if (!controller.signal.aborted) setResult({ query, names }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ query, names: null }); });
    return () => controller.abort();
  }, [query]);
  if (result?.query !== query) return null;
  if (!result.names) return <ErrorState bare message="연결 내역을 불러오지 못했습니다." />;
  if (!result.names.length) return null;
  const label = leadId ? "연결 거래처" : "연결 리드";
  return <section aria-label={label} className="min-w-0 space-y-2 py-2">
    <h3 className="font-semibold">{label} {result.names.length}곳</h3>
    <ul className="list-inside list-disc break-all text-sm">{result.names.map((name, index) => <li key={index}>{name}</li>)}</ul>
  </section>;
}
