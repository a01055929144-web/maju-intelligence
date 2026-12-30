# 파일럿 새 화면·광고 스위치 켜기 (12/31 00:0x)

- 대표 승인: 12/30 23:57 "1. 둘다켜 2. 다켜" (새 화면 스위치 파일럿 2곳 · 매장 제휴 광고 시범)
- 켬(production, plain, 값은 회사 ID만):
  - `STORE_ADS_COMPANY_IDS` 새로 만듦 = 비브 · 제이에스리테일 · 중앙식자재
  - `FEATURE_COMPANY_MOBILE_V1_COMPANY_IDS` = 제이에스리테일 + 중앙식자재(추가)
  - `FEATURE_STORE_ORDER_HISTORY_V2_COMPANY_IDS` = 제이에스리테일 + 중앙식자재(추가)
- 재배포: `32bf2cd3` → dpl_mraDjviqNUeEjtuHTU5iVzGaMYjR READY
- 남음: `FEATURE_MOBILE_SHELL_V2` · `FEATURE_STORE_HOME_V2` · `FEATURE_FIRST_ORDER_V2` · `FEATURE_NEW_STORE_REVIEW_V2`는 암호화 값이라 관제탑이 읽지 않음 → 대표 허락 후 값 확인하고 파일럿 2곳 추가
