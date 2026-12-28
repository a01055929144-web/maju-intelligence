import { createHash } from "node:crypto";
import { writeAdminAuditLog } from "@/lib/store";
import { supabaseRequest } from "@/lib/store/00-core";
import { geocodeAddress } from "@/lib/kakao-address-geocode";
import { lookupAdministrativeDong } from "@/lib/kakao-region-dong";

type Lead = { id: string; address: string | null; latitude: number | null; longitude: number | null; administrative_dong: string | null; updated_at: string };
const table = "business_permit_leads";
const fields = "id,address,latitude,longitude,administrative_dong,updated_at";
const locationFilter = 'or=(latitude.is.null,longitude.is.null,administrative_dong.is.null,administrative_dong.eq."")';
const missing = "merged_into_lead_id=is.null&" + locationFilter;
const revision = (row: Lead) => createHash("sha256").update(JSON.stringify(row)).digest("hex");
const pageSize = 25;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

async function list(companyId: string, page: number) {
  const companies = [];
  let total = 0;
  const scope = companyId ? "&id=eq." + companyId : "";
  for (let offset = 0; ; offset += 100) {
    const rows = await supabaseRequest<{id:string; name:string; business_permit_leads:{count:number}[]}[]>(
      `companies?select=id,name,business_permit_leads(count)&order=id.asc&limit=100&offset=${offset}${scope}&business_permit_leads.merged_into_lead_id=is.null&business_permit_leads.${locationFilter}`
    );
    for (const row of rows) {
      const count = row.business_permit_leads[0]?.count ?? 0;
      if (count) companies.push({companyId:row.id, companyName:row.name, count});
      total += count;
    }
    if (rows.length < 100) break;
  }
  const rows = companyId ? await supabaseRequest<Lead[]>(
    `${table}?select=${fields}&company_id=eq.${companyId}&${missing}&order=id.asc&limit=25&offset=${(page-1)*pageSize}`
  ) : [];
  const items = rows.map(row => ({leadId:row.id, address:row.address ?? "", status:"waiting", revision:revision(row)}));
  return {companies, items, total, page, pageSize};
}

export async function missingLocations(request: Request) {
  const query = new URL(request.url).searchParams;
  const read = request.method === "GET";
  const input = read ? Object.fromEntries(query) : await request.json().catch(() => null);
  const companyId = input?.companyId ?? "";
  if (typeof companyId !== "string" || ((!read || companyId) && !uuid.test(companyId))) return Response.json({}, {status:400});
  if (read) {
    const page = Number(input.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(page * pageSize)) return Response.json({}, {status:400});
    return Response.json(await list(companyId, page), {headers:{"Cache-Control":"private, no-store"}});
  }
  if (typeof input.leadId !== "string" || !uuid.test(input.leadId) || typeof input.revision !== "string") return Response.json({}, {status:400});
  const scope = `${table}?select=${fields}&company_id=eq.${companyId}&id=eq.${input.leadId}&merged_into_lead_id=is.null`;
  const [row] = await supabaseRequest<Lead[]>(scope);
  if (!row) return Response.json({}, {status:404});
  if (revision(row) !== input.revision || (row.latitude != null && row.longitude != null && row.administrative_dong)) return Response.json({}, {status:409});
  const raw = request.method === "PATCH" ? input.address : row.address;
  const address = typeof raw === "string" ? raw.trim() : "";
  if (!address || address.length > 200 || /[\u0000-\u001f]/.test(address)) return Response.json({}, {status:422});
  const point = await geocodeAddress(address).catch(() => null);
  const dong = point && await lookupAdministrativeDong(point.lat, point.lng).catch(() => null);
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng) || !dong || !/[동읍면가리]$/.test(dong.trim())) {
    return Response.json({status:"failed", revision:input.revision});
  }
  const [saved] = await supabaseRequest<Lead[]>(scope + "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&" + locationFilter, {
    method:"PATCH", headers:{Prefer:"return=representation"},
    body:JSON.stringify({address, latitude:point.lat, longitude:point.lng, administrative_dong:dong.trim(), updated_at:new Date().toISOString()})
  });
  if (!saved) return Response.json({}, {status:409});
  await writeAdminAuditLog({action:"lead_address_fixed", companyId, targetType:table, targetId:row.id, metadata:{method:request.method}});
  return Response.json({status:"resolved", revision:revision(saved)});
}
