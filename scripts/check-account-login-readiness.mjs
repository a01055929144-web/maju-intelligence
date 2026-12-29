const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "";

if (!url || !key) throw new Error("Supabase 읽기 전용 점검 환경변수가 필요합니다.");

const response = await fetch(`${url}/rest/v1/app_users?select=password_hash,login_id,kakao_user_id&status=eq.active&role=in.(maju_super_admin,maju_operator,customer_owner,customer_member)`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
if (!response.ok) throw new Error(`로그인 수단 점검 실패 (${response.status})`);

const accounts = await response.json();
const rows = accounts.map((account, index) => {
  const password = Boolean(account.password_hash);
  const loginId = Boolean(account.login_id);
  const kakao = Boolean(account.kakao_user_id);
  return { account: index + 1, password, loginId, kakao, ready: (password && loginId) || kakao };
});

console.table(rows);
const missing = rows.filter((row) => !row.ready).length;
console.log(`활성 계정 ${rows.length}개 · 로그인 수단 있음 ${rows.length - missing}개 · 없음 ${missing}개`);
if (missing) process.exitCode = 1;
