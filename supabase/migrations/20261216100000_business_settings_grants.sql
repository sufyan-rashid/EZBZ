-- businesses has column-level UPDATE grants. The bill settings and the new
-- shop settings (default discount, expiry tracking) were never granted, so
-- saving them failed with "permission denied" even for the owner. Row access
-- is still limited by the "settings editors update business" policy.
grant update (
  receipt_footer, receipt_show_logo, receipt_width,
  default_discount_type, default_discount_value, track_expiry, expiry_alert_days
) on public.businesses to authenticated;
