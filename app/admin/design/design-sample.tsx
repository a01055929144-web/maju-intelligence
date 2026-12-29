"use client";

import { useState } from "react";
import { ChevronRight, Plus, Save, Store, Trash2 } from "lucide-react";
import { MajuLogo, MajuLogoMark } from "@/components/brand/maju-logo";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { Button } from "@/components/ui/button";
import { CardButton } from "@/components/ui/card-button";
import { Chip } from "@/components/ui/chip";
import { ListRowButton } from "@/components/ui/list-row-button";
import { TabButton, tabSegmentGroupClass } from "@/components/ui/tab-button";
import { MobileButton, MobileCardButton, MobileChip } from "@/components/ui/mobile/mobile-button";
import { StoreButton, StoreChip, storeCardClass } from "@/components/ui/store/store-button";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";

type SampleRow = { id: string; name: string; status: string; tone: StatusTone; amount: number };

// 가짜 예시 데이터(실제 매장·사람 아님)
const rows: SampleRow[] = [
  { id: "1", name: "예시 매장 A", status: "배송 완료", tone: "success", amount: 128000 },
  { id: "2", name: "예시 매장 B", status: "확인 필요", tone: "warning", amount: 54000 },
  { id: "3", name: "예시 매장 C", status: "배송 중", tone: "active", amount: 210500 },
  { id: "4", name: "예시 매장 D", status: "반품", tone: "danger", amount: -12000 },
  { id: "5", name: "예시 매장 E", status: "취소", tone: "neutral", amount: 0 }
];

const columns: CommonTableColumn<SampleRow>[] = [
  { key: "name", label: "매장", value: (row) => row.name, sortable: true, searchable: true },
  { key: "status", label: "상태", value: (row) => row.status, render: (row) => <StatusBadge dot tone={row.tone}>{row.status}</StatusBadge> },
  { key: "amount", label: "금액", value: (row) => row.amount, render: (row) => <span className="tabular-nums">{row.amount.toLocaleString("ko-KR")}원</span>, align: "right", sortable: true, total: true }
];

const colorRows: { name: string; className: string; use: string }[] = [
  { name: "주색 teal-700", className: "bg-teal-700", use: "주 버튼·선택·링크" },
  { name: "주색 옅게 teal-50", className: "border border-teal-200 bg-teal-50", use: "선택된 줄·칩" },
  { name: "본문 slate-900", className: "bg-slate-900", use: "글자" },
  { name: "보조 slate-600", className: "bg-slate-600", use: "보조 글자" },
  { name: "구분선 slate-200", className: "bg-slate-200", use: "테두리" },
  { name: "바탕", className: "border border-slate-200 bg-slate-50", use: "화면 바탕" }
];

const statusRows: { tone: StatusTone; label: string; meaning: string }[] = [
  { tone: "success", label: "완료", meaning: "완료·정상·이익" },
  { tone: "warning", label: "확인 필요", meaning: "확인 필요·대기·주의" },
  { tone: "danger", label: "오류", meaning: "오류·손해·반품·삭제" },
  { tone: "active", label: "진행 중", meaning: "진행 중·선택됨" },
  { tone: "neutral", label: "끝남", meaning: "끝남·비활성·기타" },
  { tone: "promo", label: "행사", meaning: "행사 배지 전용" }
];

function StoreSample() {
  const [category, setCategory] = useState("전체");
  return (
    <Section title="5-3. 매장(점주) 화면 부품 — 첫 주문 시안 기준, 실제 px">
      <div className="mx-auto max-w-sm space-y-3 bg-slate-50 p-4">
        <div className="flex gap-2 overflow-x-auto">{["전체", "채소", "육류"].map((name) => <StoreChip key={name} onClick={() => setCategory(name)} selected={category === name}>{name}</StoreChip>)}</div>
        <div className={`${storeCardClass} flex items-center justify-between`}><span className="font-bold">합성 양파 1kg</span><span className="tabular-nums">2,200원</span></div>
        <div className="grid grid-cols-2 gap-2"><StoreButton variant="soft">더 담기</StoreButton><StoreButton variant="outline">전화</StoreButton></div>
        <StoreButton className="w-full" variant="danger">다음 배송일로 바꾸기</StoreButton>
        <StoreButton className="w-full" size="lg" variant="kakao">카카오로 시작하고 주문 보내기</StoreButton>
        <StoreButton className="w-full justify-between" size="lg"><span>2개 담음 · 확인하기</span><span>4,400원</span></StoreButton>
      </div>
    </Section>
  );
}

