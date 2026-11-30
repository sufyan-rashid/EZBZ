import type { ViewStyle } from "react-native";
import { theme } from "./theme";

// On wide screens, stack screens (lists, forms, details) sit in a readable
// centered column next to the side menu instead of stretching across it.
export const DESKTOP_CONTENT_MAX_WIDTH = 980;

export const desktopContentStyle: ViewStyle = {
  width: "100%",
  maxWidth: DESKTOP_CONTENT_MAX_WIDTH,
  alignSelf: "center",
  backgroundColor: theme.colors.background,
};
