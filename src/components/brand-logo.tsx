import { Image, StyleSheet, Text, View } from "react-native";
import { theme } from "../lib/theme";

const icon = require("../../assets/images/logo-icon.png");

// The EZBZ app icon, optionally with the "ezbz" wordmark beside it.
export function BrandLogo({ size = 32, withName = false }: { size?: number; withName?: boolean }) {
  const img = <Image source={icon} style={{ width: size, height: size, borderRadius: size * 0.23 }} accessibilityLabel="EZBZ" />;
  if (!withName) return img;
  return (
    <View style={styles.row}>
      {img}
      <Text style={[styles.word, { fontSize: size * 0.62 }]}>ezbz</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  word: { fontWeight: "800", color: theme.colors.text, letterSpacing: -0.5 },
});
