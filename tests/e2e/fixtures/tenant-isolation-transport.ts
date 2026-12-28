import { spawn } from "node:child_process";
import type { APIRequestContext, Page } from "@playwright/test";

// Native HTTP reaches the real Next server, without Playwright recording cookie
// headers or response payloads. Only loopback destinations are permitted.
async function localHttp(client: APIRequestContext, url: string, method: "GET" | "POST", options?: Parameters<APIRequestContext["post"]>[1]) {
  const target = new URL(url);
  if (!["127.0.0.1", "localhost"].includes(target.hostname)) throw new Error("Only synthetic loopback HTTP is allowed");
  try {
    const state = await client.storageState();
    const cookie = state.cookies.filter(row => row.domain.replace(/^\./, "") === target.hostname && target.pathname.startsWith(row.path)).map(row => `${row.name}=${row.value}`).join("; ");
    const response = await fetch(url, { method, redirect: "manual", signal: AbortSignal.timeout(options?.timeout || 120_000),
      headers: { ...(method === "POST" ? { "content-type": "application/json" } : {}), ...options?.headers, cookie },
      ...(method === "POST" && options?.data !== undefined ? { body: JSON.stringify(options.data) } : {}) });
    const body = await response.text();
    return { status: () => response.status, headers: () => Object.fromEntries(Array.from(response.headers)), text: async () => body,
      json: async () => { try { return JSON.parse(body); } catch { throw new Error("Synthetic JSON response unavailable"); } } };
  } catch { throw new Error(`Synthetic ${method} incomplete: ${target.pathname}`); }
}
export function safeGet(client: APIRequestContext, url: string, options?: Parameters<APIRequestContext["get"]>[1]) { return localHttp(client, url, "GET", options); }
export function safePost(client: APIRequestContext, url: string, options?: Parameters<APIRequestContext["post"]>[1]) { return localHttp(client, url, "POST", options); }
export async function safeGoto(page: Page, url: string, options?: Parameters<Page["goto"]>[1]) {
  try { return await page.goto(url, options); } catch { throw new Error(`Synthetic navigation incomplete: ${new URL(url).pathname}`); }
}
type Input = { root: string; origin: string; slug: string; cookie: string; expectedA: string; expectedB: string };
export type QrResult = { status: number; pathname: string; issuer: "A" | "B" | "unexpected" };
/** Actual GET export, TypeScript compilation only; no resolver/business mocks. */
export async function invokeActualQrHandler(input: Input, env: NodeJS.ProcessEnv): Promise<QrResult> {
  const worker = String.raw`
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript');
console.log=console.info=console.warn=console.error=()=>{};
let raw='';process.stdin.on('data',c=>raw+=c);process.stdin.on('end',async()=>{
 try{
  const input=JSON.parse(raw),resolve=Module._resolveFilename;
  const marker=path.join(path.dirname(require.resolve('next/package.json')),'dist/compiled/server-only/empty.js');
  Module._resolveFilename=function(id,parent,...rest){return resolve.call(this,id==='server-only'?marker:id.startsWith('@/')?path.join(input.root,id.slice(2)):id,parent,...rest)};
  const compile=(m,file)=>m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,file);
  require.extensions['.ts']=compile;require.extensions['.tsx']=compile;
  const {GET}=require(path.join(input.root,'app/c/[slug]/route.ts'));
  const {NextRequest}=require('next/server');
  const response=await GET(new NextRequest(input.origin+'/c/'+input.slug,{headers:{cookie:input.cookie}}),{params:Promise.resolve({slug:input.slug})});
  const location=response.headers.get('location'),url=location?new URL(location,input.origin):null;
  process.stdout.write(JSON.stringify({status:response.status,pathname:url?.pathname||'',issuer:url?.hash==='#'+input.expectedA?'A':url?.hash==='#'+input.expectedB?'B':'unexpected'}));
 }catch(error){process.stdout.write(JSON.stringify({error:error?.code||error?.name||'handler_failed',kind:/createContext|React|react/.test(String(error?.message))?'react-runtime':/Cannot use import|Unexpected token/.test(String(error?.message))?'module-format':'other',frames:String(error?.stack||'').split('\n').slice(1,5).map(line=>{const match=line.match(/([A-Za-z0-9_.-]+\.(?:ts|tsx|js|cjs)):(\d+):\d+/);return match?match[1]+':'+match[2]:''}).filter(Boolean)}));process.exitCode=1}
});`;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["-e", worker], { cwd: input.root, env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    let output = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("Actual QR GET isolated execution timed out")); }, 60_000);
    child.stdout.on("data", chunk => { output = (output + String(chunk)).slice(-2000); });
    child.once("error", () => { clearTimeout(timer); reject(new Error("Actual QR GET worker unavailable")); });
    child.once("close", () => {
      clearTimeout(timer);
      try {
        const result = JSON.parse(output);
        if (typeof result.status !== "number") {
          const code = /^[A-Za-z_]+$/.test(result.error || "") ? result.error : "unknown";
          const kind = ["react-runtime", "module-format", "other"].includes(result.kind) ? result.kind : "other";
          const frames = Array.isArray(result.frames) ? result.frames.filter((frame: unknown) => typeof frame === "string" && /^[A-Za-z0-9_.-]+:\d+$/.test(frame)).join(",") : "";
          reject(new Error(`Actual QR GET worker unavailable (${code}/${kind}; ${frames})`)); return;
        }
        resolve(result);
      } catch { reject(new Error("Actual QR GET worker could not produce a safe result")); }
    });
    child.stdin.end(JSON.stringify(input));
  });
}
