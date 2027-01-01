# CRM-5 · 2027-01-01 KST · CX-00

승인 원문

```text
fcmdvveqmcgtioelzqun 운영 DB에
20270101-crm-5-subjects.sql 적용 승인
```

#2856 · 13f22925f · SQL blob 195e1430ab85c0721497d5029347512c16bdef93. 격리 PG17.12 합성 up·down·동시성·회사 격리·감사 실패 롤백 확인.
운영 DRYRUN_OK를 예외로 일으킨 뒤 테이블 두 개와 감사 기록이 남지 않음을 확인. 최신 CI·Stage A·schema-doc 통과 후 원본 트랜잭션 안에서 검증 실패 시 중단. lock_timeout 5초, statement_timeout 30초, admin_audit_logs 기록.
커밋 후 읽기 검증에서 crm_notes와 crm_subject_links 모두 RLS 활성, anon·authenticated·service_role 직접 조회/쓰기 차단, crm_subject_v1 실행은 service_role 허용·anon 및 authenticated 거부, db_migration_applied 1건 확인.
회사별 기능값은 변경하지 않았다. 복구 초안 docs/sql-drafts/20270101-crm-5-subjects.down.sql (#2856)은 데이터가 있으면 중단한다.
