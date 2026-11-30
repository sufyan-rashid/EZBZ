import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { ur } from "../i18n/ur";
import { roman } from "../i18n/roman";

// The app is written in English. Every visible English string doubles as its
// own translation key: t("Save Order") looks it up in the Urdu or Roman Urdu
// table and falls back to English when a string has no entry yet.

export type Language = "en" | "ur" | "roman";

export const LANGUAGE_OPTIONS: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "ur", label: "اردو" },
  { value: "roman", label: "Roman Urdu" },
];

const TABLES: Record<Language, Record<string, string> | null> = { en: null, ur, roman };
const STORAGE_KEY = "ezbz_language";

let current: Language = "en";

// Lines that differ only in a number, like "3 left" or "Due Rs. 200", are
// stored with {n} in their place: "{n} left".
const NUMBER = /(Rs\.\s?[\d,]+(?:\.\d+)?|-?\d[\d,]*(?:\.\d+)?)/g;

export function t(text: string): string {
  return translate(text, current);
}

// Pure form of t() for components: passing the language makes memoized
// renders (React Compiler) redo the lookup when it changes.
export function translate(text: string, language: Language): string {
  const table = TABLES[language];
  if (!table || !text) return text;
  const direct = table[text];
  if (direct !== undefined) return direct;

  // Keep surrounding spaces and punctuation as they were.
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  const core = match ? match[2] : text;
  if (core !== text && table[core] !== undefined) return match![1] + table[core] + match![3];

  const values: string[] = [];
  const pattern = core.replace(NUMBER, (m) => {
    values.push(m);
    return "{n}";
  });
  if (values.length > 0 && table[pattern] !== undefined) {
    let i = 0;
    const filled = table[pattern].replace(/\{n\}/g, () => values[i++] ?? "");
    return match ? match[1] + filled + match[3] : filled;
  }
  return text;
}

export function getLanguage() {
  return current;
}

type LanguageContextType = { language: Language; setLanguage: (lang: Language) => void };
const LanguageContext = createContext<LanguageContextType>({ language: "en", setLanguage: () => {} });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(current);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved === "ur" || saved === "roman" || saved === "en") {
          current = saved;
          setLanguageState(saved);
        }
      })
      .catch(() => {});
  }, []);

  function setLanguage(lang: Language) {
    current = lang;
    setLanguageState(lang);
    AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => {});
  }

  return <LanguageContext.Provider value={{ language, setLanguage }}>{children}</LanguageContext.Provider>;
}

// Components that call t() use this so they redraw when the language changes.
export function useLanguage() {
  return useContext(LanguageContext);
}

// t() bound to the current language, for components.
export function useT() {
  const { language } = useContext(LanguageContext);
  return useCallback((text: string) => translate(text, language), [language]);
}
