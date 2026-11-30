import { STRINGS } from "./strings";

export const roman: Record<string, string> = Object.fromEntries(
  Object.entries(STRINGS).map(([en, [, romanUrdu]]) => [en, romanUrdu]),
);
