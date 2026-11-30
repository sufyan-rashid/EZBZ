import { STRINGS } from "./strings";

export const ur: Record<string, string> = Object.fromEntries(
  Object.entries(STRINGS).map(([en, [urdu]]) => [en, urdu]),
);
