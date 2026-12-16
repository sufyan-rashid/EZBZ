import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
  useEffectEvent,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { useAuth } from "./useAuth";
import NetInfo from "@react-native-community/netinfo";
import { cachedRead } from "../lib/offlineCache";
import { fullAccessPermissions, GranularPermissions } from "../lib/permissions";
import { setReceiptSettings } from "../lib/invoice";
import { maskPermissions } from "../lib/modules";

const ACTIVE_BUSINESS_KEY = "ezbz_active_business_id";

type Business = {
  id: string;
  name: string;
  category: string | null;
  phone: string | null;
  address: string | null;
  currency: string;
  logo_url: string | null;
  receipt_footer?: string | null;
  receipt_show_logo?: boolean | null;
  receipt_width?: number | null;
  // Put on every new sale; 0 means none.
  default_discount_type?: "flat" | "percentage" | null;
  default_discount_value?: number | null;
  // Medicine batches and expiry dates, and how many days ahead to warn.
  track_expiry?: boolean | null;
  expiry_alert_days?: number | null;
};
export type Permissions = GranularPermissions;
export type Membership = {
  memberId: string;
  role: string;
  permissions: Permissions;
  business: Business;
};

type BusinessContextType = {
  business: Business | null;
  permissions: Permissions;
  memberId: string | null;
  role: string | null;
  isPlatformAdmin: boolean;
  loading: boolean;
  memberships: Membership[];
  needsBusinessPicker: boolean;
  switchBusiness: (businessId: string) => Promise<void>;
  refreshBusiness: () => Promise<void>;
};
const BusinessContext = createContext<BusinessContextType>({
  business: null,
  permissions: {},
  memberId: null,
  role: null,
  isPlatformAdmin: false,
  loading: true,
  memberships: [],
  needsBusinessPicker: false,
  switchBusiness: async () => {},
  refreshBusiness: async () => {},
});

export function BusinessProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [activeBusinessId, setActiveBusinessId] = useState<string | null>(null);
  const [needsBusinessPicker, setNeedsBusinessPicker] = useState(false);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadedFromCache, setLoadedFromCache] = useState(false);

  async function fetchBusiness() {
    if (!session) {
      setMemberships([]);
      setActiveBusinessId(null);
      setNeedsBusinessPicker(false);
      setIsPlatformAdmin(false);
      setLoading(false);
      return;
    }
    setLoading(true);

    // Opened without internet, the last saved copy keeps the user in their
    // business instead of treating them as having none (which sent them to
    // "create a business").
    const { data: rows, fromCache, error: rowsError } = await cachedRead(`memberships_${session.user.id}`, () =>
      supabase
        .from("business_members")
        .select(
          "id, role, permissions, created_at, business:businesses(id, name, category, phone, address, currency, logo_url, receipt_footer, receipt_show_logo, receipt_width, default_discount_type, default_discount_value, track_expiry, expiry_alert_days)",
        )
        .eq("user_id", session.user.id)
        .order("created_at"),
    );
    if (rowsError) console.log("Error fetching business memberships:", (rowsError as any)?.message ?? rowsError);
    setLoadedFromCache(fromCache);

    const list: Membership[] = ((rows as any[]) ?? []).map((r) => ({
      memberId: r.id,
      role: r.role,
      permissions: (r.permissions as Permissions) ?? {},
      business: r.business,
    }));
    setMemberships(list);

    const stored = await AsyncStorage.getItem(ACTIVE_BUSINESS_KEY);
    const storedValid = stored && list.some((m) => m.business.id === stored);

    if (storedValid) {
      setActiveBusinessId(stored);
      setNeedsBusinessPicker(false);
    } else if (list.length === 1) {
      setActiveBusinessId(list[0].business.id);
      setNeedsBusinessPicker(false);
    } else if (list.length > 1) {
      setActiveBusinessId(null);
      setNeedsBusinessPicker(true);
    } else {
      setActiveBusinessId(null);
      setNeedsBusinessPicker(false);
    }

    const { data: profile } = await cachedRead(`profile_${session.user.id}`, () =>
      supabase.from("profiles").select("is_platform_admin").eq("id", session.user.id).maybeSingle(),
    );
    setIsPlatformAdmin(!!(profile as { is_platform_admin?: boolean } | null)?.is_platform_admin);

    setLoading(false);
  }

  async function switchBusiness(businessId: string) {
    await AsyncStorage.setItem(ACTIVE_BUSINESS_KEY, businessId);
    setActiveBusinessId(businessId);
    setNeedsBusinessPicker(false);
  }

  useEffect(() => {
    fetchBusiness();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // Loaded from the offline copy: reload for real once internet is back.
  const onConnected = useEffectEvent(() => {
    if (loadedFromCache) fetchBusiness();
  });
  useEffect(() => {
    return NetInfo.addEventListener((state) => {
      if (state.isConnected !== false) onConnected();
    });
  }, []);

  const active = useMemo(
    () => memberships.find((m) => m.business.id === activeBusinessId) ?? null,
    [memberships, activeBusinessId],
  );

  // The shop's modules (null = every module). A part of the app outside the
  // plan counts as no access, so every screen that checks permissions hides
  // it without knowing about modules. If this can't be read (offline with no
  // saved copy), nothing is hidden; the server still checks.
  const [loadedModules, setLoadedModules] = useState<{ businessId: string; modules: string[] | null } | null>(null);
  const activeId = active?.business.id ?? null;
  const modules = loadedModules && loadedModules.businessId === activeId ? loadedModules.modules : null;
  useEffect(() => {
    if (!activeId) return;
    let live = true;
    cachedRead(`modules_${activeId}`, () =>
      supabase.from("subscriptions").select("modules").eq("business_id", activeId).maybeSingle(),
    ).then(({ data }) => {
      const list = ((data as { modules?: string[] | null } | null)?.modules as string[] | null) ?? null;
      if (live) setLoadedModules({ businessId: activeId, modules: list });
    });
    return () => {
      live = false;
    };
  }, [activeId, memberships]);

  // Without the expiry module the shop works as if expiry tracking is off.
  const activeBusiness = useMemo(() => {
    const b = active?.business ?? null;
    return b && b.track_expiry && modules && !modules.includes("expiry") ? { ...b, track_expiry: false } : b;
  }, [active?.business, modules]);

  useEffect(() => {
    const b = active?.business;
    setReceiptSettings({ footer: b?.receipt_footer ?? null, showLogo: b?.receipt_show_logo ?? true, width: b?.receipt_width ?? 80 });
  }, [active?.business]);

  return (
    <BusinessContext.Provider
      value={{
        business: activeBusiness,
        permissions: maskPermissions(
          active?.role === "Owner" ? { ...fullAccessPermissions(), ...(active?.permissions ?? {}) } : (active?.permissions ?? {}),
          modules,
        ),
        memberId: active?.memberId ?? null,
        role: active?.role ?? null,
        isPlatformAdmin,
        loading,
        memberships,
        needsBusinessPicker,
        switchBusiness,
        refreshBusiness: fetchBusiness,
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness() {
  return useContext(BusinessContext);
}
