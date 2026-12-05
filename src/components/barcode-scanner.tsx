import { Ionicons } from "@expo/vector-icons";
import { useCameraPermissions } from "expo-camera";
import { useCallback, useRef, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Vibration, View } from "react-native";
import { Text, TextInput } from "./translated";
import { Button } from "./button";
import { theme } from "../lib/theme";
import { CameraFeed } from "./camera-feed";

type Props = {
  visible: boolean;
  onClose: () => void;
  // Return a short line to show (e.g. the product added), or nothing.
  onScan: (code: string) => string | void;
  // Keep the camera open for the next item (sale), or close after one scan (product form).
  continuous?: boolean;
};

// Full-screen camera that reads a barcode and hands its number back.
export function BarcodeScanner({ visible, onClose, onScan, continuous = false }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const onTorchAvailable = useCallback((ok: boolean) => setHasTorch(ok), []);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  function handle(code: string) {
    const now = Date.now();
    // The camera reports the same code many times a second: take it once,
    // and the same item again only after a pause.
    if (now - last.current.at < 900) return;
    if (code === last.current.code && now - last.current.at < 2500) return;
    last.current = { code, at: now };
    if (Platform.OS !== "web") Vibration.vibrate(60);
    const shown = onScan(code);
    setMessage(shown || code);
    if (!continuous) onClose();
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        {!permission ? null : !permission.granted ? (
          <View style={styles.ask}>
            <Ionicons name="camera-outline" size={40} color="#fff" />
            <Text style={styles.askText}>Allow the camera to scan product barcodes.</Text>
            <Button title="Allow camera" onPress={requestPermission} />
            <Button title="Cancel" variant="ghost" onPress={onClose} />
          </View>
        ) : (
          <>
            <CameraFeed
              torch={torch}
              onCode={handle}
              onTorchAvailable={onTorchAvailable}
              onError={() => setMessage("The camera could not start. Close other apps using it and try again.")}
            />
            <View style={styles.frameWrap} pointerEvents="none">
              <View style={styles.frame} />
              <Text style={styles.hint}>Keep the barcode in the box, about 15 cm away</Text>
              {Platform.OS === "web" && <Text style={styles.hint}>Blurry? Tap the picture to focus</Text>}
            </View>
            {message && (
              <View style={styles.toast} pointerEvents="none">
                <Text style={styles.toastText} numberOfLines={2}>{message}</Text>
              </View>
            )}
            <View style={styles.bar}>
              {hasTorch && (
                <Pressable
                  style={[styles.round, torch && styles.roundOn]}
                  onPress={() => setTorch((t) => !t)}
                  accessibilityLabel="Flash light"
                >
                  <Ionicons name={torch ? "flash" : "flash-outline"} size={22} color={torch ? "#0B1B4D" : "#fff"} />
                </Pressable>
              )}
              <Button title="Done" onPress={onClose} style={{ flex: 1 }} />
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

// A barcode text field with a camera button that fills it.
export function BarcodeField({
  value,
  onChangeText,
  editable = true,
  style,
}: {
  value: string;
  onChangeText: (v: string) => void;
  editable?: boolean;
  style?: object;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.fieldRow, style]}>
      <TextInput
        style={styles.field}
        placeholder="Barcode (optional)"
        value={value}
        onChangeText={onChangeText}
        editable={editable}
        autoCapitalize="none"
      />
      {editable && (
        <Pressable style={styles.scanBtn} onPress={() => setOpen(true)} accessibilityLabel="Scan barcode">
          <Ionicons name="barcode-outline" size={22} color={theme.colors.primary} />
        </Pressable>
      )}
      <BarcodeScanner visible={open} onClose={() => setOpen(false)} onScan={(code) => onChangeText(code)} />
    </View>
  );
}

// The camera button used next to search boxes.
export function ScanButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable style={styles.scanBtn} onPress={onPress} accessibilityLabel="Scan barcode with camera">
      <Ionicons name="barcode-outline" size={22} color={theme.colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000" },
  ask: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  askText: { color: "#fff", fontSize: 16, textAlign: "center" },
  frameWrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 14 },
  frame: { width: "78%", maxWidth: 360, height: 150, borderWidth: 3, borderColor: "#FFB020", borderRadius: 16 },
  hint: { color: "#fff", fontSize: 14, backgroundColor: "rgba(0,0,0,0.45)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  toast: { position: "absolute", top: 60, left: 20, right: 20, alignItems: "center" },
  toastText: { color: "#0B1B4D", backgroundColor: "#fff", fontWeight: "600", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, overflow: "hidden" },
  bar: { position: "absolute", left: 16, right: 16, bottom: 32, flexDirection: "row", alignItems: "center", gap: 12 },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  roundOn: { backgroundColor: "#FFB020" },
  fieldRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: theme.spacing.md },
  field: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
  },
  scanBtn: {
    width: 48,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});
