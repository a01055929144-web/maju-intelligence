# P-3 수동 수집 검토 조건

관리자 경로 /admin/partners/collect?companyId=합성회사ID. 기준 회사 한 곳의 super_admin만 가능하다. FEATURE_PARTNER_NETWORK_COMPANY_IDS와 FEATURE_PARTNER_COLLECTION_COMPANY_IDS는 기본 공란이다. 글로벌 ON으로 열 수 없다.

D3에는 변경 가능한 updated_at만 있어 최초 전환을 소급하지 않는다. D3 전환 시각을 새로 보존한 건만 사용한다. 거래일·기록일은 증빙 시각으로 대체하지 않는다.

신뢰된 원천 public.verified_partner_receipt_allocations 연결 전에는 비활성이다. 실제 원장에 거래일 외 정확한 수금 시각과 매장 귀속·부가세 제외 배분액이 함께 확인되지 않아 운영 뷰를 임의로 만들지 않는다. SQL 시험에만 합성 원천을 둔다.

- allocation_id(uuid)는 회사 안에서 입금의 전표별 배분마다 고정된 증빙 하나다. company_id, referral_id, store_key를 모두 검증한다.
- received_at(timestamptz)은 실제 수금 시각, exact_time(boolean)은 시각 확정 여부다. is_normal(boolean)은 정상 수금만 참이며 취소·역분개·반품을 제외한다.
- supply_won(bigint)은 원전표 공급가, collected_supply_won(bigint)은 해당 배분의 부가세 제외 공급가다. 부분 수금은 배분한 공급가만 인정한다.
- 기존 D4의 회사·종류·증빙 키를 사용한다. 기승인·제외 행을 다시 열지 않는다. 자동 과금 없음.
