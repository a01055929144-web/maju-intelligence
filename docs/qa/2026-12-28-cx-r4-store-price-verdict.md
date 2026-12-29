# CX-R4 매장 확인과 가격 공개 판정

12/28 main 9e94e3a3 기준. 일반 카탈로그 공개 대기와 이미 받은 문서 열람은 별도다. 받은 단가표에 발행 가격이 보이는 것은 기존 계약과 일치한다.

- 20d4bbe9 격리 PG17. tests/sql/store-account-profile-ensure.pg17.test.sql의 #2376 신규 계정에 활성 점주 연결 후 현행 confirm_new_store_account_v1을 같은 회사에서 호출해 confirmed 전환과 확인 이벤트 1건을 확인했다. 타사 호출은 store_account_not_found로 거절됐다. 임시 최소 스키마에서 기존 거래처를 유지한 경로로, 다른 거래처로 병합하는 경우는 제외했다.
- 11189866 합성 Vitest 5파일 통과. tests/store-relation-home.test.ts에서 확인 전 일반 목록은 가격과 주문 링크가 없고 확인 후 카탈로그가 열린다. lib/store/07-store-relation-home.ts는 확인 분기 전에 받은 원본 문서를 읽는다. tests/store-portal-source-documents.test.ts의 원본 링크는 주문 권한을 추가하지 않는다.
- tests/storefront-published-price.test.ts는 발행 판매가, tests/storefront-catalog-price-source.test.ts는 배송일별 가격과 다른 매장의 거래처별 재조회, tests/storefront-catalog-price-visibility-route.test.ts는 비공개 금액 제거를 확인한다. 타사 문서와 링크는 분리된다. 확인 후 일반 가격이 발행가와 같다는 보장은 없다.
- 최신 main까지 관계 홈·원본 문서·storefront 조회 파일 차이 없음. 동일 품목의 확인 전 일반 가격은 비교값이 없어 차액 판정 보류. 운영 자료 접근 없이 합성 근거만 사용했다.

## 개업준비 상태 추가 판정

11189866의 CX-122 store_price_visible_v1 원문을 임시 PG17 최소 테이블에 설치해 상태별로 조회했다. 신규 대기 → 거래처 심사만 confirmed → 가격 공개만 추가 confirmed(여전히 registration_pending) 순서로 모두 비공개였다. 활성 계정에서 개업준비가 해소되고 가격 공개도 confirmed일 때 동일 회사·매장만 공개, 타사와 타 매장은 비공개였다. 상태 조합은 합성 입력이며 QR 화면에서 실제로 상태가 모두 전환된다는 증거는 아니다. 따라서 매장 확인 성공만으로 일반 가격이 열린다고 판정하지 않는다. 기존에 받은 문서 발행가는 별도다.
