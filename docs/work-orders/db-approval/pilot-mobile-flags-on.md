# 파일럿 모바일 스위치 켜기 (12/31 16:1x)

대표 "권장사항으로 진행해"(12/31 16:09). 대상: 제이에스리테일 · 중앙식자재(production). 값은 회사 id 목록뿐.

| 스위치 | 이전 | 이후 | 비고 |
|---|---|---|---|
| `FEATURE_MOBILE_SHELL_V2_COMPANY_IDS` | 있음(목록이 잘려 id 확인 불가) | 제이에스 · 중앙 | 덮어씀(upsert) |
| `FEATURE_STORE_MOBILE_ORDER_PAGES_COMPANY_IDS` | 있음(동일) | 제이에스 · 중앙 | 덮어씀(upsert) |
| `FEATURE_STORE_HOME_V2_COMPANY_IDS` | 제이에스 | 제이에스 · 중앙 | 값 확인 후 추가 |
| `FEATURE_FIRST_ORDER_V2_COMPANY_IDS` | 제이에스 | 제이에스 · 중앙 | 값 확인 후 추가 |
| `FEATURE_STORE_MOBILE_COMMON_COMPANY_IDS` | 없음 | 제이에스 · 중앙 | `STORE_MOBILE_COMMON_ENABLED`는 켜지 않음 → 효과 없음(옛 모바일 주문 경로, 주문 페이지 스위치가 우선) |
| `FEATURE_COMPANY_MOBILE_V1_COMPANY_IDS` | 제이에스 · 중앙 | 그대로 | |

되돌리기: 각 값을 이전 값으로(덮어쓴 2개는 '제이에스'만 남기면 이전 동작과 같거나 더 좁음). 재배포 필요.
참고: 대표 계정은 제이에스·비브·중앙 3곳 소속 — 비브로 들어가 있으면 모바일 새 화면이 안 보임(비브는 대상 아님).
