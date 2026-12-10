import { View, Pressable, StyleSheet } from "react-native";
import { Text, TextInput } from "./translated";
import { formatCurrency } from "../lib/currency";
import { DEFAULT_MARGIN, profitOf, suggestPrice } from "../lib/pricing";
import { theme } from "../lib/theme";

type Props = {
  unitType: "each" | "weight" | "pack";
  // tablet, egg… for packs; kg, g… for weight.
  unitLabel: string | null;
  packSize: number | null;
  // For pack products this is what a FULL pack costs.
  cost: string;
  onCost: (v: string) => void;
  // false when this member may not see costs: no cost box, no advice.
  costVisible: boolean;
  packPrice: string;
  onPackPrice: (v: string) => void;
  // For pack products, the price of one loose unit.
  sellingPrice: string;
  onSellingPrice: (v: string) => void;
  editable?: boolean;
};

// Cost first, then the selling prices, each with a suggested price and the
// profit it makes, so the shopkeeper can see at once if a price is too low.
export function PriceFields(props: Props) {
  const { unitType, unitLabel, packSize, cost, costVisible, editable = true } = props;
  const isPack = unitType === "pack";
  const unit = unitLabel?.trim() || (isPack ? "unit" : unitType === "weight" ? "kg" : "");
  const costNum = parseFloat(cost);
  const size = isPack && packSize && packSize > 0 ? packSize : null;
  const unitCost = isPack ? (size && costNum > 0 ? costNum / size : NaN) : costNum;

  return (
    <View>
      {costVisible && (
        <>
          <Text style={styles.label}>
            {isPack ? "Cost of a full pack (Rs.) *" : unitType === "weight" ? `Cost per ${unit} (Rs.) *` : "Cost price (Rs.) *"}
          </Text>
          <TextInput
            style={styles.input}
            placeholder={isPack ? "What you pay for one full pack" : "What you pay for it"}
            keyboardType="decimal-pad"
            value={cost}
            onChangeText={props.onCost}
            editable={editable}
          />
          {isPack && size && costNum > 0 ? (
            <Text style={styles.note}>{`That is ${formatCurrency(Math.round(unitCost * 100) / 100)} per ${unit} (${size} in a pack).`}</Text>
          ) : null}
        </>
      )}

      {isPack && (
        <>
          <Text style={styles.label}>Sell a full pack for (Rs.) *</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={props.packPrice}
            onChangeText={props.onPackPrice}
            editable={editable}
          />
          {costVisible && (
            <Advice price={props.packPrice} cost={costNum} per="pack" onUse={editable ? props.onPackPrice : undefined} />
          )}
        </>
      )}

      <Text style={styles.label}>
        {isPack ? `Sell one ${unit} for (Rs.) *` : unitType === "weight" ? `Sell per ${unit} for (Rs.) *` : "Selling price (Rs.) *"}
      </Text>
      <TextInput
        style={styles.input}
        keyboardType="decimal-pad"
        value={props.sellingPrice}
        onChangeText={props.onSellingPrice}
        editable={editable}
      />
      {costVisible && (
        <Advice
          price={props.sellingPrice}
          cost={unitCost}
          per={isPack || unitType === "weight" ? unit : "piece"}
          onUse={editable ? props.onSellingPrice : undefined}
        />
      )}
    </View>
  );
}

function Advice({ price, cost, per, onUse }: { price: string; cost: number; per: string; onUse?: (v: string) => void }) {
  const suggested = suggestPrice(cost);
  if (suggested == null) return null;
  const priceNum = parseFloat(price);
  const profit = price.trim() !== "" ? profitOf(priceNum, cost) : null;
  const percent = Math.round(DEFAULT_MARGIN * 100);

  return (
    <View style={styles.advice}>
      {profit &&
        (profit.amount < 0 ? (
          <Text style={[styles.adviceText, { color: theme.colors.error }]}>
            {`Loss of ${formatCurrency(-profit.amount)} per ${per}. This is below your cost.`}
          </Text>
        ) : (
          <Text style={[styles.adviceText, { color: profit.amount === 0 ? theme.colors.warning : theme.colors.success }]}>
            {`Profit ${formatCurrency(profit.amount)} per ${per} (${profit.percent}%)`}
          </Text>
        ))}
      {(!profit || Math.abs(priceNum - suggested) > 0.005) && (
        <View style={styles.suggestRow}>
          <Text style={styles.suggestText}>{`Suggested: ${formatCurrency(suggested)} (${percent}% profit)`}</Text>
          {onUse && (
            <Pressable onPress={() => onUse(String(suggested))} hitSlop={8}>
              <Text style={styles.use}>Use</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: "600", color: theme.colors.text, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
  },
  note: { color: theme.colors.muted, fontSize: 12, marginTop: -4, marginBottom: theme.spacing.md },
  advice: { marginTop: -4, marginBottom: theme.spacing.md, gap: 4 },
  adviceText: { fontSize: 13, fontWeight: "600" },
  suggestRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  suggestText: { color: theme.colors.muted, fontSize: 13 },
  use: { color: theme.colors.primary, fontWeight: "700", fontSize: 13 },
});
