import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../../../src/components/translated";
import { Button } from "../../../src/components/button";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { useSubscription } from "../../../src/hooks/useSubscription";
import { formatCurrency } from "../../../src/lib/currency";
import { formStyles } from "../../../src/lib/formStyles";
import { MODULE_INFO, ModuleKey } from "../../../src/lib/modules";
import { supabase } from "../../../src/lib/supabase";
import { openSupportWhatsApp } from "../../../src/lib/support";
import { theme } from "../../../src/lib/theme";
import { useT } from "../../../src/lib/i18n";

type CatalogRow = { key: ModuleKey; name: string; price: number };

// What the shop's plan includes. Only EZBZ turns modules on or off, so the
// owner asks on WhatsApp and the admin updates the plan and the price.
export default function MyPlan() {
  const t = useT();
  const { business } = useBusiness();
  const { subscription, hasModule, effectiveStatus } = useSubscription();
  const [catalog, setCatalog] = useState<CatalogRow[]>([]);

  useEffect(() => {
    supabase.rpc("get_module_catalog").then(({ data }) => setCatalog((data as CatalogRow[] | null) ?? []));
  }, []);

  const onTrial = effectiveStatus === "trial";
  const off = catalog.filter((m) => !hasModule(m.key));

  function ask(names: string[]) {
    openSupportWhatsApp(
      names.length > 0
        ? `Assalam o Alaikum! ${business?.name ?? ""} ke liye ye modules on karwane hain: ${names.join(", ")}.`
        : `Assalam o Alaikum! ${business?.name ?? ""} ke plan ke baare mein baat karni hai.`,
    );
  }

  return (
    <ScrollView style={formStyles.screen} contentContainerStyle={formStyles.container}>
      <View style={formStyles.card}>
        <View style={formStyles.rowBetween}>
          <Text style={formStyles.muted}>Monthly price</Text>
          <Text style={styles.strong}>{subscription?.amount ? formatCurrency(Number(subscription.amount)) : "—"}</Text>
        </View>
        {subscription?.expiry_date && (
          <View style={formStyles.rowBetween}>
            <Text style={formStyles.muted}>{onTrial ? "Trial ends" : "Paid until"}</Text>
            <Text>{new Date(subscription.expiry_date).toLocaleDateString()}</Text>
          </View>
        )}
        {onTrial && !subscription?.modules && (
          <Text style={[formStyles.hint, { marginTop: theme.spacing.sm, marginBottom: 0 }]}>
            Your trial has every module. When you pay, keep only the ones you need.
          </Text>
        )}
      </View>

      <Text style={formStyles.sectionTitle}>Modules</Text>
      {catalog.map((m) => {
        const on = hasModule(m.key);
        return (
          <View key={m.key} style={[formStyles.card, !on && styles.offCard]}>
            <View style={formStyles.rowBetween}>
              <Text style={styles.strong}>{m.name}</Text>
              <Text style={[styles.badge, on ? styles.badgeOn : styles.badgeOff]}>{on ? "On" : "Off"}</Text>
            </View>
            <Text style={formStyles.muted}>{MODULE_INFO[m.key] ?? ""}</Text>
            <Text style={[formStyles.muted, { marginTop: theme.spacing.xs }]}>
              {t("{amount} a month").replace("{amount}", formatCurrency(Number(m.price)))}
            </Text>
          </View>
        );
      })}

      <Text style={formStyles.hint}>{"Only EZBZ can turn modules on or off. Message us and we'll update your plan."}</Text>
      <Button
        title={off.length > 0 ? "Ask to turn on more" : "Talk to EZBZ"}
        onPress={() => ask(off.map((m) => m.name))}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strong: { fontWeight: "600", color: theme.colors.text, fontSize: 16 },
  offCard: { opacity: 0.6 },
  badge: { fontSize: 12, fontWeight: "700", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, overflow: "hidden" },
  badgeOn: { backgroundColor: "#E6F4EA", color: "#1E7B34" },
  badgeOff: { backgroundColor: theme.colors.border, color: theme.colors.muted },
});
