# 2027-01-01 20:10 관제탑(Claude Code) → Codex 인계 — 병합·배포까지 Codex가 진행

대표 지시(1/1 20:06): "코덱스한테 배포까지 진행시키자". 관제탑 토큰이 적어 당분간 **Codex 총괄방이 검토·병합·배포**를 맡는다.
규칙 원문은 CLAUDE.md · AGENTS.md · docs/dispatch/README.md. 여기에는 지금 상태와 순서만 적는다.

## 1. 지금 상태
- main `fff963ab`(이 문서 PR 병합 전 기준). 운영 = `af9f67e7`(1/1 19:05). 운영 뒤 병합: #2837 매장 전환(왼쪽 상단 매장명 ▾) · #2840 AD-6 관리자 홈 · #2838 AD-7 시험 · #2845 S-15 부품 · #2842 기록.
- 운영 DB 1/1 18:35: `company_store_price_policy` — 제이에스·중앙 '카카오 가입 즉시 가격 공개' 켬(기록 docs/work-orders/db-approval/20270101-store-price-open-on-signup.md).
- 주문 알림 정기 발송: #2833으로 503 해결(기능 묶음 기준선 전역화). 실패하면 먼저 `lib/feature-profiles-runtime.ts` 기준선 확인.
- 확인 대기(대표): 매장 홈에서 전체 상품 단가·주문 / 비브 '받은 상담' 평택 건 수락→종료.

