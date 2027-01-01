# 2027-01-01 S-2 주문 품목 가격 출처

대표 승인 문구

`fcmdvveqmcgtioelzqun 운영 DB에 20261231-erp-s2-price-source.sql 적용 승인`

CX-00 · #2835 9a42e147e · 독립 PG17 합성 DB up·제약 거부·down 보호·down 확인. 재동기화 후 SQL 차이 없음.
운영 DRYRUN_OK 롤백 및 미잔류 확인 후 한 트랜잭션(lock_timeout 5s, admin_audit_logs)으로 적용. 검증 실패 시 커밋 중단.
커밋 후 읽기 확인에서 store_order_lines.catalog_price_source nullable text, store_order_lines_catalog_price_check 검증 완료, 감사 1건 확인.
과거 주문 소급 변경 없음. 복구 초안 #2835 docs/sql-drafts/20261231-erp-s2-price-source.down.sql (출처가 있으면 down 중단).
