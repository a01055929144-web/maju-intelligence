# F2-m 웹 푸시 Draft — 운영 미적용

Ponytail: 표준 `web-push`로 암호화/VAPID를 처리하고 자체 암호 구현은 하지 않는다. 기존 등록·manifest·서비스 워커 경로는 main e0a2fb8에서 검색 결과 없어서 push 전용 worker 1개를 추가했다. fetch 가로채기/캐싱 없음.

Owner Domain: order. Related: organization(회사/직원 권한). subscriptions와 deliveries는 서비스 전용, anon/authenticated 권한 없음+RLS. API는 로그인 회사·사용자만 사용하고 활성 회사 직원 권한을 다시 확인한다. endpoint 호스트 제한으로 임의 서버 요청을 막고 다른 계정의 endpoint를 덮어쓰지 않는다.

## 준비한 경계

- `/orders/notifications`: 사용자 클릭 후 권한 요청·켜기/끄기, 아이폰 홈 화면 추가 그림과 순서. PC1440/390 합성 UI와 실제 worker 이벤트를 시험한다. OS/실기기 수신 증거는 아니다.
- `/api/customer/order-push`: 구독 저장·삭제. 본문 company/user 무시, 세션 범위, same-origin 쓰기. 구독 URL/키 응답·로그 금지. 필요한 공개 VAPID 키만 인증된 GET에서 브라우저에 전달한다.
- SQL 초안/down/PG17: CX-157 `store_order_change_events`의 created/reopened만 outbox로 복사. 회사별 구독, event/device 유일성, 임대 claim, 오류 최대5회, 원본 주문 행 변경 없음. down은 구독/이력 남으면 중단. SQL 적용 즉시 트리거가 생기므로 대표 승인 필요.
- `dispatchOrderPush(companyId)`: 서버 전용 발송 훅. 회사 플래그·활성 직원/계정·구독 만료 재확인. 404/410 구독 삭제, 실패 임대 만료 후 재시도. 매장·배송일·품목 수·현재 합계(시세 별도) 알림. 한 호출20건, 민감 provider 오류는 로그하지 않음.

## 미완료 선행 — 병합/활성화 전에 해결

1. Claude Code 잠긴 주문 API가 **커밋 성공 뒤** Next `after(() => dispatchOrderPush(verifiedCompanyId))`를 호출해야 한다. 현재 어떤 주문 경로에도 연결하지 않았다. 실패한 주문·멱등 재시도에서는 큐 중복 없음, 미확인 회사 ID는 전달 금지. 적체20건 초과·실패 재시도 실행 주체도 확정 필요. 정기 실행 설정은 추가하지 않았다. **30초 실수신 완료 주장 불가**.
2. 알림 클릭 URL `/orders?orderId=...`에서 같은 회사 주문 상세를 여는 연결은 잠긴 order-inbox 담당자 소유다. 현재 상세 자동 열기는 미구현이며 주문 관리 접근 시 기존 로그인·회사 권한이 적용된다. 다른 회사 ID면 상세 비노출 회귀 필요.
3. 공유 기기 로그아웃/계정 전환 시 해당 구독 해제 경계를 담당자와 연결해야 한다. 현재 화면의 끄기는 서버 삭제 후 브라우저 unsubscribe. UI 첫 상태는 브라우저 endpoint의 SHA-256으로 자기 회사·사용자의 서버 enabled/만료 상태를 대조한다(원본 URL은 GET에 보내지 않음). 로그아웃/전환 해제 연결은 남아 있다. 활성화 전 차단 항목으로 남긴다.
4. 실제 VAPID·운영 SQL·대표 회사 allowlist가 없다. 아이폰 실제 설치/알림과 Android30초 수신·클릭·로그인 후 상세를 대표 승인 환경에서 확인해야 한다. 현재 SVG manifest icon의 iOS 설치 호환도 실기기 미확인.

## 설정 이름 — 값 미등록

`FEATURE_ORDER_WEB_PUSH_COMPANY_IDS`(대표 회사만), `ORDER_PUSH_VAPID_PUBLIC_KEY`, `ORDER_PUSH_VAPID_PRIVATE_KEY`, `ORDER_PUSH_VAPID_SUBJECT`. 운영/Vercel 값 등록·생성·노출 없음. 실제 설정을 하지 않았으므로 공유 owner-change-later 문서는 수정하지 않았다. 승인 뒤 총괄방이 이름·설정시각·변경방법만 기록한다. SMS/SOLAPI 사용 없음.

## 검증

로컬 npm/빌드 미실행. 원격 CI의 tsc/lint/build/unit, 전용 격리 PG17·PC1440/390 설정/worker 시험 결과를 PR에 기록한다. 합성 provider 대역만 사용하며 실제 푸시 네트워크/운영 구독/주문 제출 없음.

참고: https://github.com/web-push-libs/web-push · https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe · https://supabase.com/docs/guides/database/postgres/row-level-security
