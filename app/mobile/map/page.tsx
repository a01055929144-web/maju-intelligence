import { MobileSalesPage } from "../mobile-sales-page";

export default async function Page({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const resolvedSearchParams = await searchParams;
  const tab = resolvedSearchParams?.tab;
  const initialMode = tab === "new" || tab === "reminder" || tab === "route" ? tab : "sales";
  return <MobileSalesPage fixture={resolvedSearchParams?.fixture === "m2"} initialMode={initialMode} page="map" />;
}
