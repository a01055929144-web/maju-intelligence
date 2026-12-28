# CX-R4 매장과 거래처의 행정동 확인 제안

6198f384 이후 c9156e80에서 대조. 공통(기본) 전 고객사 대상, 회사 전용 예외와 돈 기능 변경 없음. 관제탑 #2463 d7f5ef9d의 읽기 검토다.

|대상|저장 근거|필요한 조회|
|---|---|---|
|거래처|lib/store.ts:4158은 normalized_customers의 회사별 미병합 행에 latitude·longitude·geocoded_address를 읽는다. lib/pricing/store-delivery-info-read.ts:24는 delivery_base_address와 delivery_address_detail을 읽는다.|현재 배송지와 일치하는 유효 좌표 쌍이면 행정동 조회 1회. 없거나 오래됐으면 배송 기본 주소로 좌표를 구한 뒤 행정동 조회 총 2회.|
|매장|docs/sql-drafts/20261111-CX-10-store-profiles.sql:15–32의 store_profiles에는 base_address·address_detail이 있고 위경도 열은 정의되지 않았다. lib/admin-store-directory.ts:23도 기본 주소를 읽는다. 후속 초안에서 해당 테이블 좌표 열 추가 근거를 찾지 못했다.|기본 주소로 좌표를 구하고 그 좌표로 행정동 조회 총 2회. 좌표는 요청 안에서만 유지한다. 거래처 배송지를 매장 주소로 대체하지 않는다.|

docs/sql-drafts/20261229-administrative-dong.sql:10–13은 두 대상의 administrative_dong을 nullable 2~60자로 정의한다. administrative_subarea는 구이며 동 대체값으로 쓰지 않는다. lib/admin-store-directory.ts:25의 store_accounts에서 회사와 store_profile_id를 대조한다. 여러 회사에 연결된 매장은 동일 프로필 기준 한 번만 판정하며 회사별 거래처 주소는 별개다.

1. 동이 비어 있는 대상만 고른다. 주소와 좌표가 모두 없거나 주소 후보가 여러 곳이면 미확정으로 남긴다. 좌표 한 축만 있으면 두 축을 새로 구한다.
2. lib/kakao-address-geocode.ts:4의 주소 검색은 기본 주소만 사용한다. lib/kakao-region-dong.ts:8–20에서 경도 x, 위도 y로 조회해 H의 region_3depth_name만 사용한다. 법정동만 있거나 상위 지역이 불일치하면 보류한다. 호출 수는 재시도 제외 기준이다.
3. 관제탑은 기존 15분 작업의 잔여 호출량 안에서 처리하고 주소 변경·기존 값 선점 시 결과를 폐기한다. 회사별 대상·성공·모호·실패 건수만 기록한다.

합성 인계 기준: 유효 좌표 1회, 주소만 2회, 주소와 좌표 모두 없음 0회, 기존 동 있음 0회, 타사 연결 제외, 동명 타 지역 제외, H가 없는 응답 보류. 이번 문서는 코드·스키마 정적 대조이며 실제 외부 조회 및 데이터 갱신은 하지 않았다.

## #2463 구현 대조

lib/gov-area-backfill.ts의 fillCustomerAndStoreDong은 거래처와 매장 각 200행까지 동이 없는 행을 고른다. 거래처는 위도가 있는 경우만 H 조회 후 회사·행·동 미설정으로 한정한다. 주소만 있는 거래처는 이 함수에 들어오지 않으므로 기존 좌표 보완 선행 여부를 별도로 확인한다. 경도가 비어 있으면 숫자 변환 전에 제외할 것을 권한다. 매장은 기본 주소 검색 뒤 H 조회, 프로필 키와 빈 동 조건으로 반영한다. API 경로는 app/api/cron/gov-backfill/route.ts이며 주기는 .github/workflows/gov-sync-schedule.yml을 따른다. 앞의 주소 변경 검사와 두 축 유효성은 제안이며 검증 완료로 세지 않는다.
