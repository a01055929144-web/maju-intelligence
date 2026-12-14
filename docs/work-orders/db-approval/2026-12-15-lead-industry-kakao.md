# DB 승인 요청 — 리드 업종 카카오 기준 보정 (2026-12-15)

- 대상: 운영 `fcmdvveqmcgtioelzqun`
- SQL: `docs/sql-drafts/20261215-lead-industry-kakao.sql` (sha256 `e4b5806a134163cf7a2a93585f5e89730a35a36fe7c76b000b63aef1afaf9aa1`)
- 되돌리기: `docs/sql-drafts/20261215-lead-industry-kakao.down.sql`
- 시험: `tests/sql/lead-industry-kakao.pg17.test.sql` (두 번 적용·권한·되돌리기·재적용)
- 배경: 대표 결정 2026-12-14 22:18 "카카오의 업종 품질을 이용하고, 제안한 것으로 진행" (점검 문서 `claude/lead-industry-accuracy-2026-12-14.md`)

## SQL이 하는 일 (기존 데이터는 바꾸지 않음)

| 변경 | 내용 |
| --- | --- |
| 칸 추가 | `business_permit_leads.kakao_industry_checked_at` — 카카오에서 한 번 확인한 리드는 다시 부르지 않음 |
| 표 추가 | `lead_industry_backup_20261215` — 업종을 바꾸기 전 값(업종·태그·대상 여부·카카오 링크·카테고리)을 리드당 한 번 보관. RLS 켬, anon·authenticated 권한 없음 |

## 적용 뒤 데이터 변경 (대표 회사만, 기능 플래그 `LEAD_KAKAO_INDUSTRY`)

리드 화면의 "업종 카카오 기준 맞추기" 버튼(또는 관제탑)이 실행:

1. **표준 업종 다시 계산** — 저장된 카카오 카테고리·인허가 업태·상호로 표준 업종을 다시 계산(외부 호출 없음). 예: 중국식→중식, 까페→카페/디저트, 식육(숯불구이)→한식, 정종/대포집/소주방→주점, 카카오 "음식점 > 아시아음식 > …"→아시아음식.
2. **카카오에서 찾아 맞추기** — 카카오 업종이 없는 인허가 리드(대표 회사 영업 중 7,528건)를 상호·주소·좌표로 카카오 공식 검색. 같은 매장(거리·상호 기준)이고 음식점이면 카카오 업종으로 바꾸고 카카오 링크·카테고리 저장. 못 찾으면 확인 시각만 남김.

- 바꾸는 칸: `industry_primary`, `industry_tags`, (②만) `is_target_industry`, `kakao_category_name`, `kakao_place_url`(비어 있을 때만), `kakao_industry_checked_at`.
- 바꾸기 전 값은 모두 백업 표에 남음. 되돌리기 SQL이 백업 값으로 복원.

## 승인 문구

`fcmdvveqmcgtioelzqun 운영 DB에 20261215-lead-industry-kakao.sql 적용 및 대표 회사 리드 업종 카카오 보정 실행 승인`