function MobileSample({ theme }: { theme: "dark" | "light" }) {
  const [reason, setReason] = useState("부재");
  const [stop, setStop] = useState("1");
  return (
    <div className="mobile-theme-shell space-y-3 rounded-lg p-4" data-mobile-theme={theme}>
      <p className="text-xs font-medium mobile-muted">{theme === "dark" ? "어두운 화면" : "밝은 화면"}</p>
      {[["1", "합성 매장 A", "서울 중구 · 10:30"], ["2", "합성 매장 B", "의정부 · 11:10"]].map(([id, name, sub]) => (
        <MobileCardButton key={id} onClick={() => setStop(id)} selected={stop === id}>
          <span className="block font-bold">{name}</span><span className="block text-xs mobile-muted">{sub}</span>
        </MobileCardButton>
      ))}
      <div className="flex flex-wrap gap-2">{["부재", "주소 다름", "거절"].map((item) => <MobileChip key={item} onClick={() => setReason(item)} selected={reason === item}>{item}</MobileChip>)}</div>
      <div className="grid grid-cols-2 gap-2">
        <MobileButton variant="secondary">사진 추가</MobileButton>
        <MobileButton variant="danger">배송 실패</MobileButton>
      </div>
      <MobileButton className="w-full" size="xl">배송 완료</MobileButton>
      <MobileButton className="w-full" variant="ghost">닫기</MobileButton>
    </div>
  );
}

