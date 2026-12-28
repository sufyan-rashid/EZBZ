import { setSubscriptionActiveForErrors } from "../lib/errors";
import {
    createContext,
    ReactNode,
    useContext,
    useEffect,
    useState,
} from "react";
import { supabase } from "../lib/supabase";
import { cachedRead } from "../lib/offlineCache";
import { getEffectiveStatus, EffectiveSubscriptionStatus } from "../lib/subscriptionStatus";
import { useBusiness } from "./useBusiness";
import { devModules, hasModule as moduleOn, ModuleKey } from "../lib/modules";

type Subscription = {
  id: string;
  plan: string;
  status: string;
  amount: number;
  currency: string;
  start_date: string | null;
  expiry_date: string | null;
  // Modules the shop has; null or missing means every module.
  modules?: string[] | null;
};
type SubscriptionContextType = {
  subscription: Subscription | null;
  effectiveStatus: EffectiveSubscriptionStatus;
  isActive: boolean;
  loading: boolean;
  hasModule: (key: ModuleKey) => boolean;
  refreshSubscription: () => Promise<void>;
};
const SubscriptionContext = createContext<SubscriptionContextType>({
  subscription: null,
  effectiveStatus: "pending",
  isActive: false,
  loading: true,
  hasModule: () => true,
  refreshSubscription: async () => {},
});

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { business, loading: businessLoading } = useBusiness();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);

  async function fetchSubscription() {
    if (!business) {
      setSubscription(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    // Offline, the last saved copy is used; its expiry date still decides
    // whether the subscription is active, so being offline never unlocks or
    // locks the app by itself.
    const { data, error } = await cachedRead(`subscription_${business.id}`, () =>
      supabase.from("subscriptions").select("*").eq("business_id", business.id).maybeSingle(),
    );
    if (error) console.log("Error fetching subscription:", (error as any)?.message ?? error);
    setSubscription((data as Subscription | null) ?? null);
    setLoading(false);
  }

  useEffect(() => {
    if (businessLoading) {
      setLoading(true);
      return;
    }
    fetchSubscription();
  }, [business?.id, businessLoading]);

  const effectiveStatus = getEffectiveStatus(subscription?.status, subscription?.expiry_date);
  const isActive = effectiveStatus === "active" || effectiveStatus === "trial";
  if (!loading) setSubscriptionActiveForErrors(isActive);

  return (
    <SubscriptionContext.Provider
      value={{
        subscription,
        effectiveStatus,
        isActive,
        loading,
        hasModule: (key: ModuleKey) => moduleOn(devModules(subscription?.modules), key),
        refreshSubscription: fetchSubscription,
      }}
    >
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription() {
  return useContext(SubscriptionContext);
}
