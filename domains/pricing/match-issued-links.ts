type IssuedLink = { customerId: string; url: string; created: boolean };

export function matchIssuedLinks(selected: readonly string[], customers: readonly { id: string; customer_name: string }[], links: readonly IssuedLink[]) {
  const names = new Map(customers.map(customer => [customer.id, customer.customer_name]));
  const issued = new Map(links.map(link => [link.customerId, link]));
  if (!selected.length || new Set(selected).size !== selected.length || links.length !== selected.length || issued.size !== selected.length) return null;
  if (selected.some(id => !names.get(id) || !issued.get(id)?.url)) return null;
  return selected.map(id => ({ ...issued.get(id)!, name: names.get(id)! }));
}
