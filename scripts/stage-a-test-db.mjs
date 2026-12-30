import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
assert.equal(process.env.STAGE_A_INTEGRATION, 'isolated');
assert.equal(process.env.PGHOST, '127.0.0.1');
assert.equal(process.env.PGDATABASE, 'maju_stage_a_integration');
const company = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const supplier = '30000000-0000-4000-8000-000000000001';
const uuid = (prefix,n) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const testDate = process.env.STAGE_A_TEST_DATE || new Date(Date.now() + 9 * 3600_000).toISOString().slice(0,10);
const priorDate = new Date(Date.parse(testDate+'T00:00:00Z')-172800000).toISOString().slice(0,10);
assert(process.env.STAGE_A_OWNER_PASSWORD && process.env.STAGE_A_ADMIN_PASSWORD);
const db = new Client(); await db.connect();
try {
  assert.equal((await db.query('select current_database() name')).rows[0].name, 'maju_stage_a_integration');
  const action = process.argv[2];
  if (action === 'seed') {
    const count = Number(process.argv[3]); assert([0,1,741].includes(count));
    await db.query('truncate public.companies cascade; truncate public.stage_a_failure_control');
    await db.query(`insert into companies(id,name,owner_name,status) values($1,'CI Stage A','CI Owner','active'),($2,'CI Other','CI Other Owner','active')`, [company,other]);
    await db.query(`insert into product_suppliers(id,company_id,name) values($1,$2,'합성 매입처')`, [supplier,company]);
    await db.query('insert into stage_a_failure_control(company_id,fail_recalculation,fail_receipts) values($1,false,false)',[company]);
    const records = Array.from({length:count},(_,i)=>({ id:uuid('2',i+1),sp:uuid('4',i+1),code:`ERP-${String(i+1).padStart(4,'0')}`,name:`합성 기존 품목 ${i+1}`,unit:['EA','BOX','봉','병'][i%4] }));
    await db.query(`insert into product_catalog(id,company_id,source,source_key,product_code,canonical_name,purchase_product_name,
      purchase_spec,purchase_unit,sales_unit,purchase_price,purchase_price_date,spec_value,spec_unit,category,created_at)
      select r.id::uuid,$1,'manual',r.code,r.code,r.name,r.name,'1kg',r.unit,r.unit,100,$3::date,1,'kg','검증',now()-interval '60 days'
      from jsonb_to_recordset($2::jsonb) r(id text,code text,name text,unit text)`, [company,JSON.stringify(records),priorDate]);
    await db.query(`insert into supplier_products(id,company_id,supplier_id,supplier_code,source_fingerprint,raw_name,raw_spec,raw_unit,
      parsed_name,parsed_spec_value,parsed_spec_unit,latest_cost,cost_confirmed,last_seen_date)
      select r.sp::uuid,$1,$2,r.code,'seed:'||r.code,r.name,'1kg',r.unit,r.name,1,'kg',100,true,$4::date
      from jsonb_to_recordset($3::jsonb) r(sp text,code text,name text,unit text)`,[company,supplier,JSON.stringify(records),priorDate]);
    await db.query(`insert into supplier_product_matches(company_id,supplier_product_id,product_catalog_id,match_status,match_score,purchase_to_sales_ratio,conversion_confirmed)
      select $1,r.sp::uuid,r.id::uuid,'confirmed',100,1,true from jsonb_to_recordset($2::jsonb) r(sp text,id text)`,[company,JSON.stringify(records)]);
    await db.query(`insert into product_catalog(id,company_id,purchase_product_name,canonical_name,purchase_price,purchase_price_date,sales_unit)
      values($1,$2,'CI Other Sentinel','CI Other Sentinel',999,$3::date,'EA')`,[uuid('2',999999),other,priorDate]);
    await db.query(`insert into auth_credentials(id,customer_email,customer_password,customer_company_id,admin_email,admin_password)
      values('maju-default','ci-owner@example.test',$2,$1,'ci-admin@example.test',$3)
      on conflict(id) do update set customer_password=excluded.customer_password,customer_company_id=excluded.customer_company_id`,[company,process.env.STAGE_A_OWNER_PASSWORD,process.env.STAGE_A_ADMIN_PASSWORD]);
    console.log(JSON.stringify({seededExisting:count,otherCompanySentinel:true}));
  } else if (action === 'seed-confirm-replay') {
    const voucher = '50000000-0000-4000-8000-000000000006';
    const supplierProduct = uuid('4',1);
    await db.query(`insert into business_documents(id,company_id,document_type,document_number,document_date,
      supplier_id,partner_name_snapshot,created_by_name,source_type,source_key)
      values($1,$2,'purchase','PU-2026-000001','2026-12-03',$3,'합성 매입처','CI','manual','SYN-P-01')`,
      [voucher,company,supplier]);
    await db.query(`insert into product_unit_conversions(company_id,product_catalog_id,unit_name,base_quantity,is_confirmed)
      values($1,$2,'BOX',10,true)`,[company,uuid('2',1)]);
    await db.query(`insert into business_document_lines(company_id,document_id,supplier_product_id,
      product_name_snapshot,unit_snapshot,tax_type_snapshot,quantity,unit_price)
      values($1,$2,$3,'합성 품목','BOX','taxable',2,10000)`,[company,voucher,supplierProduct]);
    console.log(voucher);
  } else if (action === 'seed-dispatch') {
    const order = '60000000-0000-4000-8000-000000000001';
    const customer = '60000000-0000-4000-8000-000000000002';
    const document = '60000000-0000-4000-8000-000000000003';
    const version = '60000000-0000-4000-8000-000000000004';
    const link = '60000000-0000-4000-8000-000000000005';
    const imported = '60000000-0000-4000-8000-000000000006';
    await db.query(`insert into customer_imports(id,company_id) values($1,$2)`,[imported,company]);
    await db.query(`insert into normalized_customers(id,company_id,import_id,normalized_key,customer_name,address,phone)
      values($1,$2,$3,'synthetic-month-end-store','합성 월말 매장','합성 주소','000-0000-0000')`,[customer,company,imported]);
    await db.query(`update product_catalog set sales_unit='EA',purchase_unit='EA',tax_type='taxable',is_active=true
      where company_id=$1 and id=$2`,[company,uuid('2',1)]);
    await db.query(`insert into product_inventory_settings(company_id,product_catalog_id,tracking_enabled)
      values($1,$2,true) on conflict(company_id,product_catalog_id) do update set tracking_enabled=true`,[company,uuid('2',1)]);
    const published = JSON.stringify({lines:[{visible:true,productId:uuid('2',1),unit:'EA',taxType:'taxable'}]});
    await db.query(`insert into pricing_documents(id,company_id,owner_key,kind,revision,content)
      values($1,$2,repeat('a',64),'sheet',1,$3::jsonb)`,[document,company,published]);
    await db.query(`insert into pricing_document_versions(id,company_id,document_id,version,revision,content)
      values($1,$2,$3,1,1,$4::jsonb)`,[version,company,document,published]);
    await db.query(`insert into storefront_links(id,company_id,customer_id,document_version_id,token_nonce,token_hash,expires_at)
      values($1,$2,$3,$4,repeat('b',32),repeat('c',64),now()+interval '1 day')`,[link,company,customer,version]);
    await db.query(`insert into store_order_customer_rules(company_id,customer_id,payment_due_rule)
      values($1,$2,'월말')`,[company,customer]);
    await db.query(`insert into store_orders(id,company_id,customer_id,link_id,document_version_id,delivery_date,idempotency_key,
      status,taxable_supply,tax_amount,known_total,request_memo)
      values($1,$2,$3,$4,$5,$6,'60000000-0000-4000-8000-000000000007','submitted',1100,110,1210,'합성 T4 출고')`,
      [order,company,customer,link,version,testDate]);
    await db.query(`insert into store_order_lines(company_id,order_id,product_id,product_name,specification,sales_unit,quantity,unit_price,tax_type)
      values($1,$2,$3,'합성 T4 품목','1개','EA',1,1100,'taxable')`,[company,order,uuid('2',1)]);
    await db.query(`select receive_store_order_with_sale_document($1,$2,1,null,'CI Owner')`,[company,order]);
    console.log(order);
  } else if (action === 'dispatch-state') {
    const order = '60000000-0000-4000-8000-000000000001';
    const {rows:[result]} = await db.query(`select o.status,o.shipped_at is not null shipped,
      d.status document_status,d.confirmed_at is not null confirmed,d.payment_due_rule_snapshot,d.payment_due_date::text,
      (select count(*)::int from order_dispatch_requests r where r.company_id=o.company_id and o.id=any(r.order_ids)) requests,
      (select count(*)::int from partner_ledger_entries l where (l.company_id,l.source_document_id)=(d.company_id,d.id)) ledger,
      (select count(*)::int from inventory_movements m where (m.company_id,m.source_document_id)=(d.company_id,d.id)) inventory,
      o.sale_document_id=d.id linked
      from store_orders o join business_documents d on d.company_id=o.company_id and d.source_id=o.id
      where o.company_id=$1 and o.id=$2`,[company,order]);
    console.log(JSON.stringify(result));
  } else if (action === 'confirm-replay-state') {
    const voucher = '50000000-0000-4000-8000-000000000006';
    const { rows: [state] } = await db.query(`select status,
      (select count(*)::int from partner_ledger_entries l where (l.company_id,l.source_document_id)=(d.company_id,d.id)) as ledger_rows,
      (select coalesce(sum(l.amount),0)::int from partner_ledger_entries l where (l.company_id,l.source_document_id)=(d.company_id,d.id)) as ledger_amount,
      (select count(*)::int from inventory_movements m where (m.company_id,m.source_document_id)=(d.company_id,d.id)) as movement_rows,
      (select coalesce(sum(m.quantity_delta),0)::int from inventory_movements m where (m.company_id,m.source_document_id)=(d.company_id,d.id)) as movement_quantity
      from business_documents d where company_id=$1 and id=$2`, [company,voucher]);
    console.log(JSON.stringify(state));
  } else if (action === 'fail-on' || action === 'fail-off') {
    await db.query('update stage_a_failure_control set fail_recalculation=$2 where company_id=$1',[company,action==='fail-on']);
    console.log(JSON.stringify({failureEnabled:action==='fail-on'}));
  } else if (action === 'receipt-fail-on' || action === 'receipt-fail-off') {
    await db.query('update stage_a_failure_control set fail_receipts=$2 where company_id=$1',[company,action==='receipt-fail-on']);
    console.log(JSON.stringify({receiptFailureEnabled:action==='receipt-fail-on'}));
  } else if (action === 'confirm-unit') {
    await db.query(`insert into product_unit_conversions(company_id,product_catalog_id,unit_name,base_quantity,is_confirmed,source)
      values($1,$2,'BOX',10,true,'manual')`,[company,uuid('2',1)]);
    console.log(JSON.stringify({confirmedUnit:true}));
  } else if (action === 'install-recovery-replacement') {
    // Run only for the final recovery test so earlier contracts use their original fixture.
    await db.query("alter table public.purchase_receipt_lines add column if not exists source text not null default 'upload', add column if not exists invalidated_reason text");
    for (const path of ['2026-11-17-purchase-date-replace.sql', '2026-12-12-purchase-import-recovery-save.sql']) {
      await db.query(readFileSync(`docs/sql-drafts/${path}`, 'utf8'));
    }
    await db.query("notify pgrst, 'reload schema'");
  } else if (action === 'recovery-state') {
    const result = await db.query(`select
      (select count(*)::int from purchase_receipt_lines where company_id=$1) as receipts,
      (select count(*)::int from purchase_receipt_effective where company_id=$1) as effective,
      (select count(*)::int from product_catalog where company_id=$1) as products,
      (select count(*)::int from product_suppliers where company_id=$1) as suppliers,
      (select count(*)::int from supplier_products where company_id=$1) as supplier_products,
      (select count(*)::int from purchase_cost_date_batches_v2 where company_id=$1) as batches,
      (select jsonb_agg(jsonb_build_object('id', id, 'status', status, 'batch', resolved_batch_id) order by source_row_number)
         from purchase_cost_import_pending_rows where company_id=$1) as recovery`, [company]);
    console.log(JSON.stringify(result.rows[0]));
  } else if (action === 'state') {
    const counts = (await db.query(`select
      (select count(*)::int from product_catalog where company_id=$1) products_count,
      (select count(*)::int from product_catalog where company_id=$1 and purchase_price=0) unpriced,
      (select count(*)::int from purchase_receipt_lines where company_id=$1) receipts,
      (select min(receipt_date)::text from purchase_receipt_lines where company_id=$1) receipt_min_date,
      (select max(receipt_date)::text from purchase_receipt_lines where company_id=$1) receipt_max_date,
      (select count(*)::int from purchase_cost_date_batches_v2 where company_id=$1) batches,
      (select count(*)::int from price_recalc_runs where company_id=$1) price_runs,
      (select count(*)::int from purchase_receipt_correction_events where company_id=$1) corrections,
      (select count(*)::int from product_suppliers where company_id=$1) suppliers_count,
      (select purchase_price from product_catalog where company_id=$2 limit 1) other_cost`,[company,other])).rows[0];
    const batch = (await db.query('select id,status,row_count,history_only_product_count,recalc_run_id from purchase_cost_date_batches_v2 where company_id=$1 order by created_at desc,id desc limit 1',[company])).rows[0] || null;
    const products = (await db.query(`select sp.supplier_code code,s.name supplier_name,c.product_code catalog_code,c.id,c.purchase_price cost,c.purchase_price_date::text date,c.purchase_unit,c.sales_unit,c.purchase_to_sales_ratio ratio,
      coalesce(pi.price,0) price from product_catalog c join supplier_product_matches m on m.company_id=c.company_id and m.product_catalog_id=c.id and m.match_status in ('auto','confirmed')
      join supplier_products sp on sp.company_id=m.company_id and sp.id=m.supplier_product_id
      join product_suppliers s on s.company_id=sp.company_id and s.id=sp.supplier_id
      left join pricing_items pi on pi.company_id=c.company_id and pi.product_id=c.id where c.company_id=$1 order by sp.supplier_code`,[company])).rows;
    console.log(JSON.stringify({...counts,batch,items:products}));
  } else if (action === 'verify-source') {
    const verification = JSON.parse(readFileSync(0,'utf8'));
    const expected = verification.rows;
    const customerRows = new Set(verification.customerRows);
    const filledUnit = verification.filledUnit || '';
    const rows = (await db.query(`select source_row_number,receipt_date::text,erp_code,quantity,unit_price,unit_cost_ex_vat,supply_amount,vat_amount,total_amount,raw_values,unit
      from purchase_receipt_lines where company_id=$1 order by source_row_number`,[company])).rows;
    assert.equal(rows.length,3417);
    rows.forEach((row,i)=>{
      const value=expected[i]; assert.equal(row.source_row_number,i+2); const expectedDate=Number(value[0].slice(4))<=400 ? new Date(Date.parse(testDate+'T00:00:00Z')-86400000).toISOString().slice(0,10) : testDate;
      assert.equal(value[4],expectedDate); assert.equal(row.receipt_date,expectedDate);
      assert.equal(row.erp_code,value[0]); assert.equal(Number(row.unit_price),value[5]);
      assert.equal(Number(row.quantity),value[6]); assert.equal(Number(row.supply_amount),value[7]);
      assert.equal(Number(row.vat_amount),value[8]); assert.equal(Number(row.total_amount),value[9]);
      const original = value.map(String);
      if (customerRows.has(row.source_row_number)) original.push("maju:priceChoice=customer");
      assert.deepEqual(row.raw_values, original); assert.equal(row.unit ?? '',value[3] || filledUnit);
    });
    console.log(JSON.stringify({verifiedOriginalRows:rows.length,allRawValuesAndAmountsPreserved:true}));
  } else throw new Error('Unsupported isolated test operation');
} finally { await db.end(); }
