# 2026-12-14 회사 짧은 영업 링크·로고·영업 표지 — 운영 DB 승인 묶음

## 무엇을 바꾸나 (칸 3개 추가만, 기존 행 값 변화 없음)
- `companies.sales_link_slug` (text, null 허용): 짧은 영업 링크 이름. 규칙(영문 소문자·숫자·-, 3~20자) 검사 제약 + 회사 간 중복 금지 인덱스.
- `company_profiles.logo_path` (text): 회사 로고 파일 경로(견적서·단가표 머리).
- `company_profiles.sales_flyer_path` (text): 영업 표지(전단) 파일 경로(링크 관리에서 열기·인쇄).

## 파일
- 초안: `docs/sql-drafts/20261214-company-branding.sql` (sha256 `5f9b406bbd5070fe0fbe7bcabe1e7e46430b42fff413e4e82116eeb40e06ed68`)
- 되돌리기: `docs/sql-drafts/20261214-company-branding.down.sql` (칸 삭제, 올린 파일은 저장소에 남음, 옛 /s/co-… 링크 영향 없음)
- 시험: `tests/sql/company-branding.pg17.test.sql` (CI `company-branding-pg17`, 로컬 PG16 통과: 재실행 안전·중복 거절·형식 거절·down)

## 운영 사전 점검 (12/14 11:3x, 읽기만)
- 세 칸 모두 없음, 회사 2곳

## 적용 순서
1. 초안 + 감사 1줄(`db_migration_applied`) 한 트랜잭션(lock_timeout 5s)
2. 확인: 세 칸 존재, 제약·인덱스 존재, 기존 회사 sales_link_slug 전부 null
3. 앱: 코드는 칸이 없으면 긴 링크·로고 없음으로 동작(배포 순서 무관). 로고 공개 경로는 `FEATURE_COMPANY_LOGO_COMPANY_IDS` 켠 회사만.

## 승인 문구
`fcmdvveqmcgtioelzqun 운영 DB에 20261214-company-branding.sql 적용 승인`
