import { Link } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import * as Linking from "expo-linking";
import { Platform, StyleSheet, View } from "react-native";
import { Text, TextInput } from "../../src/components/translated";
import { showAlert } from "../../src/lib/alert";
import { supabase } from "../../src/lib/supabase";
import { Button } from "../../src/components/button";
import { theme } from "../../src/lib/theme";
import { PasswordInput } from "../../src/components/password-input";
import { authRedirectUrl, parseHashParams } from "../../src/lib/authRedirect";
import { LanguagePicker } from "../../src/components/language-picker";
import { BrandLogo } from "../../src/components/brand-logo";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmSignInFailed, setConfirmSignInFailed] = useState(false);
  const nativeUrl = Linking.useLinkingURL();
  const [webUrl] = useState(() =>
    Platform.OS === "web" && typeof window !== "undefined" ? window.location.href : "",
  );

  // The email-confirmation link lands here with the new session (or an error)
  // after "#". Signing straight in saves the user typing their password again.
  const linkParams = useMemo(
    () => parseHashParams(Platform.OS === "web" ? webUrl : (nativeUrl ?? "")),
    [webUrl, nativeUrl],
  );
  const confirmedTokens =
    linkParams.access_token && linkParams.refresh_token && linkParams.type === "signup"
      ? { access_token: linkParams.access_token, refresh_token: linkParams.refresh_token }
      : null;
  const notice = linkParams.error
    ? {
        ok: false,
        text:
          linkParams.error_code === "otp_expired"
            ? "That confirmation link has expired. Log in to get a new one."
            : "That link didn't work. Log in to get a new one.",
      }
    : confirmedTokens
      ? { ok: true, text: confirmSignInFailed ? "Email confirmed! Please log in." : "Email confirmed! Signing you in..." }
      : null;

  useEffect(() => {
    // The router may write the URL again right after mount, so clear the
    // token part once it has settled too.
    const clearHash = () => {
      if (Platform.OS === "web" && typeof window !== "undefined" && window.location.hash) {
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      }
    };
    clearHash();
    const timer = setTimeout(clearHash, 800);
    if (!confirmedTokens) return () => clearTimeout(timer);
    supabase.auth.setSession(confirmedTokens).then(({ error }) => {
      if (error) setConfirmSignInFailed(true);
      clearHash();
    });
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkParams]);

  async function resendConfirmation(address: string) {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: address,
      options: { emailRedirectTo: authRedirectUrl("/login") },
    });
    if (error) showAlert("Couldn't resend", error.message);
    else showAlert("Email sent", `We sent a new confirmation link to ${address}.`);
  }

  async function handleLogin() {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      showAlert("Missing info", "Enter your email and password.");
      return;
    }
    setLoading(true);
    // Device-session claiming happens once, centrally, in useAuth's
    // onAuthStateChange listener (which fires for this sign-in too) —
    // claiming it again here raced with that and occasionally 401'd.
    const { error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    setLoading(false);
    if (!error) return;
    if (error.code === "email_not_confirmed") {
      showAlert(
        "Confirm your email first",
        `Open the confirmation link we emailed to ${cleanEmail}, then log in.`,
        [
          { text: "Resend email", onPress: () => resendConfirmation(cleanEmail) },
          { text: "OK", style: "cancel" },
        ],
      );
      return;
    }
    showAlert("Login failed", error.message);
  }

  return (
    <View style={styles.container}>
      <View style={styles.languageRow}>
        <LanguagePicker compact />
      </View>
      <View style={{ alignItems: "flex-start", marginBottom: 16 }}>
        <BrandLogo size={64} />
      </View>
      <Text style={styles.title}>Welcome to EZBZ</Text>
      {notice && (
        <Text style={[styles.notice, notice.ok ? styles.noticeOk : styles.noticeError]}>{notice.text}</Text>
      )}
      <TextInput
        style={styles.input}
        placeholder="Email"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <PasswordInput
        style={styles.input}
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
      />
      <Button
        title={loading ? "Logging in..." : "Log In"}
        onPress={handleLogin}
        loading={loading}
        style={{ marginTop: theme.spacing.sm }}
      />
      <Link href="/(auth)/forgot-password" style={styles.link}>
        <Text>Forgot password?</Text>
      </Link>
      <Link href="/(auth)/signup" style={styles.link}>
        <Text>Don&apos;t have an account? Sign up</Text>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.background,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: theme.colors.text,
    marginBottom: theme.spacing.lg,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  link: {
    color: theme.colors.secondary,
    marginTop: theme.spacing.md,
    textAlign: "center",
  },
  languageRow: { alignItems: "center", marginBottom: theme.spacing.xl },
  notice: { padding: theme.spacing.md, borderRadius: theme.radius.md, marginBottom: theme.spacing.md },
  noticeOk: { backgroundColor: "#DCFCE7", color: theme.colors.success },
  noticeError: { backgroundColor: "#FEE2E2", color: theme.colors.error },
});
