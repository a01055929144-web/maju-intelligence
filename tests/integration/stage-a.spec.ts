import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import * as XLSX from 'xlsx';
import { buildCatalogPreview } from '../../domains/product/catalog-import';
import { kstToday } from '../../domains/shared/kst-date';

const company = '00000000-0000-4000-8000-000000000001';
// 앱은 날짜 없는 줄을 한국 '오늘'(kstToday)로 저장한다(#780) → 시험도 같은 기준. UTC로 구하면 한국 00~09시에 하루 어긋나 매입 이력 합계가 어긋난다.
const date = process.env.STAGE_A_TEST_DATE || kstToday();
const priorDate = new Date(Date.parse(date+'T00:00:00Z')-172800000).toISOString().slice(0,10);
// Keep product/date conflict groups intact. The two requests must retain every source line.
const earlierDay = new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString().slice(0,10);
const productDay = (i: number) => i < 400 ? earlierDay : date;
const units = ['EA','BOX','봉','병'];
type Product = { catalog_code: string; code: string; id: string; cost: string; date: string | null; purchase_unit: string; sales_unit: string | null; price: string };
type State = { products_count: number; unpriced: number; receipts: number; batches: number; price_runs: number; corrections: number; other_cost: string;
  receipt_min_date: string | null; receipt_max_date: string | null;
  batch: null | { id: string; status: string; row_count: number; history_only_product_count: number; recalc_run_id: string | null }; items: Product[] };
function db(action: string, value?: number, input?: unknown) {
  return execFileSync(process.execPath, ['scripts/stage-a-test-db.mjs', action, ...(value === undefined ? [] : [String(value)])], {
    encoding: 'utf8', timeout: 60_000, maxBuffer: 8_000_000, input: input === undefined ? undefined : JSON.stringify(input)
  }).trim();
}
const state = () => JSON.parse(db('state')) as State;
const code = (i: number) => `ERP-${String(i+1).padStart(4,'0')}`;
const name = (i: number, existing: number) => i < existing ? `합성 기존 품목 ${i+1}` : `검증 신규 제트 ${i+1}`;
const chosenCost = (i: number, existing: number) => i >= existing ? 90 : [150,80,100][i%3];
function syntheticFile(existing: number) {
  const header = ['ERP 코드','품목','규격','단위','구매일','단가','수량','공급가액','부가세','합계','매입처'];
  const rows = Array.from({length:3417},(_,index)=>{
    const i=index%745, occurrence=Math.floor(index/745), quantity=index%3+1;
    const cost=chosenCost(i,existing)+(i<188 && occurrence>0 ? 20 : 0);
    return [code(i),name(i,existing),'1kg',index<1552?'':units[i%4],productDay(i),cost,quantity,cost*quantity,cost*quantity/10,cost*quantity*11/10,'합성 매입처'];
  });
  const workbook=XLSX.utils.book_new();
  const sheet=XLSX.utils.aoa_to_sheet([header,...rows]);
  rows.forEach((_,index)=> { sheet[XLSX.utils.encode_cell({r:index+1,c:4})]={t:'d',v:new Date(String(rows[index][4])+'T00:00:00Z'),z:'yyyy-mm-dd'}; });
  XLSX.utils.book_append_sheet(workbook,sheet,'합성 매입');
  return { rows, buffer: XLSX.write(workbook,{type:'buffer',bookType:'xlsx',cellDates:true}) as Buffer };
}
function historyOnlyFile(twoDays=false) {
  const header = 'ERP 코드,품목,규격,단위,단가';
  const rows = Array.from({length:3389},(_,index)=>{
    const i=index<741?index:index<929?index-741:(index-929)%741;
    const cost=i<188 && index>=741 && index<929?120:100;
    return `${code(i)},${name(i,741)},1kg,${units[i%4]},${cost}`;
  });
  for(let i=0;i<28;i++) rows.push(`MISS-${i%4+1},검증 미연결 ${i%4+1},1kg,EA,100`);
  if (twoDays) {
    // Keep all 3,389 matched lines. Undo must restore the most recent day only.
    const dated = rows.map((row, index) => row + (index < 889 ? ',2026-11-01' : ',2026-11-02'));
    return Buffer.from(header + ',구매일\n' + dated.join('\n'),'utf8');
  }
  return Buffer.from(`${header}\n${rows.join('\n')}`,'utf8');
}

