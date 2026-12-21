// Isolated browser proof using the production queue/transport modules and a synthetic staff ID.
// Run: node tests/cx-s1-offline-queue-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function moduleSource(file, withoutImport = false) {
  let source = fs.readFileSync(path.join(root, file), 'utf8');
  if (withoutImport) source = source.replace(/^import .*?;\r?\n/m, '');
  return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
}

(async () => {
  const executablePath = process.env.CI ? undefined : 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.exposeFunction('__setSyntheticOffline', offline => context.setOffline(offline));
  await page.route('http://fixture.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>CX-S1 synthetic queue</title>' }));
  try {
    await page.goto('http://fixture.test/');
    const result = await page.evaluate(async ({ queueJs, transportJs }) => {
      const load = async source => {
        const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
        try { return await import(url); } finally { URL.revokeObjectURL(url); }
      };
      const queue = await load(queueJs);
      const transport = await load(transportJs);
      const companyId = 'synthetic-company', userId = 'synthetic-staff', key = 'synthetic-photo-key-0001';
      const photo = new File(['synthetic photo'], 'photo.jpg', { type: 'image/jpeg' });
      const payload = { companyId, userId, leadId: 'synthetic-lead', photo, memo: 'synthetic visit',
        action: { actionType: 'visit', result: 'interested' }, items: [{ itemName: 'synthetic sample' }] };
      const before = (await queue.listOfflineRequests('sales_photo')).length;
      await window.__setSyntheticOffline(true);
      const offlineObserved = !navigator.onLine;
      await queue.enqueueOfflineRequest({ id: key, idempotencyKey: key, createdAt: new Date().toISOString(), kind: 'sales_photo', payload });
      const pending = await queue.listOfflineRequests('sales_photo', item => item.payload.companyId === companyId && item.payload.userId === userId);
      const afterOffline = pending.length;
      await window.__setSyntheticOffline(false);
      const onlineObserved = navigator.onLine;
      let writes = 0;
      const keys = [];
      const fetchStub = async (url, init) => {
        if (url === '/api/field-records/upload-urls') return Response.json({ uploads: [{ path: 'synthetic-company/field-records/hash/0.jpg', uploadUrl: 'https://storage.test/photo' }] });
        if (url === 'https://storage.test/photo') return new Response(null, { status: 200 });
        if (url === '/api/customer/structured-field-records') {
          writes += 1;
          const body = JSON.parse(init.body);
          keys.push(body.idempotencyKey);
          return Response.json({ record: { actionId: 'synthetic-action', replayed: false } });
        }
        throw new Error(`unexpected ${url}`);
      };
      await queue.flushOfflineRequests(pending, async item => {
        await transport.sendSalesPhoto(item.payload, item.idempotencyKey, fetchStub);
        await queue.removeOfflineRequest(item.idempotencyKey);
        return true;
      });
      const afterOnline = (await queue.listOfflineRequests('sales_photo')).length;
      return { width: innerWidth, before, afterOffline, afterOnline, offlineObserved, onlineObserved, writes, keys };
    }, { queueJs: moduleSource('lib/offline-queue.ts'), transportJs: moduleSource('application/mobile-sales/photo-record.ts', true) });
    assert.deepEqual(result, { width: 390, before: 0, afterOffline: 1, afterOnline: 0,
      offlineObserved: true, onlineObserved: true, writes: 1, keys: ['synthetic-photo-key-0001'] });
    console.log('PASS CX-S1 browser queue 390: 0 → 1 → 0, one synthetic action request, same key');
  } finally { await context.close(); await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
