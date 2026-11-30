import { supabase } from "./supabase";

// Cost prices are not readable from the products table; the server hands
// them out only to members allowed to see them (owner, product editors,
// stock managers, report viewers). Returns {} for everyone else.
export async function fetchProductCosts(businessId: string, productIds?: string[]): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc("get_product_costs", {
    p_business_id: businessId,
    p_product_ids: productIds ?? null,
  });
  if (error) {
    console.log("Cost prices unavailable:", error.message);
    return {};
  }
  const costs: Record<string, number> = {};
  for (const row of (data as { id: string; cost_price: number }[] | null) ?? []) costs[row.id] = Number(row.cost_price);
  return costs;
}