// These are real Next APIs -> prefix gateway -> PostgREST -> disposable PG17.
// No core endpoint is fulfilled with a mock response.
for (const scenario of [{width:1280,existing:741,held:0},{width:390,existing:741,held:10},{width:390,existing:0,held:10}]) {
  test(`Stage A real API PG17 rows=3417 conflicts=188 emptyUnits=1552 width=${scenario.width} existing=${scenario.existing}`, async ({page,request},info)=>{
    db('seed',scenario.existing);
    await page.setViewportSize({width:scenario.width,height:900});
    await page.route('**/*',route=>new URL(route.request().url()).host==='127.0.0.1:3101'?route.continue():route.abort());
    expect((await request.get(`/api/price-sheets/costs/date-batches?companyId=${company}`)).status()).toBe(401);
    const login=await page.request.post('/api/customer/login',{data:{email:'ci-owner@example.test',password:process.env.STAGE_A_OWNER_PASSWORD!}});
    expect(login.status()).toBe(200);
    const owner=(await page.context().cookies()).find(cookie=>cookie.name==='maju_customer_session')!;
    expect(owner).toBeTruthy();
    const decoded=JSON.parse(Buffer.from(owner.value.split('.')[0],'base64url').toString('utf8'));
    const member=Buffer.from(JSON.stringify({...decoded,role:'member',workspaceRole:'member'})).toString('base64url');
    const signature=createHash('sha256').update(`${member}.${process.env.STAGE_A_SESSION_SECRET}`).digest('hex');
    await page.context().addCookies([{...owner,value:`${member}.${signature}`}]);
    expect((await page.request.get(`/api/price-sheets/costs/date-batches?companyId=${company}`)).status()).toBe(403);
    await page.goto(`/revenue/pricing?companyId=${company}`);
    await expect(page.getByRole('heading',{name:'요청하신 화면을 찾을 수 없습니다',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:'로그인 화면',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:/③ 저장/})).toHaveCount(0);
    await page.context().addCookies([owner]);
    const bad=await page.request.post('/api/price-sheets/costs/date-batches',{data:{action:'save',companyId:company,batchId:randomUUID(),receiptDate:date,fileName:'scope-check.xlsx',rows:[{
      productId:'20000000-0000-4000-8000-000000999999',priceDate:date,cost:1,selectedSourceRowNumber:2,priceSelected:true,priceHeld:false,
      lineKey:'scope-probe',productName:'Scope probe',spec:'',unit:'EA',supplierName:'',erpCode:'',unitPrice:1,priceIncludesVat:false,rawValues:['synthetic']
    }]}});
    expect(bad.status()).toBe(409); expect(state().batches).toBe(0); expect(Number(state().other_cost)).toBe(999);
    expect((await page.request.post('/api/price-sheets/costs',{data:{companyId:company,changes:[]}})).status()).toBe(409);
    expect((await page.request.post(`/api/price-sheets?companyId=${company}`,{data:{action:'defaults',margin:20,rounding:10}})).status()).toBe(200);
    expect((await page.request.post(`/api/price-sheets?companyId=${company}`,{data:{action:'recalculate'}})).status()).toBe(200);
    const initial=state();
    const finalPicks = new Set<number>();
    const writes: Array<{id:string;action:string;digest:string;rows:number}>=[];
    let standalonePricingWrites=0;
    page.on('request',req=>{
      if(req.method()!=='POST')return;
      const path=new URL(req.url()).pathname;
      if(path==='/api/price-sheets/costs/date-batches') {
        const body=req.postDataJSON();
        for (const row of body.rows ?? []) if (row.priceSelected) finalPicks.add(row.selectedSourceRowNumber);
        writes.push({id:body.batchId,action:body.action,digest:createHash('sha256').update(req.postData()!).digest('hex'),rows:body.rows?.length||0});
      }
      if(path==='/api/price-sheets')standalonePricingWrites++;
    });
    await page.goto(`/revenue/pricing?companyId=${company}`);
    await expect(page.getByRole('button',{name:'① 엑셀 올리기',exact:true})).toBeEnabled();
    if (!scenario.existing) await expect(page.getByText('상품이 없습니다. 엑셀을 올리거나 상품관리에서 상품을 등록해 주세요.',{exact:true})).toBeVisible();
    const file=syntheticFile(scenario.existing);
    await page.locator('input[type="file"]').setInputFiles({name:'stage-a-synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:file.buffer});
    const preview=page.getByRole('region',{name:'업로드 적용일과 단가 확인',exact:true});
    await expect(page.getByRole('radio',{name:'현재 매입가 변경',exact:true})).toBeChecked();
    await expect(preview).toContainText('정리 필요 188개');
    const conflicts=page.getByRole('region',{name:'상이 단가 선택',exact:true});
    const customerRows: number[] = [];
    let chosen=0;
    while(chosen<188) {
      const count=Math.min(100,188-chosen);
      const groups=conflicts.locator('tbody tr, li').filter({has:page.getByRole('button',{name:/^원본 /})});
      await expect(groups).toHaveCount(count);
      for(let index=0;index<count;index++) {
        const group=groups.nth(index);
        if(chosen<scenario.held) await group.getByRole('button',{name:'이번엔 보류',exact:true}).click();
        else {
          const pick=group.getByRole('button',{name:/^원본 /}).first();
          const source=Number((await pick.innerText()).match(/^원본 (\d+)행/)?.[1]);
          expect(Number.isInteger(source)).toBe(true);
          customerRows.push(source);
          await pick.click();
        }
        chosen++;
      }
      if(chosen<188)await conflicts.getByRole('button',{name:'다음',exact:true}).click();
    }
    await expect(preview).toContainText('정리 필요 0개');
    await page.getByRole('button',{name:/^② 열 확인하고 상품 연결/}).click();
    await page.getByRole('button',{name:/③ 저장/}).click();
    const review=page.getByRole('region',{name:'저장 전 적용일 확인',exact:true});
    await expect(review).toContainText('매입 이력 3417행');
    await expect(review).toContainText('단위 미기재 1552행');
    if (!scenario.existing) {
      await review.getByRole('combobox',{name:'저장 전 일괄 입력할 단위',exact:true}).fill('EA');
      await review.getByRole('button',{name:'빈 단위 모두 넣기',exact:true}).click();
      await expect(review.getByRole('status',{name:'저장 차단 오류 행',exact:true})).toHaveCount(0);
    }
    const priceJumps=page.getByRole('region',{name:'급변 매입가 확인',exact:true});
    while(await priceJumps.getByRole('button',{name:'맞음',exact:true}).count())
      await priceJumps.getByRole('button',{name:'맞음',exact:true}).first().click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:info.outputPath('real-stage-a-review.png'),fullPage:true});
    db('fail-on');
    await review.getByRole('button',{name:'확인한 날짜로 저장',exact:true}).click();
    await expect(page.getByRole('alert').filter({hasText:'날짜별 매입가 처리가 완료되지 않았습니다'})).toBeVisible();
    const failed=state();
    expect(failed.products_count).toBe(745); expect(failed.unpriced).toBe(745-scenario.existing);
    expect(failed.receipts).toBe(0); expect(failed.batches).toBe(0); expect(failed.price_runs).toBe(initial.price_runs);
    expect(Number(failed.other_cost)).toBe(999);
    expect(writes).toHaveLength(1);
    db('fail-off');
    const started=Date.now();
    // A failed first date is retried with the same id and body, not a new upload.
    const retry = review.getByRole('button',{name:'1번째 묶음부터 다시 저장',exact:true});
    await expect(retry).toBeEnabled({timeout: 15_000});
    await retry.click();
    const result=page.getByRole('region',{name:'매입가 저장 결과',exact:true});
    await expect(result).toBeVisible();
    const saved=state(), beforeById=new Map(failed.items.map(item=>[item.id,item]));
    const changedIds=new Set(saved.items.filter(item=>{
      const before=beforeById.get(item.id);
      return before && (before.cost!==item.cost || before.date!==item.date);
    }).map(item=>item.id));
    const expectedChanged=changedIds.size;
    const expectedHistoryOnly=745-expectedChanged;
    await expect(result).toContainText(`현재 매입가 변경 ${expectedChanged}품목 / 이력만 ${expectedHistoryOnly}품목`);
    expect(writes).toHaveLength(3); expect(writes[1]).toEqual(writes[0]);
    expect(writes.map(w=>w.rows)).toEqual([2000,2000,1417]);
    expect(writes[2].id).not.toBe(writes[0].id);
    expect(saved.products_count).toBe(745); expect(saved.receipts).toBe(3417); expect(saved.batches).toBe(2);
    const latestCodes = new Set(Array.from({length:345},(_,i)=>code(i+400)));
    const latestHeld=saved.items.filter(item=>latestCodes.has(item.code) && !changedIds.has(item.id)).length;
    expect(saved.batch).toMatchObject({id:writes[2].id,status:'completed',row_count:1417,history_only_product_count:latestHeld});
    expect(saved.batch!.recalc_run_id).toBeTruthy();
    expect(new Set(customerRows).size).toBe(188-scenario.held);
    // 화면에서 직접 골라도 보류·연결 검증 뒤 최종 현재가에 쓰이지 않은 행에는 출처가 붙지 않는다.
    // 메타데이터 자체를 기대값으로 쓰지 않고 실제 클릭과 저장 요청의 선택 여부를 교차 검증한다.
    const confirmedRows = customerRows.filter(row => finalPicks.has(row));
    expect(confirmedRows.length).toBeGreaterThan(0);
    expect(JSON.parse(db('verify-source',undefined,{rows:file.rows,customerRows:confirmedRows,filledUnit:scenario.existing?'':'EA'}))).toMatchObject({verifiedOriginalRows:3417,allRawValuesAndAmountsPreserved:true});
    expect(saved.items).toHaveLength(745);
    expect(new Set(saved.items.map(item=>item.code)).size).toBe(745);
    for(let i=0;i<745;i++) {
      const product=saved.items.find(item=>item.code===code(i))!; expect(product).toBeTruthy();
      const before=beforeById.get(product.id)!; expect(before).toBeTruthy();
      const expectedCost=changedIds.has(product.id)?chosenCost(i,scenario.existing):Number(before.cost);
      const expectedDate=changedIds.has(product.id)?productDay(i):before.date;
      expect(Number(product.cost)).toBe(expectedCost); expect(Number(product.price)).toBe(Math.ceil(expectedCost*1.2/10)*10);
      expect(product.date).toBe(expectedDate);
      // A known source unit must survive standard-product creation and be visible after reload.
      expect(product.purchase_unit).toBe(units[i%4]);
      if(i>=scenario.existing)expect(product.sales_unit).toBe(units[i%4]);
    }
    const summary=await page.request.get(`/api/price-sheets/receipts?companyId=${company}&summary=1`);
    expect(summary.status()).toBe(200);
    const history=await summary.json();
    expect(history.summary).toHaveLength(745);
    expect(history.summary.reduce((sum:number,item:{count:number})=>sum+item.count,0)).toBe(3417);
    expect(standalonePricingWrites).toBe(0); expect(Number(saved.other_cost)).toBe(999);
    console.info(`stage-a real-api PG17 width=${scenario.width} existing=${scenario.existing} rows=3417 products=745 conflicts=188 emptyUnits=1552 savedMs=${Date.now()-started}`);
    const diagnoseReload = scenario.width === 390 && scenario.existing === 741;
    const reloadRequests: Array<{ path: string; status: number }> = [];
    const recordReloadResponse = (response: import("@playwright/test").Response) => {
      const url = new URL(response.url());
      if (url.pathname.startsWith("/api/price-sheets")) reloadRequests.push({ path: `${url.pathname}${url.search}`, status: response.status() });
    };
    if (diagnoseReload) page.on("response", recordReloadResponse);
    await page.reload();
    if (diagnoseReload) {
      await page.waitForTimeout(1_000);
      console.info("stage-a reload diagnostics", JSON.stringify({
        url: page.url(),
        title: await page.title(),
        heading: await page.getByRole("heading", { name: "매입가 업로드", exact: true }).count(),
        alerts: await page.getByRole("alert").allTextContents(),
        requests: reloadRequests.slice(-20),
      }));
      page.off("response", recordReloadResponse);
    }
    const checkVisibleCosts = async (restored: boolean) => {
      await page.getByRole('navigation',{name:'매입가 보기',exact:true}).getByRole('button',{name:'전체',exact:true}).click();
      await page.getByRole('button',{name:'열 편집',exact:true}).last().click();
      const dateToggle=page.getByText('적용일',{exact:true}).locator('..').locator('input[type="checkbox"]');
      if(!await dateToggle.isChecked())await dateToggle.check();
      await page.getByRole('button',{name:'열 편집',exact:true}).last().click();
      await expect(dateToggle).toHaveCount(0);
      for (const i of [0,12,13,14,744]) {
        const label=name(i,scenario.existing);
        await page.getByRole('searchbox',{name:'품목 검색',exact:true}).fill(saved.items.find(item=>item.code===code(i))!.catalog_code);
        const nameInput=page.getByRole('textbox',{name:`${label} 품목명`,exact:true});
        const row=nameInput.locator(scenario.width===390?'xpath=ancestor::li[1]':'xpath=ancestor::tr[1]');
        // 12/30 대표: 고른 줄의 단위가 비어 있으면 연결된 마스터 단위를 쓰므로 반영한다. 보류한 묶음만 기존 가격 그대로다.
        const blankApplies=i>=scenario.held;
        const cost=restored?(i<scenario.existing?100:0):(i<188?(i<scenario.existing?(blankApplies?chosenCost(i,scenario.existing):100):0):chosenCost(i,scenario.existing));
        if(scenario.width===390)await expect(row).toContainText(`${cost}원`);
        else await expect(row.getByRole('cell',{name:`${cost}원`,exact:true}).first()).toBeVisible();
        const effectiveDate=restored?(i<scenario.existing?priorDate:null):saved.items.find(item=>item.code===code(i))!.date;
        if(scenario.width===390)await expect(row.getByText('적용일',{exact:true}).locator('xpath=following-sibling::span[1]')).toHaveText(effectiveDate||'-');
        else {
          const headers=await row.locator('xpath=ancestor::table[1]').getByRole('columnheader').allTextContents();
          const dateColumn=headers.findIndex(label=>label.trim().startsWith('적용일'));
          expect(dateColumn).toBeGreaterThanOrEqual(0);
          await expect(row.getByRole('cell').nth(dateColumn)).toHaveText(effectiveDate||'-');
        }
      }
      await page.getByRole('searchbox',{name:'품목 검색',exact:true}).fill('');
    };
    await checkVisibleCosts(false);
    await page.screenshot({path:info.outputPath('real-stage-a-saved.png')});
    await expect(page.getByRole('button',{name:'직전 날짜별 매입가·판매가 함께 되돌리기',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'매입 이력',exact:true}).click();
    const panel=page.getByRole('heading',{name:'매입 이력',exact:true}).locator('xpath=ancestor::section[1]');
    await panel.getByRole('textbox',{name:'이력 검색',exact:true}).fill(name(744,scenario.existing));
    await panel.getByRole('button',{name:'검색',exact:true}).click();
    await expect(panel.getByRole('button',{name:name(744,scenario.existing),exact:true})).toBeVisible();
    await panel.getByRole('button',{name:name(744,scenario.existing),exact:true}).click();
    const correction=panel.getByRole('button',{name:new RegExp(`${date}.*매입 기록 정정`)}).first();
    await correction.click();
    await page.getByLabel('정정 단가',{exact:true}).fill('99');
    await page.getByLabel('정정 사유',{exact:true}).fill('격리 통합 시험 오입력 정정');
    await page.getByRole('button',{name:'정정 저장',exact:true}).click();
    await expect.poll(()=>state().corrections).toBe(1);
    const corrected=state(), correctedId=saved.items.find(item=>item.code===code(744))!.id;
    expect(corrected.items.filter(item=>item.id!==correctedId).map(item=>[item.id,item.cost,item.price]))
      .toEqual(saved.items.filter(item=>item.id!==correctedId).map(item=>[item.id,item.cost,item.price]));
    expect(corrected.items.find(item=>item.id===correctedId)).toMatchObject({cost:'99.00',price:'120'});
    await page.getByRole('button',{name:'직전 날짜별 매입가·판매가 함께 되돌리기',exact:true}).click();
    await page.getByRole('dialog',{name:'직전 변경 되돌리기',exact:true}).getByRole('button',{name:'되돌리기',exact:true}).click();
    await expect(page.getByRole('alert').filter({hasText:'기존 가격이나 이후 변경 내역이 달라 처리하지 못했습니다'})).toBeVisible();
    const protectedState=state();
    expect(protectedState.receipts).toBe(3417); expect(protectedState.batch!.status).toBe('completed'); expect(protectedState.products_count).toBe(745);
    expect(protectedState.items.find(item=>item.id===correctedId)).toMatchObject({cost:'99.00',price:'120'});
    await page.screenshot({path:info.outputPath('real-stage-a-later-correction-protected.png')});
    expect(Number(protectedState.other_cost)).toBe(999); expect(standalonePricingWrites).toBe(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}

for (const width of [1280,390]) test(`history-only saves one 3389-row date in one request (AGENTS.md 0-0-6) at ${width}px`, async ({page})=>{
  db('seed',741);
  await page.setViewportSize({width,height:900});
  const writes: Array<{id:string;digest:string;rows:number}>=[];
  page.on('request',request=>{
    if(request.method()!=='POST'||new URL(request.url()).pathname!=='/api/price-sheets/costs/date-batches')return;
    const body=request.postDataJSON();
    if(body.action==='save')writes.push({id:body.batchId,digest:createHash('sha256').update(request.postData()!).digest('hex'),rows:body.rows?.length||0});
  });
  expect((await page.request.post('/api/customer/login',{data:{email:'ci-owner@example.test',password:process.env.STAGE_A_OWNER_PASSWORD!}})).status()).toBe(200);
  await page.goto(`/revenue/pricing?companyId=${company}`);
  await expect(page.getByRole('button',{name:'① 엑셀 올리기',exact:true})).toBeEnabled();
  const receiptDateInput=page.getByLabel('매입일',{exact:true});
  await receiptDateInput.fill('2026-11-01');
  await expect(receiptDateInput).toHaveValue('2026-11-01');
  await page.locator('input[type="file"]').setInputFiles({name:'stage-a-history-only.csv',mimeType:'text/csv',buffer:historyOnlyFile()});
  await expect(receiptDateInput).toHaveValue('2026-11-01');
  const preview=page.getByRole('region',{name:'업로드 적용일과 단가 확인',exact:true});
  await expect(page.getByRole('radio',{name:'현재 매입가 변경',exact:true})).toBeChecked();
  await page.getByRole('radio',{name:'이력만 저장',exact:true}).check();
  await expect(preview).toContainText('상이 단가 188품목의 모든 원문 행을 매입 이력에 보존합니다');
  await receiptDateInput.fill('2026-11-02');
  await expect(preview.getByRole('cell',{name:'2026-11-02',exact:true}).first()).toBeVisible();
  await receiptDateInput.fill('2026-11-01');
  await expect(preview.getByRole('cell',{name:'2026-11-01',exact:true}).first()).toBeVisible();
  await page.getByRole('button',{name:/^② 열 확인하고 상품 연결/}).click();
  await page.getByRole('button',{name:/③ 저장/}).click();
  const review=page.getByRole('region',{name:'저장 전 적용일 확인',exact:true});
  await expect(review).toContainText('매입 이력 3389행 · 현재 가격 변경 0품목 · 연결되지 않은 원문 28행 제외');
  await expect(review).toContainText('2026-11-01 · 3389행');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await review.getByRole('button',{name:'확인한 날짜로 저장',exact:true}).click();
  // A day of 2,501~5,000 rows is sent alone; only a day over 5,000 rows is held.
  await expect.poll(()=>writes.length,{timeout:60_000}).toBe(1);
  expect(writes[0].rows).toBe(3389);
  await expect.poll(()=>state().receipts,{timeout:60_000}).toBe(3389);
  // Start the two-day retry scenario from a fresh seed.
  db('seed',741);
  writes.length=0;
  await page.reload();
  await expect(page.getByRole('button',{name:'① 엑셀 올리기',exact:true})).toBeEnabled();
  await page.locator('input[type="file"]').setInputFiles({name:'stage-a-history-two-days.csv',mimeType:'text/csv',buffer:historyOnlyFile(true)});
  await page.getByRole('radio',{name:'이력만 저장',exact:true}).check();
  await page.getByRole('button',{name:/^② 열 확인하고 상품 연결/}).click();
  await page.getByRole('button',{name:/③ 저장/}).click();
  await expect(review).toContainText('매입 이력 3389행');
  await expect(review).toContainText('2026-11-01 · 889행');
  await expect(review).toContainText('2026-11-02 · 2500행');
  db('receipt-fail-on');
  await review.getByRole('button',{name:'확인한 날짜로 저장',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'날짜별 매입가 처리가 완료되지 않았습니다'})).toBeVisible();
  expect(state()).toMatchObject({receipts:0,batches:0,price_runs:0});
  expect(writes).toHaveLength(1);
  db('receipt-fail-off');
  await review.getByRole('button',{name:'1번째 묶음부터 다시 저장',exact:true}).click();
  await expect.poll(()=>state().batches).toBe(2);
  expect(writes).toHaveLength(3); expect(writes[1]).toEqual(writes[0]);
  expect(writes.map(w=>w.rows)).toEqual([889,889,2500]);
  expect(writes[2].id).not.toBe(writes[0].id);
  const saved=state();
  expect(saved.receipts).toBe(3389); expect(saved.price_runs).toBe(0);
  expect([saved.receipt_min_date,saved.receipt_max_date]).toEqual(['2026-11-01','2026-11-02']);
  expect(saved.batch).toMatchObject({status:'completed',row_count:2500,history_only_product_count:741,recalc_run_id:null});
  expect(saved.items.every(item=>Number(item.cost)===100 && item.date===priorDate)).toBe(true);
  await page.reload();
  const summary=await page.request.get(`/api/price-sheets/receipts?companyId=${company}&summary=1`);
  expect(summary.status()).toBe(200);
  expect((await summary.json()).summary.reduce((sum:number,item:{count:number})=>sum+item.count,0)).toBe(3389);
  await expect(page.getByRole('button',{name:'직전 날짜별 매입가·판매가 함께 되돌리기',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'직전 날짜별 매입가·판매가 함께 되돌리기',exact:true}).click();
  await page.getByRole('dialog',{name:'직전 변경 되돌리기',exact:true}).getByRole('button',{name:'되돌리기',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'원본 거래를 함께 복구했습니다'})).toBeVisible();
  const restored=state();
  expect(restored.receipts).toBe(889); expect(restored.receipt_max_date).toBe('2026-11-01'); expect(restored.batch).toMatchObject({status:'restored',row_count:2500,history_only_product_count:741,recalc_run_id:null});
  expect(restored.items.every(item=>Number(item.cost)===100 && item.date===priorDate)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('real dated multipack receipt saves while current price stays held until conversion is confirmed', async ({page})=>{
  db('seed',0);
  expect((await page.request.post('/api/customer/login',{data:{email:'ci-owner@example.test',password:process.env.STAGE_A_OWNER_PASSWORD!}})).status()).toBe(200);
  const supplierName='합성 신규 매입처';
  const preview=buildCatalogPreview([{상품명:'검증 다입수 제트',규격:'100g*10EA',단위:'BOX',매입가:100}],{productName:'상품명',spec:'규격',unit:'단위',cost:'매입가'},supplierName);
  expect(preview.products[0].packQuantity).toBeGreaterThan(1);
  const imported=await page.request.post('/api/product-catalog/imports',{data:{action:'save-import',companyId:company,fileName:'multipack-check.xlsx',supplierName,mapping:{productName:'상품명',cost:'매입가'},products:preview.products,excludedCount:0,warnings:[]}});
  expect(imported.status()).toBe(200);
  const saved=await imported.json();
  const created=await page.request.post('/api/product-catalog/imports',{data:{action:'create-dated-standards',companyId:company,supplierProductIds:saved.unmatchedSupplierProductIds}});
  expect(created.status()).toBe(200);
  const mapping=(await created.json()).productMappings[0];
  const result=await page.request.post('/api/price-sheets/costs/date-batches',{data:{action:'save',companyId:company,batchId:randomUUID(),receiptDate:date,fileName:'multipack-check.xlsx',rows:[{
    productId:mapping.productCatalogId,supplierProductId:mapping.supplierProductId,priceDate:date,cost:100,supplierCost:100,
    selectedSourceRowNumber:2,priceSelected:true,priceHeld:false,lineKey:'multipack',productName:'검증 다입수 제트',spec:'100g*10EA',unit:'BOX',supplierName,erpCode:'',
    unitPrice:100,priceIncludesVat:false,rawValues:['synthetic']
  }]}});
  expect(result.status()).toBe(200);
  const current=state(); expect(current.products_count).toBe(1); expect(current.unpriced).toBe(1); expect(current.suppliers_count).toBe(2);
  expect(current.items[0]).toMatchObject({sales_unit:null,supplier_name:supplierName}); expect(current.receipts).toBe(1); expect(current.batches).toBe(1);
});

test('confirmed product unit conversion allows the selected current price on PG17', async ({page})=>{
  db('seed',1); db('confirm-unit');
  expect((await page.request.post('/api/customer/login',{data:{email:'ci-owner@example.test',password:process.env.STAGE_A_OWNER_PASSWORD!}})).status()).toBe(200);
  const result=await page.request.post('/api/price-sheets/costs/date-batches',{data:{action:'save',companyId:company,batchId:randomUUID(),receiptDate:date,fileName:'confirmed-unit.xlsx',rows:[{
    productId:'20000000-0000-4000-8000-000000000001',priceDate:date,cost:250,selectedSourceRowNumber:2,priceSelected:true,priceHeld:false,
    lineKey:'confirmed-unit',productName:'합성 기존 품목 1',spec:'1kg',unit:'BOX',supplierName:'',erpCode:'ERP-0001',unitPrice:250,priceIncludesVat:false,rawValues:['synthetic']
  }]}});
  expect(result.status()).toBe(200);
  const current=state(); expect(current.receipts).toBe(1); expect(current.batch).toMatchObject({history_only_product_count:0});
  expect(Number(current.items[0].cost)).toBe(250);
});

test('lost purchase confirmation response does not duplicate the voucher ledger or inventory movement', async ({page}) => {
  db('seed',1);
  const id = db('seed-confirm-replay');
  const state = () => JSON.parse(db('confirm-replay-state'));
  expect(state()).toEqual({status:'draft',ledger_rows:0,ledger_amount:0,movement_rows:0,movement_quantity:0});

  await page.goto('/dashboard/login');
  expect((await page.request.post('/api/customer/login',{
    data:{email:'ci-owner@example.test',password:process.env.STAGE_A_OWNER_PASSWORD!},
  })).status()).toBe(200);
  const url = `/api/business-documents/${id}/actions`;
  const data = {action:'confirm',companyId:company};
  await page.route(`**${url}`, async route => {
    const committed = await route.fetch();
    expect(committed.status()).toBe(200);
    await route.abort('connectionreset');
  }, {times:1});
  const responseLost = await page.evaluate(async ({url,data}) => {
    try {
      await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
      return false;
    } catch {
      return true;
    }
  }, {url,data});
  expect(responseLost).toBe(true);
  const recorded = {status:'confirmed',ledger_rows:1,ledger_amount:22000,movement_rows:1,movement_quantity:20};
  expect(state()).toEqual(recorded);

  const retry = await page.request.post(url,{data});
  expect(retry.status()).toBe(400);
  expect(state()).toEqual(recorded);
});

test('owner confirmation reaches the real dispatch RPC and records one complete fulfillment', async ({page}) => {
  db('seed', 1);
  const orderId = db('seed-dispatch');
  expect((await page.request.post('/api/customer/login', {
    data: { email: 'ci-owner@example.test', password: process.env.STAGE_A_OWNER_PASSWORD! },
  })).status()).toBe(200);

  let posts = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/orders/fulfillment') posts++;
  });
  await page.goto(`/orders/fulfillment?companyId=${company}&deliveryDate=${date}`);
  await expect(page.getByRole('cell', { name: '합성 T4 품목 1개', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '출고 확정', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '확인' })).toBeVisible();
  let backgroundClickBlocked = false;
  try { await page.getByRole('button', { name: '출고 확정', exact: true }).last().click({ timeout: 500 }); }
  catch { backgroundClickBlocked = true; }
  expect(backgroundClickBlocked).toBe(true);
  expect(posts).toBe(0);
  const response = page.waitForResponse(candidate => candidate.request().method() === 'POST'
    && new URL(candidate.url()).pathname === '/api/orders/fulfillment');
  await page.getByRole('dialog', { name: '확인' }).getByRole('button', { name: '이 주문 출고 확정', exact: true }).click();
  expect((await response).status()).toBe(200);
  await expect(page.getByRole('status')).toHaveText('1건 출고를 확정했습니다.');
  expect(posts).toBe(1);
  const [year, month] = date.split('-').map(Number);
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  expect(JSON.parse(db('dispatch-state'))).toMatchObject({
    status: 'in_delivery', shipped: true, document_status: 'confirmed', confirmed: true,
    payment_due_rule_snapshot: '월말', payment_due_date: monthEnd,
    requests: 1, ledger: 1, inventory: 1, linked: true,
  });
  expect(orderId).toBe('60000000-0000-4000-8000-000000000001');
});

test('recovered CSV survives reload and a new batch keeps real PG17 receipt and master counts', async ({page}) => {
  db('seed', 1);
  db('install-recovery-replacement');
  const endpoint = '/api/price-sheets/costs/date-batches';
  const login = await page.request.post('/api/customer/login', {
    data: { email: 'ci-owner@example.test', password: process.env.STAGE_A_OWNER_PASSWORD! }
  });
  expect(login.status()).toBe(200);
  const keptBatch = randomUUID();
  const kept = await page.request.post(endpoint, { data: {
    action: 'save', companyId: company, batchId: keptBatch, receiptDate: date, fileName: 'normal.csv',
    rows: [{ productId: '20000000-0000-4000-8000-000000000001', priceDate: date, cost: 100,
      selectedSourceRowNumber: 2, priceSelected: false, priceHeld: true, productName: '합성 기존 품목 1',
      lineKey: 'same-day-normal', spec: '1kg', unit: 'EA', supplierName: '', erpCode: 'ERP-0001', quantity: 1, unitPrice: 100,
      priceIncludesVat: false, rawValues: [date] }]
  } });
  expect(kept.status(), await kept.text()).toBe(200);
  const headers = ['ERP 코드', '품목', '규격', '단위', '매입처', '구매일', '단가', '수량', '부가세'];
  const park = async (rowNumber: number) => {
    const response = await page.request.post(endpoint, { data: {
      action: 'save-recovery', companyId: company, sourceDigest: 'f'.repeat(64),
      recoveryRows: [{ sourceFileName: 'normal.csv', sourceSheetName: '', sourceHeaders: headers,
        sourceRowNumber: rowNumber, rawValues: ['', '수정 전 미연결 상품', '1kg', 'EA', '합성 매입처', date, '100', '1', '0'],
        errorColumns: ['품목'], reasons: ['상품 연결 필요'] }]
    } });
    expect(response.status(), await response.text()).toBe(200);
    return (await response.json()).rows[0].id as string;
  };
  const recoveryId = await park(3);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/revenue/pricing?companyId=${company}`);
  await page.reload();
  const recovery = page.getByRole('region', { name: '미저장 행 복구', exact: true });
  await expect(recovery).toContainText('원본 3행');
  const [download] = await Promise.all([
    page.waitForEvent('download'), recovery.getByRole('button', { name: '미저장 행만 내려받기' }).click()
  ]);
  const original = await readFile((await download.path())!, 'utf8');
  const corrected = original.replace('"","수정 전 미연결 상품"', '"ERP-0001","합성 기존 품목 1"');
  expect(corrected).not.toBe(original);
  const untouchedId = await park(4);

  const upload = async () => {
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'corrected-only.csv', mimeType: 'text/csv', buffer: Buffer.from(corrected)
    });
    await page.getByRole('button', { name: /^② 열 확인하고 상품 연결/ }).click();
    await page.getByRole('button', { name: /^③ 저장/ }).click();
    const [response] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname === endpoint && r.request().method() === 'POST'
        && r.request().postDataJSON().action === 'save'),
      page.getByRole('region', { name: '저장 전 적용일 확인' }).getByRole('button', { name: '확인한 날짜로 저장', exact: true }).click()
    ]);
    expect(response.status(), await response.text()).toBe(200);
    expect(response.request().postDataJSON().rows).toMatchObject([{ recoveryId }]);
    return { payload: await response.json(), requestId: response.request().postDataJSON().batchId };
  };
  const first = await upload();
  await expect(page.getByText(/같은 날짜의 기존 매입 이력은 유지했습니다/)).toBeVisible();
  await page.reload();
  await expect(recovery).toContainText('원본 4행');
  await expect(recovery).not.toContainText('원본 3행');
  const second = await upload();
  expect(second.requestId).not.toBe(first.requestId);
  expect(second.payload).toMatchObject({ batchId: first.payload.batchId, replayedRequestBatchId: second.requestId });
  expect(JSON.parse(db('recovery-state'))).toEqual({
    receipts: 2, effective: 2, products: 1, suppliers: 1, supplier_products: 1, batches: 2,
    recovery: [{ id: recoveryId, status: 'resolved', batch: first.payload.batchId },
      { id: untouchedId, status: 'pending', batch: null }]
  });
});
