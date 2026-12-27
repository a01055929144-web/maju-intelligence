export default [
  {
    "name": "Verify CX-41 order-to-return journey on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx41_order_return_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-16-CX-38-order-sale-documents.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=2026-11-17-CX-62-order-receipt.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=2026-11-18-CX-66-order-dispatch.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=2026-11-18-CX-66-partial-dispatch-final-cancel.pg17.test.sql\n"
  },
  {
    "name": "Verify payment due snapshot on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "payment_due_snapshot_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=20261212-payment-due-snapshot.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-154 customer order cancellation on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx154_customer_order_cancel_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-27-CX-154-customer-order-cancel.pg17.test.sql\n"
  },
  {
    "name": "Verify R35 price sheet assignment draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres",
      "PGDATABASE": "r35_assign_price_sheet_test"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-12-07-R35-assign-price-sheet.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-151 sales area delivery sync on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx151_sales_area_delivery_sync_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/cx151-sales-area-delivery-sync.pg17.test.sql\n"
  },
  {
    "name": "Verify purchase date replace draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "purchase_date_replace_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-17-purchase-date-replace.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-46c delivery route stops draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx46c_delivery_route_stops_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-16-CX-46c-delivery-route-stops.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-162 delivery import draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx162_delivery_import_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/delivery-route-import-cx162.pg17.test.sql\n"
  },
  {
    "name": "Verify R35 payment term options draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres",
      "PGDATABASE": "r35_payment_terms_test"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-12-07-R35-payment-term-options.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-120 store price v2 draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres",
      "PGDATABASE": "cx120_store_price_v2_test"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-18-CX-120-store-price-v2.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-73 store access password read boundary on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx73_store_access_password_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=20261118-CX-73-store-access-password-read.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-121 document extension draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres",
      "PGDATABASE": "cx121_document_extension_test"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-20-CX-121-document-extension.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-123 store catalog v2 draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres",
      "PGDATABASE": "cx123_store_catalog_v2_test"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-20-CX-123-store-catalog-v2.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-81 lead bulk jobs on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx81_lead_bulk_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/lead-bulk-enrichment-cx81.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-65 driver route actions draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx65_driver_route_actions_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-17-CX-65-driver-route-actions.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-58 customer business identity draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx58_customer_business_identity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-17-CX-58-customer-business-identity.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-64 document cancellation guards draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx64_document_cancellation_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-17-CX-64-document-cancellation-guards.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-69 partner payments and offset draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx69_partner_payments_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-11-17-CX-69-partner-payments-offset.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-126 partner registration draft on PostgreSQL 17",
    "cwd": "tests/sql",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx126_partner_registration_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=partner-registration-cx126.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-124 new store customer review draft on PostgreSQL 17",
    "cwd": "tests/sql",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "cx124_new_store_customer_review_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=new-store-customer-review-cx124.pg17.test.sql\n"
  },
  {
    "name": "Verify lead-customer continuity on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261029-lead-customer-continuity.pg16.test.sql"
  },
  {
    "name": "Verify WO-03 product catalog schema draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261102-WO-03-product-catalog-schema.pg17.test.sql"
  },
  {
    "name": "Verify WO-25 import audit schema draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261102-WO-25-import-audit-schema.pg17.test.sql"
  },
  {
    "name": "Verify CC-32c store grades draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --command='create database cc32c_store_grades_test'\nPGDATABASE=cc32c_store_grades_test psql --set=ON_ERROR_STOP=1 --file=20261113-CC-32c-store-grades.pg17.test.sql\n"
  },
  {
    "name": "Verify E2 purchase document cost draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --command='create database e2_purchase_doc_test'\nPGDATABASE=e2_purchase_doc_test psql --set=ON_ERROR_STOP=1 --file=20261113-e2-purchase-document-cost.pg17.test.sql\n"
  },
  {
    "name": "Verify CC-36b catalog order draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --command='create database cc36b_catalog_order_test'\nPGDATABASE=cc36b_catalog_order_test psql --set=ON_ERROR_STOP=1 --file=20261113-CC-36b-catalog-order.pg17.test.sql\n"
  },
  {
    "name": "Verify CC-46 enrichment targets draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --command='create database cc46_enrichment_targets_test'\nPGDATABASE=cc46_enrichment_targets_test psql --set=ON_ERROR_STOP=1 --file=20261114-CC-46-enrichment-targets.pg17.test.sql\n"
  },
  {
    "name": "Verify lead contact phone separation draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --command='create database lead_contact_phones_test'\nPGDATABASE=lead_contact_phones_test psql --set=ON_ERROR_STOP=1 --file=20261119-lead-contact-phones.pg17.test.sql\n"
  },
  {
    "name": "Verify WO-03 MAJU category match draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261102-WO-03-maju-category-match.pg17.test.sql"
  },
  {
    "name": "Verify WO-25 company field definitions draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261102-WO-25-company-field-definitions.pg17.test.sql"
  },
  {
    "name": "Verify WO-21 login account draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261101165122_wo21_login_accounts.pg17.test.sql"
  },
  {
    "name": "Verify WO-21 role settings draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261102044000_wo21_role_settings.pg17.test.sql"
  },
  {
    "name": "Verify WO-03 unit conversion extension on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261102-WO-03-unit-conversion-bplus.pg17.test.sql"
  },
  {
    "name": "Verify WO-25 product base prices draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261102-WO-25-product-base-prices.pg17.test.sql"
  },
  {
    "name": "Verify S-2 sales-to-order acceptance draft on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261102-S2-sales-to-order-acceptance.pg17.test.sql"
  },
  {
    "name": "Verify store account manager role on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGDATABASE": "maju_continuity_test",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "psql --set=ON_ERROR_STOP=1 --file=20261103-store-account-manager-role.pg17.test.sql"
  },
  {
    "name": "Verify WO-25 customer items and down on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb customer_items_test\npsql --dbname=customer_items_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261102-WO-25-customer-items.pg17.test.sql\n"
  },
  {
    "name": "Verify WO-25 customer item file audit on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb customer_items_test_ui\npsql --dbname=customer_items_test_ui --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261102-WO-25-customer-items-audit.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-111 manual customer coordinate draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb customer_manual_coordinate_test\npsql --dbname=customer_manual_coordinate_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/2026-11-22-CX-111-customer-manual-coordinate.pg17.test.sql\n"
  },
  {
    "name": "Verify first supplier import to P0 recalculation on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb usable_now_first_import_test\npsql --dbname=usable_now_first_import_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-p0-fixture.sql\npsql --dbname=usable_now_first_import_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261030-pricing-p0.sql\npsql --dbname=usable_now_first_import_test --set=ON_ERROR_STOP=1 --file=tests/sql/usable-now-first-import.pg17.sql\n"
  },
  {
    "name": "Verify company kind (CC-22a) on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb company_kind_cc22a_test\npsql --dbname=company_kind_cc22a_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-p0-fixture.sql\npsql --dbname=company_kind_cc22a_test --file=tests/sql/company-kind-cc22a.pg17.test.sql\n\n"
  },
  {
    "name": "Verify margin templates and folder move (CC-19a) on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb margin_templates_cc19a_test\npsql --dbname=margin_templates_cc19a_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-p0-fixture.sql\npsql --dbname=margin_templates_cc19a_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261030-pricing-p0.sql\npsql --dbname=margin_templates_cc19a_test --file=tests/sql/margin-templates-cc19a.pg17.test.sql\n"
  },
  {
    "name": "Verify category folder order (CC-26a) on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb category_folders_cc26a_test\npsql --dbname=category_folders_cc26a_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-p0-fixture.sql\npsql --dbname=category_folders_cc26a_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261030-pricing-p0.sql\npsql --dbname=category_folders_cc26a_test --file=tests/sql/category-folders-cc26a.pg17.test.sql\n"
  },
  {
    "name": "Verify product delete or hide (CC-24) on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb delete_products_cc24_test\npsql --dbname=delete_products_cc24_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-p0-fixture.sql\npsql --dbname=delete_products_cc24_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261030-pricing-p0.sql\npsql --dbname=delete_products_cc24_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261030-pricing-p1.sql\npsql --dbname=delete_products_cc24_test --file=tests/sql/delete-products-cc24.pg17.test.sql\n"
  },
  {
    "name": "Verify purchase-cost excluded codes (CC-24b) on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb purchase_excluded_codes_cc24b_test\npsql --dbname=purchase_excluded_codes_cc24b_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-p0-fixture.sql\npsql --dbname=purchase_excluded_codes_cc24b_test --file=tests/sql/purchase-cost-excluded-codes-cc24b.pg17.test.sql\n"
  },
  {
    "name": "Verify promotion audience (CC-29a) on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb promotion_audience_cc29a_test\npsql --dbname=promotion_audience_cc29a_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-p0-fixture.sql\npsql --dbname=promotion_audience_cc29a_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261030-pricing-p0.sql\npsql --dbname=promotion_audience_cc29a_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261030-pricing-p1.sql\npsql --dbname=promotion_audience_cc29a_test --file=tests/sql/promotion-audience-cc29a.pg17.test.sql\n\n"
  },
  {
    "name": "Verify purchase-cost batch save and restore draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb purchase_cost_batch_test\npsql --dbname=purchase_cost_batch_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261107-purchase-cost-batch.pg17.test.sql\n"
  },
  {
    "name": "Verify purchase-date v2 draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb purchase_cost_date_v2_test\npsql --dbname=purchase_cost_date_v2_test --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261107-purchase-cost-date-v2.pg17.test.sql\n"
  },
  {
    "name": "Verify L-2 store area approval on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb lead_store_area_test\ncd docs/sql-drafts\npsql --dbname=lead_store_area_test --set=ON_ERROR_STOP=1 --file=20261102-L2-store-area.pg17.test.sql\n"
  },
  {
    "name": "Verify purchase receipt correction draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb purchase_receipt_correction_test\ncd docs/sql-drafts\npsql --dbname=purchase_receipt_correction_test --set=ON_ERROR_STOP=1 --file=20261105-purchase-receipt-corrections.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-89 purchase history edits on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb purchase_history_edits_test\ncd docs/sql-drafts\npsql --dbname=purchase_history_edits_test --set=ON_ERROR_STOP=1 --file=2026-11-18-cx89-purchase-history-edits.pg17.test.sql\n"
  },
  {
    "name": "Verify store-owned cost draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb store_cost_test\ncd docs/sql-drafts\npsql --dbname=store_cost_test --set=ON_ERROR_STOP=1 --file=20261105-store-cost-management.pg17.test.sql\n"
  },
  {
    "name": "Verify atomic store cost batch import draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb store_cost_batch_test\ncd docs/sql-drafts\npsql --dbname=store_cost_batch_test --set=ON_ERROR_STOP=1 --file=20261107-store-cost-batch-import.pg17.test.sql\n"
  },
  {
    "name": "Verify atomic customer import draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb customer_import_atomicity_test\ncd docs/sql-drafts\npsql --dbname=customer_import_atomicity_test --set=ON_ERROR_STOP=1 --file=20261107-customer-import-atomicity.pg17.test.sql\n"
  },
  {
    "name": "Verify store Kakao membership draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb store_kakao_membership_test\ncd docs/sql-drafts\npsql --dbname=store_kakao_membership_test --set=ON_ERROR_STOP=1 --file=20261105-store-kakao-membership.pg17.test.sql\n"
  },
  {
    "name": "Verify store member removal draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb store_member_removal_test\ncd docs/sql-drafts\npsql --dbname=store_member_removal_test --set=ON_ERROR_STOP=1 --file=20261108-store-member-removal.pg17.test.sql\n"
  },
  {
    "name": "Verify customer staff preregistration draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb store_customer_staff_prereg_test\ncd docs/sql-drafts\npsql --dbname=store_customer_staff_prereg_test --set=ON_ERROR_STOP=1 --file=2026-12-04-store-customer-staff-prereg.pg17.test.sql\n"
  },
  {
    "name": "Verify store owner activation draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb store_owner_activation_test\ncd docs/sql-drafts\npsql --dbname=store_owner_activation_test --set=ON_ERROR_STOP=1 --file=20261107-store-owner-activation.pg17.test.sql\nif psql --dbname=store_owner_activation_test --set=ON_ERROR_STOP=1 --file=20261107-store-owner-activation.down.sql; then\n  echo \"owner activation rollback unexpectedly accepted existing history\"\n  exit 1\nfi\npsql --dbname=store_owner_activation_test --set=ON_ERROR_STOP=1 <<'SQL'\ndo $$ begin\n  if to_regclass('public.store_owner_activation_requests') is null\n    or to_regprocedure('public.prepare_store_owner_activation_v1(uuid,uuid,uuid,text)') is null\n    or to_regprocedure('public.activate_store_owner_v1(text,uuid,text,timestamptz,text,text,timestamptz,text)') is null\n  then raise exception 'rejected_activation_rollback_changed_schema'; end if;\nend $$;\nSQL\n"
  },
  {
    "name": "Verify selling price direction opt-in on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb storefront_price_direction_test\npsql --dbname=storefront_price_direction_test --set=ON_ERROR_STOP=1 --file=tests/sql/storefront-price-direction.pg17.test.sql\n"
  },
  {
    "name": "Verify document archive without removing links or orders on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb pricing_document_archive_test\npsql --dbname=pricing_document_archive_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-document-archive.pg17.test.sql\ncreatedb pricing_document_save_errors_test\npsql --dbname=pricing_document_save_errors_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-document-save-errors.pg17.test.sql\ncreatedb pricing_promotion_tax_source_test\npsql --dbname=pricing_promotion_tax_source_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-promotion-tax-source.pg17.test.sql\ncreatedb document_display_storage_test\npsql --dbname=document_display_storage_test --set=ON_ERROR_STOP=1 --file=tests/sql/document-display-storage.pg17.test.sql\ncreatedb pricing_document_tax_refresh_test\npsql --dbname=pricing_document_tax_refresh_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-document-tax-refresh.pg17.test.sql\ncreatedb document_footer_format_test\npsql --dbname=document_footer_format_test --set=ON_ERROR_STOP=1 --file=tests/sql/document-footer-format.pg17.test.sql\ncreatedb document_vat_contract_test\npsql --dbname=document_vat_contract_test --set=ON_ERROR_STOP=1 --file=tests/sql/document-vat-contract.pg17.test.sql\n"
  },
  {
    "name": "Verify lead-sharing runtime contracts on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb lead_share_runtime_test\npsql --dbname=lead_share_runtime_test --set=ON_ERROR_STOP=1 --file=.ci-lead-share-schema/tests/sql/pricing-lead-document-share-migrations.pg17.test.sql\npsql --dbname=lead_share_runtime_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-lead-share-runtime.pg17.test.sql\npsql --dbname=lead_share_runtime_test --set=ON_ERROR_STOP=1 --file=.ci-lead-share-schema/tests/sql/pricing-lead-share-atomic.pg17.test.sql\nnode scripts/test-lead-share-concurrency.mjs\ncreatedb lead_share_policy_test\npsql --dbname=lead_share_policy_test --set=ON_ERROR_STOP=1 --file=.ci-lead-share-schema/tests/sql/pricing-lead-document-share.pg17.test.sql\n"
  },
  {
    "name": "Verify lead document share draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb pricing_lead_document_share_test\npsql --dbname=pricing_lead_document_share_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-lead-document-share.pg17.test.sql\ncreatedb pricing_lead_document_share_migrations_test\npsql --dbname=pricing_lead_document_share_migrations_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-lead-document-share-migrations.pg17.test.sql\npsql --dbname=pricing_lead_document_share_migrations_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-lead-share-atomic.pg17.test.sql\ncreatedb pricing_public_document_entry_test\npsql --dbname=pricing_public_document_entry_test --set=ON_ERROR_STOP=1 --file=tests/sql/public-document-entry-09.pg17.test.sql\ncreatedb pricing_lead_share_company_delete_test\npsql --dbname=pricing_lead_share_company_delete_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-lead-share-company-delete.pg17.test.sql\n"
  },
  {
    "name": "Verify Songpa delivery seed draft on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb songpa_delivery_seed_test\npsql --dbname=songpa_delivery_seed_test --set=ON_ERROR_STOP=1 --file=tests/sql/songpa-delivery-seed.pg17.test.sql\n"
  },
  {
    "name": "Verify compatible member ordering on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres",
      "PGDATABASE": "store_member_order_test"
    },
    "script": "createdb store_member_order_test\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-member-order.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/order-settings-defaults-09.pg17.test.sql\nnpm ci --ignore-scripts\nnode scripts/test-store-member-order-concurrency.mjs\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-member-full-journey.pg17.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-preopening.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/pending-delivery-order.pg17.test.sql\nif psql --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261110-09-pending-delivery-order.down.sql; then\n  echo \"pending delivery rollback unexpectedly accepted existing orders\"\n  exit 1\nfi\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-profiles-cx10.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-connect-cx12.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-customer-review-cx13.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-profile-notifications-s2b.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-account-order-s2a.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-cx60-identity-settings.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-profile-delivery-cx71.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --set=CX75_DELIVERY_SQL=\"$GITHUB_WORKSPACE/.ci-cx75-delivery/docs/sql-drafts/20261108-09-order-delivery-producer.sql\" --file=tests/sql/store-order-core-cx75.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-order-one-per-day-cx157.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-order-vat-consistency.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-profile-member-invitations-cx77.pg17.test.sql\ncreatedb store_price_visibility_cx122_test\npsql --dbname=store_price_visibility_cx122_test --set=ON_ERROR_STOP=1 --file=tests/sql/store-price-visibility-cx122.pg17.test.sql\ncreatedb store_promotion_availability_09_test\npsql --dbname=store_promotion_availability_09_test --set=ON_ERROR_STOP=1 --file=tests/sql/storefront-promotion-availability.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-settlement-account-cx101.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-68 order money safety and performance on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb order_money_safety_cx68_test\npsql --dbname=order_money_safety_cx68_test --set=ON_ERROR_STOP=1 --file=tests/sql/order-money-safety-cx68.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-08 promotion reservations on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres",
      "PGDATABASE": "store_member_order_test_cx08"
    },
    "script": "createdb store_member_order_test_cx08\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/store-member-order.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/promotion-reservation-cx08.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/promotion-audience-orders-cc29b.pg17.test.sql\npsql --set=ON_ERROR_STOP=1 --file=tests/sql/promotion-normal-price-cc29c.pg17.test.sql\nnode scripts/test-promotion-reservation-cx08.mjs\n"
  },
  {
    "name": "Verify disposable storefront fixture on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres"
    },
    "script": "createdb storefront_synthetic_fixture_test\npsql --dbname=storefront_synthetic_fixture_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-p1-fixture.sql\npsql --dbname=storefront_synthetic_fixture_test --set=ON_ERROR_STOP=1 --file=supabase/migrations/20261102114600_pricing_p0.sql\npsql --dbname=storefront_synthetic_fixture_test --set=ON_ERROR_STOP=1 --file=supabase/migrations/20261102114601_pricing_p1.sql\npsql --dbname=storefront_synthetic_fixture_test --set=ON_ERROR_STOP=1 --file=tests/sql/pricing-p2-fixture.sql\npsql --dbname=storefront_synthetic_fixture_test --set=ON_ERROR_STOP=1 --file=supabase/migrations/20261102114602_pricing_p2_store_ordering.sql\npsql --dbname=storefront_synthetic_fixture_test --set=ON_ERROR_STOP=1 --file=tests/sql/storefront-synthetic-fixture.pg17.sql\n"
  },
  {
    "name": "Verify CX-S1 atomic mobile sales photo on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": { "PGHOST": "127.0.0.1", "PGPORT": "5432", "PGUSER": "postgres", "PGPASSWORD": "postgres", "PGDATABASE": "cx_s1_sales_photo_test" },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=20261221-cx-s1-sales-photo.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-F2 store inquiries on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": { "PGHOST": "127.0.0.1", "PGPORT": "5432", "PGUSER": "postgres", "PGPASSWORD": "postgres", "PGDATABASE": "cx_f2_store_inquiries_test" },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-12-27-store-inquiries.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-N1 store inquiry notifications on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": { "PGHOST": "127.0.0.1", "PGPORT": "5432", "PGUSER": "postgres", "PGPASSWORD": "postgres", "PGDATABASE": "cx_n1_store_inquiry_notification_test" },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=2026-12-27-cx-n1-store-inquiry-notification.pg17.test.sql\n"
  },
  {
    "name": "Verify CX-F3c signup lead finalization on PostgreSQL 17",
    "cwd": ".",
    "env": {
      "PGHOST": "127.0.0.1",
      "PGPORT": "5432",
      "PGUSER": "postgres",
      "PGPASSWORD": "postgres",
      "PGDATABASE": "cx_f3c_signup_lead_test"
    },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=docs/sql-drafts/20261227-cx-f3c-store-signup-lead.pg17.test.sql\nnode scripts/test-signup-lead-match-pg17.mjs\n"
  },
  {
    "name": "Verify CX-L2 lead link reviews on PostgreSQL 17",
    "cwd": "docs/sql-drafts",
    "env": { "PGHOST": "127.0.0.1", "PGPORT": "5432", "PGUSER": "postgres", "PGPASSWORD": "postgres", "PGDATABASE": "cx_l2_lead_link_reviews_test" },
    "script": "createdb \"$PGDATABASE\"\npsql --set=ON_ERROR_STOP=1 --file=20261227-cx-l2-lead-link-reviews.pg17.test.sql\nnode ../../scripts/test-lead-link-reviews-concurrency-pg17.mjs\npsql --set=ON_ERROR_STOP=1 --file=20261227-cx-l2-lead-link-reviews.down.sql\npsql --set=ON_ERROR_STOP=1 --command=\"do \\\$\\\$ begin assert to_regprocedure('public.resolve_lead_link_review_v1(uuid,uuid,uuid,uuid,text)') is null, 'CX-L2 down failed'; end \\\$\\\$;\"\n"
  }
];
