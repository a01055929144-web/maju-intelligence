"use client";

import { useState } from "react";
import Home from "@/app/page";
import {
  CUSTOMER_UPLOAD_ERROR_GUIDANCE,
  CUSTOMER_UPLOAD_STANDARD_FIELDS,
} from "@/domains/customer/customer-upload-standard";
import { Button } from "@/components/ui/button";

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
    <>
      <section className="border-b border-slate-200 bg-slate-50 px-4 py-3" aria-labelledby="customer-upload-standard-title">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-base font-bold sm:text-xl" id="customer-upload-standard-title">거래처 표준 업로드</h1>
            <p className="text-xs text-slate-500">필수값: 거래처명 · 사업자등록번호 · 대표자명 · 배송주소</p>
            <p className="mt-1 text-xs text-slate-500">표준 양식을 쓰거나 아래 데이터 등록 화면에서 기존 파일의 열을 직접 고르세요.</p>
          </div>
          <div className="shrink-0">
            <Button onClick={() => void download()} type="button" variant="outline">표준 양식 내려받기</Button>
            {message ? <p aria-live="polite" className="mt-1 text-xs text-slate-600">{message}</p> : null}
          </div>
        </div>
        <details className="mx-auto mt-3 w-full max-w-7xl rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold text-slate-800">파일 오류 해결 안내</summary>
          <ul className="mt-2 space-y-1 pl-4">
            {CUSTOMER_UPLOAD_ERROR_GUIDANCE.map((guidance) => (
              <li className="list-disc" key={guidance.template}>예시: {guidance.example}</li>
            ))}
          </ul>
        </details>
      </section>
      <Home />
    </>
  );
}