## 2. 병합 담당(Codex 총괄방 CX-00)
각 PR: ① CI 전체 초록 ② 본문 첫 줄 Ponytail ③ 지시서 Files 밖 수정 없음 ④ 관제탑 전용 파일(lib/store.ts·지도·permit-leads-view·lib/customer-navigation.ts·AGENTS.md·package.json·lockfile·.github/**·docs/backend/*) 변경은 **이 인계 기간에 한해 CX-00이 직접 검토 후 허용**(스키마 문서는 `node scripts/gen-schema-doc.mjs` 재생성만) ⑤ 디자인 ratchet 통과 ⑥ 가상 데이터만 → squash 병합.
충돌 나면 먼저 병합된 main 기준으로 작성 방이 다시 맞춘다.

## 3. 배포 담당(대표 "배포해" 지시가 있을 때, 또는 장애 수정 단독)
1. 현황판 잠금(docs/dispatch/README.md 배포 담당 순서) 2. main CI 초록 확인 3. Vercel production 배포(main sha 지정, 자동 배포는 꺼져 있음) 4. 스모크 `/login` `/dashboard` `/leads` `/revenue/pricing/*` `/revenue/products` `/store` + 런타임 오류 10분 0건 5. 회귀 시 직전 READY로 되돌리기 6. 기록(현황판·이 문서 표).
- 06:00–07:30 KST 운영 데이터 변경 금지. 병합된 건을 모아 한 번에(장애 수정만 단독).

## 4. 운영 DB
초안(docs/sql-drafts) + down + PG17 시험 → 운영 되돌리는 시험(`do $$ … raise exception 'DRYRUN_OK' $$`) → 대표 승인 문구 `fcmdvveqmcgtioelzqun 운영 DB에 <파일>.sql 적용 승인` → 승인 받은 방이 한 트랜잭션(lock_timeout 5s + admin_audit_logs)으로 적용 → 읽기 검증 → docs/work-orders/db-approval/ 기록.
대기 중: D4 #2813(20270101-d4-review) · P-3 #2831(20261231-p3-collect) · S-2 #2835(20261231-erp-s2-price-source) · P-8 #2826(다시 설계 중).

## 5. 남은 작업(지시서)
| 코드 | 방 | 내용 | 상태 |
|---|---|---|---|
| S-14 | OPS 05 | 매장 홈 단순화: 단가표 카드·가격 전 목록 제거, 홈 = 주문하기(전체 상품 검색+단가) → 제휴 혜택(S-15 부품 `components/store/store-home-benefits.tsx` 끼우기) → 최근 주문·마감·입금 계좌, 로그인 전 문구 '원가관리' 제거 | 시작 전 |
| S-16 | OPS 07 | 모바일 390 카테고리·레시피·내 묶음 탭 | #2846 초안 |
| AD-3 (+P-6) | OPS 07 | 제휴업체 탭·옛 주소 redirect·건당 금액 열 제거 | #2834 재제출 |
| P-5 | OPS 07 | 모바일 상단 현재 회사·전환 | #2841 초안 |
| ERP11 | ERP 11 | 가입 직후 단가 검색·주문 e2e | #2844 초안(통과) |
| ERP12 | ERP 12 | 관리자 '가입 즉시 가격 공개' 토글 + 가격 공개 확인 화면 안내 | 시작 전 |
| S-17 | ERP 09 | 매장 화면 390·1440 layout 고정 | S-14·16 뒤 |
| D4 / P-3 / S-2 | ERP 13 | 정산·귀속·단가표 밖 품목 — SQL 승인 순서 | 검토 대기 |
| P-8 | ERP 13 → OPS 06 | 리드 1 ↔ 같은 사업자번호 거래처 N 연결 표 + 읽기 함수 → 화면 | 재설계 |
| 보류 | — | ERP-11 #2778 · ERP-16 #2764 · ERP-36 #2752 · ERP-49 #2745 (P2) | 손대지 않음 |

## 6. 다음 차수 후보(R31, S-14·16·AD-3 끝난 뒤)
1. 파일럿 실사용 점검: 제이에스·중앙 매장 1곳씩 카카오 가입 → 단가 검색 → 주문 → 고객사 주문 관리 → 출고 준비까지 한 흐름 e2e(가상) + 운영 읽기 확인.
2. 제휴 정산 월 마감 리허설: D4 적용 뒤 12월분 귀속 후보 0건/1건 상황 점검, 명세 CSV.
3. 관리자 '마주' 고객사 비교표: 고객사별 매장 수·주문 수·문의 처리율(AD-8 확장).
4. 큰 파일 분리 시작(Strangler): `lib/store.ts`에서 매장 가격 공개·카탈로그 읽기를 domains/store로 이동(동작 변경 없음, 시험 먼저).
5. 정기 발송 실패 원인 기록: cron route catch에서 오류 코드만 console.error(값·비밀 금지).

## 7. 금지(그대로)
비밀값 출력 금지 · 실제 번호/개인정보를 시험·캡처·PR에 넣지 않기 · 단체 문자/스크래핑 금지 · main 직접 커밋 금지 · 기능 스위치 기본 OFF(대표 회사 외·돈 기능 켜기는 대표 승인).

## 8. CX-00 배포 이력 (KST)

| 시각 | 운영 SHA · READY | 포함 PR | 확인 |
|---|---|---|---|
| 1/1 20:50 | d2ee60bb · dpl_3tjUpmkNebu6CcmVbzRDUUhbtZxh | #2837 #2840 #2838 #2845 등 | #2851 · 오류 10분 0건 |
| 1/1 22:26 | 37c83f657 · dpl_766VNWzkRD7MJkpr7KNZQYBpVLmS | #2834 #2844 #2841 #2846 | #2857 · 6경로 390/1440, 오류 10분 0건. 대표 로그인 단가·매장 전환 대기 |

| 1/2 00:34:59 | a2a36729e · dpl_5n8sabx2qEmsfXT3qbbxkzZ3SfyE | #2855 #2848 #2835 #2856 #2831 #2813 #2826 #2852 #2849 #2861 | #2865 · 21경로 및 390·1440, 10분 오류 0건. 단가표 기간 경과로 공개 링크 404(직전 동일). 대표 확인 대기 |

| 1/3 00:59:52 | 864680ca3 · dpl_GYy1rt8Uj24LhAonnHNwJXiRCyXs | #2870 #2874 #2877 #2878 #2880 #2864 #2888 #2890 | #2891 · 비로그인 23경로, 390·1440, 10분 오류 0건. /c/js 만료. BUG-7 연결 대기 |

D4 · P-3 · S-2 · CRM-5 · P-8 운영 적용 후 읽기 검증 완료. 수금 배분 뷰 미연결로 P-3 수집은 비활성. 기록은 docs/work-orders/db-approval/ 참조.
