"use client";

import Link from "next/link";
import { useState } from "react";
import { CUSTOMER_UPLOAD_STANDARD_FIELDS } from "@/domains/customer/customer-upload-standard";
import { buttonClass, Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

async function downloadTemplate() {
  const writeXlsxFile = (await import("write-excel-file/browser")).default;
  const inputSheet = [CUSTOMER_UPLOAD_STANDARD_FIELDS.map((field) => ({ fontWeight: "bold", value: field.label }))];
  const guideSheet = [
    ["컬럼명", "필수여부"].map((value) => ({ fontWeight: "bold", value })),
    ...CUSTOMER_UPLOAD_STANDARD_FIELDS.map((field) => [
      { value: field.label },
      { value: field.required ? "필수" : "선택" },
    ]),
  ];
  await writeXlsxFile([
    { data: inputSheet, sheet: "입력 양식" },
    { data: guideSheet, sheet: "컬럼 가이드" },
  ]).toFile("maju_거래처_표준_양식.xlsx");
}

export default function CustomerUploadEntryPage() {
  const [message, setMessage] = useState("");
  const download = async () => {
    setMessage("");
    try {
      await downloadTemplate();
      setMessage("표준 양식을 내려받았습니다.");
    } catch {
      setMessage("양식을 내려받지 못했습니다. 다시 시도해 주세요.");
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6">
      <div className="mx-auto w-full max-w-5xl space-y-4">
        <PageHeader
          description="유통사마다 다른 원본 열을 MAJU 필수값에 직접 연결해 등록합니다."
          title="거래처 업로드"
        />

        <section className="maju-section-card space-y-4 p-4" aria-labelledby="customer-upload-standard-title">
          <div>
            <h2 className="text-base font-bold" id="customer-upload-standard-title">MAJU 표준 양식</h2>
            <p className="mt-1 text-sm text-slate-600">표준 양식을 쓰거나, 기존 파일을 그대로 올린 뒤 사용할 열을 고를 수 있습니다.</p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="font-semibold text-slate-900">필수값</p>
            <p className="mt-1 text-slate-600">거래처명 · 사업자등록번호 · 대표자명 · 배송주소</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={() => void download()} type="button" variant="outline">표준 양식 내려받기</Button>
            <Link className={buttonClass()} href="/?uploadType=customer-master">열 골라 업로드</Link>
          </div>
          {message ? <p aria-live="polite" className="text-sm text-slate-600">{message}</p> : null}
        </section>

        <section className="maju-section-card p-4" aria-labelledby="customer-upload-order-title">
          <h2 className="text-base font-bold" id="customer-upload-order-title">등록 순서</h2>
          <ol className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-3">
            <li className="rounded-md border border-slate-200 p-3"><strong className="block">1. 파일 선택</strong>엑셀 또는 CSV를 올립니다.</li>
            <li className="rounded-md border border-slate-200 p-3"><strong className="block">2. 열 연결</strong>필수값에 사용할 원본 열을 고릅니다.</li>
            <li className="rounded-md border border-slate-200 p-3"><strong className="block">3. 오류 확인</strong>행별 오류와 중복 후보를 확인한 뒤 저장합니다.</li>
          </ol>
        </section>
      </div>
    </main>
  );
}

