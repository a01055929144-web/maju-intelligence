# 2026-12-14 회사 짧은 영업 링크·로고·회사 자료함 — 운영 DB 승인 묶음 (수정본)

대표 11:48 결정 반영: 짧은 링크 이름 `js`(2글자) 허용 + 회사 자료함(영업 표지·회사소개서·기타 서류) 추가. 앞선 승인(11:48 문구)은 수정 전 파일 기준이라 **수정본으로 다시 승인 필요**.

## 무엇을 바꾸나 (기존 행 값 변화 없음)
- `companies.sales_link_slug` (text, null 허용): 짧은 영업 링크 이름. 영문 소문자·숫자·-, **2~20자** 제약 + 회사 간 중복 금지 인덱스.
- `company_profiles.logo_path` (text): 회사 로고 파일 경로.
- 새 표 `company_documents`: 회사 자료함. 종류(영업 표지·회사소개서·기타)·이름·파일 경로(그 회사 폴더만)·형식(PDF·PNG·JPEG)·크기(20MB 이하)·지움 표시. RLS 켜고 정책 없음, anon·authenticated 권한 회수(서비스 키로만).

## 파일
- 초안: `docs/sql-drafts/20261214-company-branding.sql` (sha256 `ef893b3e73224224cb666f6384de29cccbab938d468372d272928902c607f491`)
- 되돌리기: `docs/sql-drafts/20261214-company-branding.down.sql` (표·칸 삭제, 올린 파일은 저장소에 남음, 옛 /s/co-… 링크 영향 없음)
- 시험: `tests/sql/company-branding.pg17.test.sql` (CI `company-branding-pg17`, 로컬 PG16 통과: 재실행·중복·형식·`js` 허용·남의 경로 거절·형식 거절·anon 읽기 불가·down)

## 운영 사전 점검 (12/14 11:3x, 읽기만)
- 칸·표 모두 없음, 회사 2곳, 같은 패턴 표(company_profiles 등) RLS 켜짐·정책 0

## 적용 순서
1. 초안 + 감사 1줄(`db_migration_applied`) 한 트랜잭션(lock_timeout 5s)
2. 확인: 칸 2개·표·제약·인덱스, anon 읽기 불가, 기존 회사 sales_link_slug 전부 null
3. 앱 병합·배포 → 대표 회사 `sales_link_slug = 'js'`(대표 결정), `FEATURE_COMPANY_LOGO_COMPANY_IDS`·`FEATURE_COMPANY_DOCUMENTS_COMPANY_IDS` 대표 회사

## 기존 QR
인쇄된 `/s/co-…` QR은 그대로 열림(경로 유지). 짧은 링크는 같은 곳으로 가는 새 입구.

## 승인 문구
`fcmdvveqmcgtioelzqun 운영 DB에 20261214-company-branding.sql 수정본(sha256 ef893b3e7322) 적용 승인`
