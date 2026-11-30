import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./translated";
import { LANGUAGE_OPTIONS, useLanguage } from "../lib/i18n";
import { theme } from "../lib/theme";

// English / اردو / Roman Urdu. The choice is saved on this device.
export function LanguagePicker({ compact }: { compact?: boolean }) {
  const { language, setLanguage } = useLanguage();
  return (
    <View style={[styles.row, compact && styles.compact]}>
      {LANGUAGE_OPTIONS.map((o) => {
        const active = o.value === language;
        return (
          <Pressable
            key={o.value}
            onPress={() => setLanguage(o.value)}
            style={[styles.option, active && styles.optionActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.text, active && styles.textActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", padding: 2, borderRadius: 8, backgroundColor: theme.colors.raised, alignSelf: "flex-start" },
  compact: { alignSelf: "center" },
  option: { paddingHorizontal: 12, height: 32, justifyContent: "center", borderRadius: 6 },
  optionActive: {
    backgroundColor: theme.colors.surface,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  text: { fontSize: 13, color: theme.colors.muted },
  textActive: { color: theme.colors.text, fontWeight: "500" },
});