function ChoiceSample() {
  const [tab, setTab] = useState("list");
  const [segment, setSegment] = useState("list");
  const [row, setRow] = useState("a");
  const [chip, setChip] = useState("week");
  return (
    <Section title="5-1. 칩·탭·목록 줄·눌리는 카드 — 버튼 말고 고르는 것">
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-600">TabButton underline — 화면·섹션 탭</p>
          <div className="flex border-b border-slate-200" role="tablist" aria-label="견본 밑줄 탭">
            {[["list", "목록"], ["map", "지도"], ["history", "기록"]].map(([id, label]) => <TabButton key={id} onClick={() => setTab(id)} selected={tab === id}>{label}</TabButton>)}
          </div>
          <p className="pt-2 text-xs font-medium text-slate-600">TabButton segment — 2~4칸 보기 전환</p>
          <div className={tabSegmentGroupClass} role="tablist" aria-label="견본 칸 전환">
            {[["list", "목록"], ["summary", "요약"]].map(([id, label]) => <TabButton key={id} onClick={() => setSegment(id)} selected={segment === id} variant="segment">{label}</TabButton>)}
          </div>
          <p className="pt-2 text-xs font-medium text-slate-600">Chip — 필터·기간 고르기</p>
          <div className="flex flex-wrap gap-2">
            {[["today", "오늘"], ["week", "이번 주"], ["month", "이번 달"]].map(([id, label]) => <Chip key={id} onClick={() => setChip(id)} selected={chip === id}>{label}</Chip>)}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-600">ListRowButton — 목록 줄 전체(가로 배치, 골라진 줄 selected)</p>
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white p-1">
            {[["a", "합성 매장 A", "서울 중구 · 재연락 3일"], ["b", "합성 매장 B", "의정부 · 견적 전달"]].map(([id, name, sub]) => (
              <ListRowButton key={id} onClick={() => setRow(id)} selected={row === id}>
                <Store className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{name}</span><span className="block truncate text-xs text-slate-500">{sub}</span></span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </ListRowButton>
            ))}
          </div>
          <ListRowButton bordered><span className="min-w-0 flex-1 font-semibold">bordered — 줄마다 떨어진 목록</span><ChevronRight className="h-4 w-4 text-slate-400" /></ListRowButton>
          <p className="pt-2 text-xs font-medium text-slate-600">CardButton — 내용이 위아래로 쌓이는 숫자 카드</p>
          <CardButton className="max-w-xs"><span className="block text-xs text-slate-500">오늘 연락할 매장</span><span className="block text-xl font-bold tabular-nums text-slate-900">12곳</span></CardButton>
        </div>
      </div>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="mb-3 text-base font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

export function DesignSample() {
  return (
    <main className="maju-app-bg min-h-screen">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <PageHeader description="모든 화면은 이 견본의 색·글자·버튼·표만 씁니다. 바꾸려면 대표 승인 후 docs/design/DESIGN_SYSTEM.md부터." title="디자인 고정 규칙 견본" />

      <Section title="1. 로고">
        <div className="flex flex-wrap items-center gap-6">
          <MajuLogo />
          <MajuLogo size="md" />
          <MajuLogo caption="관리자 메뉴 전용" tone="admin" wordmark="MAJU 관리자" />
          <MajuLogoMark />
        </div>
      </Section>

      <Section title="2. 색">
        <div className="grid gap-3 sm:grid-cols-3">
          {colorRows.map((item) => (
            <div className="flex items-center gap-3" key={item.name}>
              <span className={`h-10 w-10 shrink-0 rounded-md ${item.className}`} />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-900">{item.name}</span>
                <span className="block text-xs text-slate-500">{item.use}</span>
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="3. 상태 배지 — 색의 뜻 고정">
        <div className="grid gap-2 sm:grid-cols-3">
          {statusRows.map((item) => (
            <div className="flex items-center gap-3" key={item.tone}>
              <StatusBadge dot tone={item.tone}>{item.label}</StatusBadge>
              <span className="text-xs text-slate-500">{item.meaning}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="4. 글자">
        <div className="space-y-2">
          <p className="text-xl font-bold text-slate-900">페이지 제목 20px</p>
          <p className="text-base font-semibold text-slate-900">구역·카드 제목 16px</p>
          <p className="text-sm text-slate-900">본문·입력칸·버튼 14px</p>
          <p className="text-xs font-medium text-slate-600">보조·설명·배지 12px — 이보다 작은 글자는 쓰지 않습니다</p>
          <p className="text-sm tabular-nums text-slate-900">금액 1,234,500원 (숫자는 같은 폭)</p>
        </div>
      </Section>

      <Section title="5. 버튼 — 주 버튼은 한 화면에 1개">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button><Save className="h-4 w-4" />저장 (주 버튼)</Button>
            <Button variant="outline"><Plus className="h-4 w-4" />추가 (보조)</Button>
            <Button variant="accent">선택</Button>
            <Button variant="ghost">닫기</Button>
            <Button variant="danger"><Trash2 className="h-4 w-4" />삭제</Button>
            <Button disabled>쓸 수 없음</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline">작게 36px (표·도구줄)</Button>
            <Button variant="outline">기본 40px (휴대폰 44px)</Button>
            <Button size="lg">크게 48px (휴대폰 아래 주 버튼)</Button>
            <Button aria-label="추가" size="icon" variant="outline"><Plus className="h-4 w-4" /></Button>
          </div>
        </div>
      </Section>

      <ChoiceSample />

      <Section title="5-2. 휴대폰(기사·직원) 화면 부품 — 테마 색을 따른다">
        <div className="grid gap-4 lg:grid-cols-2">
          {(["dark", "light"] as const).map((theme) => <MobileSample key={theme} theme={theme} />)}
        </div>
      </Section>

      <StoreSample />

      <Section title="6. 표 틀 — 목록은 모두 공용 표">
        <CommonDataTable columns={columns} filename="견본.csv" phoneCards settingsKey="admin-design-sample" rowKey={(row) => row.id} rows={rows} />
      </Section>
      </div>
    </main>
  );
}
