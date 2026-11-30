import { Platform, TextStyle } from "react-native";

// Order numbers and other codes read like a printed receipt.
export const monoFont = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
});

// Money columns line up digit under digit.
export const tabularNums: TextStyle = { fontVariant: ["tabular-nums"] };
