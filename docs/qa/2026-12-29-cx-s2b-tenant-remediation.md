# CX-S2b 공개 영업 링크에서 문의를 올바른 회사로 보내기

기준 main 28ad1e66, #2422 후속. 정적 심사만 수행했다. P2는 정책 정합성 점검, P3은 기존 방어 유지다. 공개 회사 선택은 직원 권한이 아니다. 타사 비공개 조회가 입증된 건은 없다.

|등급·메서드|파일:줄|이슈와 현재 통제|관제탑 최소 수정안|합성 합격 기준|
|---|---|---|---|---|
|P2 GET|domains/pricing/company-sales-link.ts:7, app/s/[code]/route.ts:23, app/c/[slug]/route.ts:8, lib/pricing/company-sales-link.ts:24|co-는 회사 식별자의 가역 표현이다. 짧은 이름은 서버 조회다. 영업 링크는 회사별 활성 검사 후 목적지를 결정한다.|아래 문의와 공개 가능 회사 판정을 공유한다. 링크 발급을 유발하는 ensureCompanyLink는 문의 조회에 호출하지 않는다.|허용 A의 코드와 이름은 같은 회사, 비허용 B·잘못된 값은 목적지 없음.|
|P2 POST|app/api/public/store-inquiries/route.ts:16, lib/store-inquiries.ts:60, lib/store-inquiries.ts:91|코드·이름 중 하나만 허용하고 문의 기능을 확인한다. 코드 분기는 회사 ID를 복원한다. 영업 링크 OFF·문의 ON이면 링크와 문의 정책이 갈릴 수 있다. 요청 회사 필드로 조회 권한을 부여하지 않는다.|영업 링크 전용 접수라면 companySalesLinkEnabled도 검사한다. 독립 문의가 허용되면 그 예외를 명시한다. 공개 코드 자체를 인증 증명으로 쓰지 않는다.|A 코드와 B 회사 필드를 섞어도 접수·알림은 A만, 둘 다 입력 또는 둘 다 누락 시 400 및 저장 0. 비허용 회사는 알림 0.|
|P3 GET|app/api/public/store-inquiries/route.ts:30, app/api/public/store-inquiries/route.ts:32, lib/store-inquiries.ts:170, lib/store-inquiries.ts:188|목록·내보내기·단건 모두 세션 회사와 manage_sales 필요. 단건은 회사와 문의 ID를 함께 제한한다.|기존 검사 유지. 공개 POST와 읽기 권한 분리 회귀만 추가한다.|미인증 401, 권한 부족 403, A 세션에서 B 문의의 연락처 및 목록 행 0.|
|P3 PATCH|app/api/public/store-inquiries/route.ts:49, app/api/public/store-inquiries/route.ts:55|관리 권한 확인 뒤 세션 회사와 요청 문의 ID를 전달한다. RPC 내부의 행 귀속은 별도 검토 대상이다.|회사와 문의가 동시에 맞을 때만 상태 변경하는지 격리 검증한다.|A 권한으로 B 문의를 지정하면 변경·후속 이벤트 0.|
|P2 POST|app/api/pricing-documents/shopping-cart/route.ts:32|문서 회사와 회원 회사 일치 후 회원 계정 장바구니를 읽는다. 동일 회사 타 지점의 문서 사용 정책은 미확정이다.|지점 지정 문서라면 문서 대상과 회원 거래처를 대조한다. 공용 문서는 유지한다.|A 지점 전용 문서를 B에서 사용해도 A 수량 미반환. 공용은 자기 수량만.|
|P2 GET|app/api/health/route.ts:8|공개 진단 응답에 운영 모드와 준비 점수가 포함된다.|외부 감시가 요구하는 필드 확인 후 상세를 관리자 진단으로 제한한다.|비회원에게 내부 진단 세부값 없이 정상·실패 판정 유지.|

관제탑은 먼저 독립 문의 허용 여부를 결정한 뒤 링크와 문의 경계만 한 PR에서 처리한다. 다른 두 P2는 별도 정책 결정 전까지 보류한다. 실제 서비스 호출이나 쓰기 없이 합성 요청과 모의 저장소만 사용한다.
