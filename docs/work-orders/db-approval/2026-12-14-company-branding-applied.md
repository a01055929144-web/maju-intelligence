# 회사 짧은 영업 링크·로고·회사 자료함 — 운영 적용 기록 (2026-12-14)

- 승인: 대표 12/14 11:55 KST — "fcmdvveqmcgtioelzqun 운영 DB에 20261214-company-branding.sql 수정본(sha256 ef893b3e7322) 적용 승인"
- 적용자: 관제탑. 승인 묶음: [2026-12-14-company-branding-approval-packet.md](2026-12-14-company-branding-approval-packet.md)
- 적용 본문 = 브랜치 원본(sha256 일치 확인) + 감사 1줄 + commit, 한 트랜잭션(lock_timeout 5s)
- 적용 직전: 칸·표 모두 없음

| 파일 | up sha256 | migration(version · name) |
|---|---|---|
| `docs/sql-drafts/20261214-company-branding.sql` | `ef893b3e73224224cb666f6384de29cccbab938d468372d272928902c607f491` | `20261214025604 company_branding_approved_20261214` |

## 적용 뒤 읽기 검증
| 확인 | 기대 | 결과 |
|---|---|---|
| 칸 2개(sales_link_slug, logo_path) | 2 | 2 |
| company_documents 표 · RLS | 있음 · 켜짐 | 있음 · 켜짐 |
| anon / authenticated 읽기 | 불가 / 불가 | 불가 / 불가 |
| 인덱스 2 · 제약 1 | 2 · 1 | 2 · 1 |
| 이름이 정해진 회사 | 0 (변화 없음) | 0 |
| 감사 기록 | 1 | 1 |

## 다음
병합·배포 → 대표 회사 sales_link_slug='js'(대표 결정) → FEATURE_COMPANY_LOGO / FEATURE_COMPANY_DOCUMENTS 대표 회사.
## 되돌리기
`20261214-company-branding.down.sql`. 옛 /s/co-… 링크 영향 없음.
