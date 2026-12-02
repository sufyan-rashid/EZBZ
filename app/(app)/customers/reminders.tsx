import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, View } from "react-native";
import { Text } from "../../../src/components/translated";
import { supabase } from "../../../src/lib/supabase";
import { useBusiness } from "../../../src/hooks/useBusiness";
import { can } from "../../../src/lib/permissions";
import { formatCurrency } from "../../../src/lib/currency";
import { openWhatsApp } from "../../../src/lib/whatsapp";
import { formStyles } from "../../../src/lib/formStyles";
import { theme } from "../../../src/lib/theme";
import { Button } from "../../../src/components/button";
import { ListRow, StatusPill, listStyles } from "../../../src/components/list-table";

type Due = { id: string; name: string; phone: string | null; total_due: number };

// Everyone who owes money, with a WhatsApp reminder each. WhatsApp opens
// one chat at a time, so "Send next" walks down the list.
export default function UdhaarReminders() {
  const { business, permissions } = useBusiness();
  const [rows, setRows] = useState<Due[]>([]);
  const [sent, setSent] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    if (!business) return;
    const { data, error } = await supabase.rpc("get_customers_with_balance", { p_business_id: business.id });
    if (error) console.log("Dues:", error.message);
    setRows(((data as Due[] | null) ?? []).filter((c) => Number(c.total_due) > 0).sort((a, b) => b.total_due - a.total_due));
  }, [business?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!can(permissions, "customers", "view")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>You don&apos;t have permission to view customers.</Text>
      </View>
    );
  }

  function remind(c: Due) {
    if (!c.phone) return;
    const ok = openWhatsApp(
      c.phone,
      `Assalam o Alaikum ${c.name}, ${business?.name ?? ""} ki taraf se yaad dihani: aap ke khate mein ${formatCurrency(c.total_due)} baqi hain. Shukriya!`,
    );
    if (ok) setSent((s) => ({ ...s, [c.id]: true }));
  }

  const withPhone = rows.filter((r) => r.phone);
  const next = withPhone.find((r) => !sent[r.id]);
  const total = rows.reduce((s, r) => s + Number(r.total_due), 0);

  return (
    <View style={[formStyles.screen, { padding: theme.spacing.lg }]}>
      <View style={[formStyles.card, formStyles.rowBetween]}>
        <View>
          <Text style={formStyles.label}>{`${rows.length} customers owe`}</Text>
          <Text style={formStyles.big}>{formatCurrency(total)}</Text>
        </View>
        {next ? (
          <Button title={`Send next: ${next.name}`} size="sm" onPress={() => remind(next)} />
        ) : withPhone.length > 0 ? (
          <StatusPill tone="success" label="All reminded" />
        ) : null}
      </View>
      <Text style={formStyles.hint}>
        Each tap opens WhatsApp with the message ready. Send it, come back, and tap again for the next customer.
      </Text>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        style={listStyles.card}
        ListEmptyComponent={
          <View style={listStyles.emptyBox}>
            <Text style={listStyles.emptyText}>Nobody owes you anything right now.</Text>
          </View>
        }
        renderItem={({ item }) => (
          <ListRow>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={listStyles.primary} numberOfLines={1}>{item.name}</Text>
              <Text style={listStyles.secondary}>{item.phone ?? "No phone number"}</Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 4 }}>
              <Text style={listStyles.amount}>{formatCurrency(item.total_due)}</Text>
              {item.phone &&
                (sent[item.id] ? (
                  <StatusPill tone="success" label="Sent" />
                ) : (
                  <Button title="Send" size="sm" variant="outline" onPress={() => remind(item)} />
                ))}
            </View>
          </ListRow>
        )}
      />
    </View>
  );
}
