"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { Lock, LogIn, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

export default function AdminLoginPage() {
  const accountLoginEnabled = process.env.NEXT_PUBLIC_ACCOUNT_LOGIN_V2_ENABLED === "true";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");

    // 2026-08-31 에러 처리 감사 대응: fetch가 실패(네트워크 끊김 등)해도 setLoading(false)가
    // 실행되도록 try/finally로 감싸, 버튼이 영구히 잠기지 않게 합니다. fetchWithTimeout을 써서
    // 서버가 응답 없이 연결만 붙들고 있는 경우(방화벽 드롭 등)에도 무한 대기하지 않습니다.
    try {
      const response = await fetchWithTimeout("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(accountLoginEnabled ? { identifier: email, password } : { email, password })
      });

      if (!response.ok) {
        setError("관리자 계정 정보를 확인해주세요.");
        return;
      }

      const payload = await response.json().catch(() => null);
      window.location.href = payload?.mustChangePassword ? "/change-password" : "/admin";
    } catch (error) {
      setError(error instanceof Error && error.name === "FetchTimeoutError" ? error.message : "네트워크 연결을 확인한 뒤 다시 시도해주세요.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#111827] px-4 py-10">
      <Card className="w-full max-w-md rounded-[24px] shadow-[0_24px_80px_rgba(0,0,0,.28)]">
        <CardHeader>
          <Badge className="mb-3 w-fit bg-emerald-100 text-slate-950 ring-1 ring-inset ring-emerald-200">
            <ShieldCheck className="mr-1 h-3.5 w-3.5" />
            MAJU Admin
          </Badge>
          <CardTitle className="text-2xl">플랫폼 관리자</CardTitle>
          <p className="text-sm leading-6 text-muted-foreground">고객사, 계정, 배포 환경을 관리합니다.</p>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <label className="space-y-1.5">
              <span className="text-xs font-bold text-muted-foreground">{accountLoginEnabled ? "아이디 또는 이메일" : "이메일"}</span>
              <input
                autoComplete="username"
                className="h-11 w-full rounded-lg border border-input bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                id="admin-login-email"
                name="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                type={accountLoginEnabled ? "text" : "email"}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-bold text-muted-foreground">비밀번호</span>
              <input
                autoComplete="current-password"
                className="h-11 w-full rounded-lg border border-input bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                id="admin-login-password"
                name="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type="password"
              />
            </label>
            {error ? <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-bold text-destructive">{error}</p> : null}
            <Button className="w-full" disabled={loading}>
              {loading ? <Lock className="h-4 w-4 animate-pulse" /> : <LogIn className="h-4 w-4" />}
              로그인
            </Button>
            <Link className="block text-center text-sm font-bold text-muted-foreground underline-offset-4 hover:text-primary hover:underline" href="/dashboard/login">
              고객사 운영계정으로 로그인
            </Link>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
