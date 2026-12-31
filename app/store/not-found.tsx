import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";

// 매장 화면(/store/*)에서 찾을 수 없는 주소는 매장용 안내로. 전역 404는 고객사 로그인으로 안내해 매장 사용자를 헷갈리게 했다(12/31).
export default function StoreNotFound() {
  return <main className="mx-auto max-w-3xl space-y-4 p-4">
    <h1 className="text-xl font-bold">화면을 찾을 수 없습니다</h1>
    <Card><CardContent className="space-y-3 p-4 text-sm text-slate-700">
      <p>링크가 바뀌었거나 이 매장에서 쓸 수 없는 화면입니다.</p>
      <Link className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline" href="/store">매장 화면으로 돌아가기</Link>
    </CardContent></Card>
  </main>;
}
