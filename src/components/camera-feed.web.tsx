import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import type { CameraFeedProps } from "./camera-feed";

// Browser camera for barcode scanning. expo-camera's web camera opens at a
// low default resolution without focus or torch control, which makes
// barcodes blurry on phones, so the web build drives the camera itself.

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar", "qr_code"];

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type Caps = { focusMode?: string[]; torch?: boolean };

let detectorPromise: Promise<Detector> | null = null;
function getDetector(): Promise<Detector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      // Chrome on Android has a built-in reader; Safari needs the polyfill.
      const Native = (globalThis as { BarcodeDetector?: any }).BarcodeDetector;
      if (Native) {
        try {
          const supported: string[] = await Native.getSupportedFormats();
          const formats = FORMATS.filter((f) => supported.includes(f));
          if (formats.length) return new Native({ formats }) as Detector;
        } catch {
          // fall through to the polyfill
        }
      }
      const { BarcodeDetector } = await import("barcode-detector");
      return new BarcodeDetector({ formats: FORMATS as any }) as unknown as Detector;
    })();
  }
  return detectorPromise;
}

function open(deviceId?: string) {
  const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: deviceId ? { deviceId: { exact: deviceId }, ...size } : { facingMode: { ideal: "environment" }, ...size },
  });
}

// Phones with several back lenses: Chrome may open the ultra-wide one, which
// cannot focus up close. Android names the main lens "camera2 0".
async function mainBackCamera(stream: MediaStream): Promise<string | null> {
  const current = stream.getVideoTracks()[0]?.getSettings().deviceId;
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
  const main = devices.find((d) => /camera2 0\b/.test(d.label) && /back/i.test(d.label));
  return main && main.deviceId !== current ? main.deviceId : null;
}

function focusConstraint(caps: Caps, mode: string) {
  return caps.focusMode?.includes(mode) ? { focusMode: mode } : {};
}

export function CameraFeed({ torch, onCode, onTorchAvailable, onError }: CameraFeedProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const capsRef = useRef<Caps>({});
  const onCodeRef = useRef(onCode);
  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    (async () => {
      try {
        stream = await open();
        const better = await mainBackCamera(stream).catch(() => null);
        if (better && !stopped) {
          stream.getTracks().forEach((t) => t.stop());
          stream = await open(better);
        }
        if (stopped) return stream.getTracks().forEach((t) => t.stop());

        const track = stream.getVideoTracks()[0];
        trackRef.current = track;
        const caps: Caps = (track.getCapabilities?.() as Caps) ?? {};
        capsRef.current = caps;
        await track.applyConstraints({ advanced: [focusConstraint(caps, "continuous") as any] }).catch(() => {});
        onTorchAvailable?.(!!caps.torch);

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});

        const detector = await getDetector();
        const tick = async () => {
          if (stopped) return;
          try {
            if (video.readyState >= 2) {
              const found = await detector.detect(video);
              const code = found[0]?.rawValue?.trim();
              if (code) onCodeRef.current(code);
            }
          } catch {
            // a bad frame; try the next one
          }
          timer = setTimeout(tick, 150);
        };
        tick();
      } catch {
        if (!stopped) onError?.();
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
    };
    // Opens once per scanner; torch changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !capsRef.current.torch) return;
    track
      .applyConstraints({ advanced: [{ torch, ...focusConstraint(capsRef.current, "continuous") } as any] })
      .catch(() => {});
  }, [torch]);

  // Tap the picture to focus again.
  function refocus() {
    const track = trackRef.current;
    const caps = capsRef.current;
    if (!track || !caps.focusMode?.includes("single-shot")) return;
    track
      .applyConstraints({ advanced: [{ focusMode: "single-shot", ...(caps.torch ? { torch } : {}) } as any] })
      .then(() => {
        setTimeout(() => {
          track.applyConstraints({ advanced: [{ ...focusConstraint(caps, "continuous"), ...(caps.torch ? { torch } : {}) } as any] }).catch(() => {});
        }, 1500);
      })
      .catch(() => {});
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        onClick={refocus}
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
    </View>
  );
}
