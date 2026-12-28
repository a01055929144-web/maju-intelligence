# CX-S11 평택 첫 채우기 품질 판정

기준 b457f464. 중앙식자재 11,008곳과 제이에스리테일 44곳은 대조 목표치다. 실행 결과는 아직 없다.

근거: lib/store.ts:6858의 미병합 리드 조회와 저장 지문, 같은 파일 :8114 salesAreaPostgrestFilter의 행정구역 두 필드 OR, lib/store-inquiries.ts:149의 소속·좌표, tests/sql/customer-lead-link-v2.pg17.test.sql:12의 회사·행 UUID 형식. 회사별 영업 상태가 아닌 리드 행 기준이다.

승인된 담당자만 읽기 전용 환경에서 바인딩한다. $1·$2는 각각 중앙·비교 회사, $3·$4는 각 적재 시점에 확정한 대상 행 키 배열이다. $5는 기존 영업지역 설정과 동일한 평택 시 단위 표기 목록이다. 키와 지역 원문은 문서나 결과에 붙이지 않는다. 적재 명단이 없으면 역외 비율 판정은 보류한다. 지역으로 먼저 거르면 역외가 사라진다.

```sql
WITH scope(side, company, ids, target) AS (
  VALUES ('기준', $1::uuid, $3::uuid[], 11008),
         ('비교', $2::uuid, $4::uuid[], 44)
), leads AS (
  SELECT s.side, l.id,
    CASE WHEN l.administrative_area = ANY($5::text[])
           OR l.administrative_subarea = ANY($5::text[]) THEN '관내'
         WHEN nullif(trim(l.administrative_area),'') IS NULL
          AND nullif(trim(l.administrative_subarea),'') IS NULL THEN '미상'
         ELSE '역외' END AS area_kind,
    l.latitude IS NULL OR l.longitude IS NULL AS missing,
    nullif(trim(l.industry_raw),'') AS industry,
    regexp_replace(l.business_number,'[^0-9]','','g') AS digits,
    nullif(trim(l.canonical_fingerprint),'') AS fp
  FROM scope s JOIN public.business_permit_leads l
    ON l.company_id=s.company AND l.id=ANY(s.ids)
  WHERE l.merged_into_lead_id IS NULL AND $1::uuid <> $2::uuid
    AND cardinality($5::text[]) > 0
), keys AS (
  SELECT *, CASE WHEN length(digits)=10 THEN digits END AS biz FROM leads
), flags AS (
  SELECT a.*,
    count(*) OVER (PARTITION BY side,biz) AS bn,
    count(*) OVER (PARTITION BY side,fp) AS fn,
    EXISTS (SELECT 1 FROM keys b WHERE b.side<>a.side AND b.biz=a.biz) AS same_b,
    EXISTS (SELECT 1 FROM keys b WHERE b.side<>a.side AND b.fp=a.fp) AS same_f
  FROM keys a
), totals AS (
  SELECT s.side, s.target, count(f.id) AS n,
    count(*) FILTER (WHERE area_kind='역외') AS outside_n,
    count(*) FILTER (WHERE area_kind='미상') AS unknown_n,
    count(*) FILTER (WHERE missing) AS missing_n,
    count(f.id)-count(biz) AS no_biz, count(f.id)-count(fp) AS no_fp,
    count(DISTINCT biz) FILTER (WHERE bn>1) AS duplicate_biz_groups,
    count(DISTINCT fp) FILTER (WHERE fn>1) AS duplicate_fp_groups,
    count(biz)-count(DISTINCT biz) AS extra_biz,
    count(fp)-count(DISTINCT fp) AS extra_fp,
    count(*) FILTER (WHERE same_b) AS overlap_biz,
    count(*) FILTER (WHERE same_f) AS overlap_fp,
    count(*) FILTER (WHERE same_b OR same_f) AS overlap_either
  FROM scope s LEFT JOIN flags f USING(side) GROUP BY s.side,s.target
), dist AS (
  SELECT side,industry,count(*) AS qty FROM leads GROUP BY side,industry
), buckets AS (
  SELECT side, CASE WHEN industry IS NULL THEN '미분류' WHEN qty<5 THEN '소수 통합'
    ELSE '업종 ' || dense_rank() OVER (PARTITION BY side ORDER BY qty DESC,industry) END AS bucket,
    sum(qty) AS qty
  FROM dist GROUP BY side,industry,qty
), mix AS (
  SELECT side,bucket,sum(qty) AS cnt FROM buckets GROUP BY side,bucket
)
SELECT t.*, bool_and(n=target) OVER () AS both_counts_match,
  round(100.0*outside_n/nullif(n,0),2) AS outside_pct,
  round(100.0*missing_n/nullif(n,0),2) AS missing_pct,
  (SELECT jsonb_object_agg(bucket,cnt) FROM mix WHERE mix.side=t.side) AS industry_counts
FROM totals t ORDER BY side;
```

두 회사 모두 목표와 일치할 때만 해석한다. 좌표 한 축이라도 NULL이면 누락이다. 역외는 행정 표기 불일치 후보이며 경계 다각형 판정이 아니다. 미상은 분자에서 빼고 전체를 분모로 쓴다. 업종 순번은 회사별 빈도 순이며 원문을 반환하지 않는다. 사업자번호는 형식만 확인하고 빈 지문을 재생성하지 않는다. 중복 그룹과 첫 건 제외 초과 행을 구분한다. 비교 행에서 overlap_either가 양쪽 키 중 하나라도 맞은 비교 매장 수다. 두 키가 서로 다른 행을 가리킬 수도 있어 자동 병합 근거로 쓰지 않는다.
