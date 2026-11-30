import * as Linking from "expo-linking";
import { Platform } from "react-native";

// Where Supabase sends the user back to after they click a link in an auth
// email. Must be on the project's Redirect URL allow list (the web app's
// /** and ezbz://** are).
export function authRedirectUrl(path: string) {
  if (Platform.OS === "web") {
    return (typeof window !== "undefined" ? window.location.origin : "") + path;
  }
  return Linking.createURL(path);
}

// Supabase puts session tokens and errors after "#" in the link it redirects
// to, where expo-router's params never see them.
export function parseHashParams(url: string): Record<string, string> {
  const hashIndex = url.indexOf("#");
  if (hashIndex === -1) return {};
  const params: Record<string, string> = {};
  for (const pair of url.slice(hashIndex + 1).split("&")) {
    const [key, value] = pair.split("=");
    if (key) params[decodeURIComponent(key)] = decodeURIComponent(value ?? "");
  }
  return params;
}
