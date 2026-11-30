import { Alert, Platform } from "react-native";
import { showWebAlert, AlertButton } from "../components/alert-host";
import { friendlyMessage } from "./errors";
import { t } from "./i18n";

/**
 * React Native Web's Alert.alert is a no-op stub, so confirmation dialogs
 * silently do nothing on web. This shows a real in-app modal there instead,
 * while using the native Alert on iOS/Android.
 */
export function showAlert(title: string, rawMessage?: string, buttons?: AlertButton[]) {
  // Raw server/database errors become plain, actionable messages.
  const friendly = friendlyMessage(rawMessage);
  const message = friendly ? t(friendly) : friendly;
  title = t(title);
  buttons = buttons?.map((b) => ({ ...b, text: t(b.text) }));
  if (Platform.OS !== "web") {
    Alert.alert(title, message, buttons);
    return;
  }
  showWebAlert(title, message, buttons ?? [{ text: "OK" }]);
}
