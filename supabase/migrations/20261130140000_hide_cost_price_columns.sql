-- Release together with the APK that reads cost prices through
-- get_product_costs: older app builds still select products.cost_price and
-- "*" directly, which this blocks.
-- The app reads products and order lines without their cost columns; cost
-- prices come only through get_product_costs for members allowed to see them.
revoke select on public.products from authenticated;
grant select (id, business_id, category_id, name, sku, selling_price, stock_quantity, low_stock_threshold,
  unit, description, is_active, created_at, updated_at, unit_type, pack_size, pack_price)
  on public.products to authenticated;

revoke select on public.order_items from authenticated;
grant select (id, order_id, product_id, quantity, unit_price, subtotal, returned_quantity)
  on public.order_items to authenticated;

