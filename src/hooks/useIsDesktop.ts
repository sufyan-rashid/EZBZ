import { Platform, useWindowDimensions } from "react-native";

export const DESKTOP_MIN_WIDTH = 1024;

// A wide browser window (laptop or desktop). The app uses the extra space
// there: a side menu instead of bottom tabs and two-column screens.
export function useIsDesktop() {
  const { width } = useWindowDimensions();
  return Platform.OS === "web" && width >= DESKTOP_MIN_WIDTH;
}
