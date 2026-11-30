import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, TextInputProps, View } from "react-native";
import { TextInput } from "./translated";
import { theme } from "../lib/theme";

// A password field with an eye button to show or hide what was typed.
// Takes the same style as the plain input it replaces; the outer margins move
// to a wrapper so the eye stays centered on the field itself.
export function PasswordInput({ style, ...props }: Omit<TextInputProps, "secureTextEntry">) {
  const [visible, setVisible] = useState(false);
  const { marginBottom, marginTop, ...inputStyle } = StyleSheet.flatten(style) ?? {};

  return (
    <View style={{ marginBottom, marginTop, justifyContent: "center" }}>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        secureTextEntry={!visible}
        style={[inputStyle, styles.input]}
      />
      <Pressable
        style={styles.eye}
        onPress={() => setVisible((v) => !v)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={visible ? "Hide password" : "Show password"}
      >
        <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={20} color={theme.colors.muted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { marginBottom: 0, marginTop: 0, paddingRight: 48 },
  eye: {
    position: "absolute",
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
});
