# 운영 데이터 복구 기록 — 중앙식자재 대표 회사 연결

- 대상: 운영 fcmdvveqmcgtioelzqun · company_members 1행(중앙식자재 대표, role=owner)
- 승인: 2026-12-28 19:39 KST 대표 "fcmdvveqmcgtioelzqun 운영 DB 중앙식자재 대표 계정 회사 연결 복구 승인"
- 원인: 18:09 대표가 직원 화면에서 본인으로 복구된 초대를 삭제 → deleteStaffInvitation이 대표 연결을 inactive로 변경(보호 누락, #2429에서 수정)
- 적용: 19:39 단일 트랜잭션(lock_timeout 3s) — status inactive→active, 조건 company_id·user_id·role=owner·status=inactive + admin_audit_logs `company_member_reactivated`
- 읽기 검증: status=active, role=owner
- 로그인 잠금(login_throttle_attempts)은 건드리지 않음 — 19:45 KST 자동 해제
