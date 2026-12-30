import { useState } from "react";
import { BottomSheet } from "@/components/ui/mobile/bottom-sheet";
import { MobileButton } from "@/components/ui/mobile/mobile-button";
import type { PermitLeadItem } from "@/lib/store";

export function LeadMergeCandidates({ leads, onOpen }: {
  leads: PermitLeadItem[];
  onOpen: (lead: PermitLeadItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const groups = new Map<string, PermitLeadItem[]>();
  for (const lead of leads) {
    const name = lead.businessName.trim();
    const address = lead.address?.trim();
    if (!name || !address) continue;
    const key = JSON.stringify([name, address]);
    const group = groups.get(key);
    if (group) group.push(lead);
    else groups.set(key, [lead]);
  }
  const candidates = Array.from(groups.values()).filter(group => group.length > 1);
  return (
    <div className="mt-2">
      <MobileButton type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
        합치기 후보 · {candidates.length}그룹
      </MobileButton>
      {open && (
        <BottomSheet title="합치기 후보" onClose={() => setOpen(false)}>
          <p className="mobile-muted text-sm">현재 목록에서 상호와 주소가 모두 같은 곳입니다. 각 기록을 열어 확인하세요.</p>
          {!candidates.length && <p className="py-3 text-sm">같은 상호와 주소가 없습니다.</p>}
          {candidates.map(group => (
            <section key={group[0].id} className="space-y-2 border-b py-3">
              <h3 className="break-all font-bold">{group[0].businessName} · {group.length}곳</h3>
              <p className="break-all text-sm">{group[0].address}</p>
              {group.map(lead => (
                <MobileButton key={lead.id} type="button" className="w-full" variant="secondary" onClick={() => {
                  setOpen(false);
                  onOpen(lead);
                }}>
                  {lead.openDate || "개업일 미확인"} · {lead.status} · 상세 보기
                </MobileButton>
              ))}
            </section>
          ))}
        </BottomSheet>
      )}
    </div>
  );
}
