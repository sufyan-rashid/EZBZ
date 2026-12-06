import { useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { Text, TextInput } from "./translated";
import { Button } from "./button";
import { theme } from "../lib/theme";

const WORD = "DELETE";

// A last check before something is wiped for good: the person types DELETE.
export function ConfirmDelete({
  visible,
  title,
  message,
  details,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  message: string;
  // Extra lines, e.g. the business names that will go.
  details?: string[];
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = typed.trim().toUpperCase() === WORD;

  function close() {
    if (busy) return;
    setTyped("");
    onCancel();
  }

  async function confirm() {
    if (!ready || busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setTyped("");
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          {details?.map((d) => (
            <Text key={d} style={styles.detail}>
              {`• ${d}`}
            </Text>
          ))}
          <Text style={styles.warn}>This cannot be undone.</Text>
          <Text style={styles.label}>Type DELETE to confirm</Text>
          <TextInput
            style={styles.input}
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder={WORD}
            editable={!busy}
          />
          <Button title={confirmLabel} variant="danger" onPress={confirm} disabled={!ready} loading={busy} />
          <Button title="Cancel" variant="ghost" onPress={close} disabled={busy} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", alignItems: "center", padding: 20 },
  box: { width: "100%", maxWidth: 420, backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, padding: theme.spacing.lg, gap: 8 },
  title: { fontSize: 18, fontWeight: "800", color: theme.colors.error },
  message: { fontSize: 15, color: theme.colors.text, lineHeight: 21 },
  detail: { fontSize: 15, color: theme.colors.text, fontWeight: "600" },
  warn: { fontSize: 14, color: theme.colors.error, fontWeight: "700", marginTop: 4 },
  label: { fontSize: 13, color: theme.colors.muted, marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: 12,
    fontSize: 16,
    letterSpacing: 2,
    color: theme.colors.text,
    backgroundColor: theme.colors.background,
    marginBottom: 4,
  },
});
