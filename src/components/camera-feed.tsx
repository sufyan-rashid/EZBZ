import { CameraView, type BarcodeType } from "expo-camera";
import { useEffect } from "react";
import { StyleSheet } from "react-native";

// Product barcodes seen in Pakistani shops, plus QR for shop-made labels.
const TYPES: BarcodeType[] = ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "itf14", "codabar", "qr"];

export type CameraFeedProps = {
  torch: boolean;
  onCode: (code: string) => void;
  onTorchAvailable?: (available: boolean) => void;
  onError?: () => void;
};

// Phone app: the native camera focuses on its own and always has a torch.
// The web version lives in camera-feed.web.tsx.
export function CameraFeed({ torch, onCode, onTorchAvailable }: CameraFeedProps) {
  useEffect(() => {
    onTorchAvailable?.(true);
  }, [onTorchAvailable]);

  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      facing="back"
      autofocus="off"
      enableTorch={torch}
      barcodeScannerSettings={{ barcodeTypes: TYPES }}
      onBarcodeScanned={(r) => {
        if (r.data) onCode(String(r.data).trim());
      }}
    />
  );
}
