import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer } from "expo-audio";
import { useCameraPermissions } from "expo-camera";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Platform, Vibration, View } from "react-native";
import { Text, TextInput } from "./translated";
import { Button } from "./button";
import { theme } from "../lib/theme";
import { CameraFeed } from "./camera-feed";

const okSound = require("../../assets/sounds/scan-ok.wav");
const errorSound = require("../../assets/sounds/scan-error.wav");

// What a scan did, shown big on the camera screen: the product and how many
// of it the cart now holds, or why nothing was added.
export type ScanResult = { ok: boolean; title: string; count?: string };

type Props = {
  visible: boolean;
  onClose: () => void;
  onScan: (code: string) => ScanResult | void;
  // Keep the camera open for the next item (sale), or close after one scan (product form).
  continuous?: boolean;
  // Running cart shown at the bottom while scanning a sale.
  summary?: { items: number; total: string };
};

// Full-screen camera that reads a barcode and hands its number back.
export function BarcodeScanner({ visible, onClose, ...rest }: Props) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {visible && <ScannerScreen onClose={onClose} {...rest} />}
    </Modal>
  );
}

function ScannerScreen({ onClose, onScan, continuous = false, summary }: Omit<Props, "visible">) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [result, setResult] = useState<(ScanResult & { at: number }) | null>(null);
  const [flash, setFlash] = useState<"ok" | "bad" | null>(null);
  const onTorchAvailable = useCallback((ok: boolean) => setHasTorch(ok), []);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const okPlayer = useAudioPlayer(okSound);
  const errorPlayer = useAudioPlayer(errorSound);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 450);
    return () => clearTimeout(t);
  }, [flash, result?.at]);

  function signal(ok: boolean) {
    const player = ok ? okPlayer : errorPlayer;
    try {
      player.seekTo(0).catch(() => {});
      player.play();
    } catch {
      // no sound on this device; the colour and vibration still show it
    }
    Vibration.vibrate(ok ? 60 : [0, 90, 70, 90]);
    setFlash(ok ? "ok" : "bad");
  }

  function handle(code: string) {
    const now = Date.now();
    // The camera reports the same code many times a second: take it once,
    // and the same item again only after a pause.
    if (now - last.current.at < 900) return;
    if (code === last.current.code && now - last.current.at < 2500) return;
    last.current = { code, at: now };
    const r = onScan(code) ?? { ok: true, title: code };
    signal(r.ok);
    setResult({ ...r, at: now });
    // Let the beep finish before the screen closes.
    if (!continuous) setTimeout(onClose, 350);
  }

  if (!permission) return <View style={styles.screen} />;
  if (!permission.granted) {
    return (
      <View style={[styles.screen, styles.ask]}>
        <Ionicons name="camera-outline" size={40} color="#fff" />
        <Text style={styles.askText}>Allow the camera to scan product barcodes.</Text>
        <Button title="Allow camera" onPress={requestPermission} />
        <Button title="Cancel" variant="ghost" onPress={onClose} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <CameraFeed
        torch={torch}
        onCode={handle}
        onTorchAvailable={onTorchAvailable}
        onError={() =>
          setResult({ ok: false, title: "The camera could not start. Close other apps using it and try again.", at: Date.now() })
        }
      />
      <View style={styles.frameWrap} pointerEvents="none">
        <View style={[styles.frame, flash === "ok" && styles.frameOk, flash === "bad" && styles.frameBad]} />
        <Text style={styles.hint}>Keep the barcode in the box, about 15 cm away</Text>
        {Platform.OS === "web" && <Text style={styles.hint}>Blurry? Tap the picture to focus</Text>}
      </View>
      {result && (
        <View style={styles.cardWrap} pointerEvents="none">
          <View style={[styles.card, result.ok ? styles.cardOk : styles.cardBad]}>
            <Ionicons
              name={result.ok ? "checkmark-circle" : "alert-circle"}
              size={30}
              color={result.ok ? theme.colors.success : theme.colors.error}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle} numberOfLines={2}>
                {result.title}
              </Text>
              {result.count != null && (
                <View style={styles.countRow}>
                  <Text style={styles.countLabel}>In cart</Text>
                  <Text style={styles.count}>{result.count}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      )}
      <View style={styles.bottom}>
        {summary && summary.items > 0 && (
          <View style={styles.summary}>
            <Text style={styles.summaryText}>{`${summary.items} items in cart`}</Text>
            <Text style={styles.summaryTotal}>{summary.total}</Text>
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
      </View>
    </View>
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
  ask: { alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  askText: { color: "#fff", fontSize: 16, textAlign: "center" },
  frameWrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 14 },
  frame: { width: "78%", maxWidth: 360, height: 150, borderWidth: 3, borderColor: "#FFB020", borderRadius: 16 },
  frameOk: { borderColor: "#22C55E", borderWidth: 6, backgroundColor: "rgba(34,197,94,0.18)" },
  frameBad: { borderColor: "#EF4444", borderWidth: 6, backgroundColor: "rgba(239,68,68,0.18)" },
  hint: { color: "#fff", fontSize: 14, backgroundColor: "rgba(0,0,0,0.45)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  cardWrap: { position: "absolute", top: 48, left: 16, right: 16, alignItems: "center" },
  card: {
    width: "100%",
    maxWidth: 420,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 14,
    borderLeftWidth: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  cardOk: { borderLeftColor: theme.colors.success },
  cardBad: { borderLeftColor: theme.colors.error },
  cardTitle: { color: "#0B1B4D", fontSize: 18, fontWeight: "700" },
  countRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  countLabel: { color: "#475569", fontSize: 14 },
  count: {
    color: "#fff",
    backgroundColor: "#0B1B4D",
    fontSize: 16,
    fontWeight: "800",
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: "hidden",
  },
  bottom: { position: "absolute", left: 16, right: 16, bottom: 32, gap: 10 },
  summary: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  summaryText: { color: "#fff", fontSize: 15 },
  summaryTotal: { color: "#FFB020", fontSize: 17, fontWeight: "800" },
  bar: { flexDirection: "row", alignItems: "center", gap: 12 },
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
