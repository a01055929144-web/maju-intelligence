# 2026-12-27 리드 좌표(주소 숫자) 재정리 운영 적용 기록

- 파일: `docs/sql-drafts/20261227-lead-address-number-coordinates.sql` (sha256 `d3b164463efddf75ae81ae85dcf065e7cc8005ce1d7ce635262f861c2d035a9a`, main에서 확인)
- 되돌리기: `docs/sql-drafts/20261227-lead-address-number-coordinates.down.sql` (백업에서 복원, 그 뒤 새 좌표가 들어간 행은 안 건드림)
- 승인: 대표 2026-12-27 09:16 KST "fcmdvveqmcgtioelzqun 운영 DB에 20261227-lead-address-number-coordinates.sql 적용 승인"
- 적용: 관제탑(Claude Code) 09:2x KST, 한 트랜잭션 · `lock_timeout 5s` · 같은 트랜잭션에 `admin_audit_logs`(action `db_migration_applied`) 1건
- 원인 코드 수정: #2299(주소 속 "12, 1층"을 좌표로 읽던 `lib/tmap.ts` parseGeoPointFromText) — 적용 전 운영 배포 완료
- PG 시험: `tests/sql/lead-address-number-coordinates.pg17.test.sql` 로컬 통과

## 읽기 검증
| 항목 | 결과 |
|---|---|
| 적용 직전 한국 밖 좌표 행 | 145 (초안 작성 때 144 → 1행 늘어남) |
| 적용 뒤 한국 밖 좌표 행 | 0 |
| 백업 표 `business_permit_leads_coord_backup_20261227` 행 | 145 |
| 감사 기록 | 1 |
| 백업 표 RLS / anon select | 켜짐 / 없음 |

## 뒤따른 조치
- 백업 표 `_20261221`·`_20261227`은 1주 뒤(01/03) 한국 밖 좌표가 다시 생기지 않았는지 확인하고 대표 승인을 받아 지운다.
