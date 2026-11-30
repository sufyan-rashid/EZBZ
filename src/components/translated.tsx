import { Children, forwardRef, isValidElement, cloneElement, type ReactNode } from "react";
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from "react-native";
import { translate, useLanguage, type Language } from "../lib/i18n";

// Drop-in replacements for React Native's Text and TextInput that show their
// words in the chosen language. Screens import these instead, so every label,
// button and placeholder follows the language setting.

function translateChildren(children: ReactNode, language: Language): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === "string") return translate(child, language);
    // Nested plain fragments of text inside a Text.
    if (isValidElement(child) && child.type === RNText) {
      const props = child.props as TextProps;
      return cloneElement(child, undefined, translateChildren(props.children, language));
    }
    return child;
  });
}

export const Text = forwardRef<RNText, TextProps>(function Text({ children, style, ...props }, ref) {
  const { language } = useLanguage();
  return (
    <RNText
      ref={ref}
      {...props}
      style={language === "ur" ? [style, { writingDirection: "rtl" }] : style}
    >
      {language === "en" ? children : translateChildren(children, language)}
    </RNText>
  );
});

export const TextInput = forwardRef<RNTextInput, TextInputProps>(function TextInput({ placeholder, ...props }, ref) {
  const { language } = useLanguage();
  return <RNTextInput ref={ref} {...props} placeholder={placeholder ? translate(placeholder, language) : placeholder} />;
});
