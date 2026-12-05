import { Link, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { BrandLogo } from "../../src/components/brand-logo";
import { Text, TextInput } from "../../src/components/translated";
import { showAlert } from "../../src/lib/alert";
import { supabase } from "../../src/lib/supabase";
import { Button } from "../../src/components/button";
import { theme } from "../../src/lib/theme";
import { PasswordInput } from "../../src/components/password-input";
import { authRedirectUrl } from "../../src/lib/authRedirect";

export default function Signup() {
  const [fullName, setFullName] = useState("");
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === "string" ? params.email : "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  // Set once the account is created and a confirmation email is on its way.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  async function handleSignup() {
    const cleanEmail = email.trim();
    if (!fullName.trim() || !cleanEmail || !password) {
      showAlert("Missing info", "Please fill in every field.");
      return;
    }
    if (password.length < 6) {
      showAlert("Password too short", "Use at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      showAlert("Passwords don't match", "Type the same password in both boxes.");
      return;
    }
    setLoading(true);
    // Device-session claiming happens once, centrally, in useAuth's
    // onAuthStateChange listener (which fires for this sign-up too) —
    // claiming it again here raced with that and occasionally 401'd.
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { full_name: fullName.trim() },
        emailRedirectTo: authRedirectUrl("/login"),
      },
    });
    setLoading(false);
    if (error) {
      showAlert("Signup failed", error.message);
      return;
    }
    // With email confirmation on, no session comes back until the link in
    // the email is opened.
    if (!data.session) setSentTo(cleanEmail);
  }

  async function handleResend() {
    if (!sentTo) return;
    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: sentTo,
      options: { emailRedirectTo: authRedirectUrl("/login") },
    });
    setResending(false);
    if (error) showAlert("Couldn't resend", error.message);
    else showAlert("Email sent", `We sent another confirmation link to ${sentTo}.`);
  }

  if (sentTo) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Check your email</Text>
        <Text style={styles.body}>
          We sent a confirmation link to <Text style={styles.bold}>{sentTo}</Text>. Open it to activate your
          account, then log in.
        </Text>
        <Text style={styles.hint}>Can&apos;t find it? Check the Spam or Promotions folder.</Text>
        <Button
          title={resending ? "Sending..." : "Resend email"}
          variant="outline"
          onPress={handleResend}
          loading={resending}
          style={{ marginTop: theme.spacing.md }}
        />
        <Link href="/(auth)/login" style={styles.link}>
          <Text>Back to log in</Text>
        </Link>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={{ alignItems: "flex-start", marginBottom: 16 }}>
        <BrandLogo size={56} />
      </View>
      <Text style={styles.title}>Create your account</Text>
      <TextInput
        style={styles.input}
        placeholder="Full Name"
        value={fullName}
        onChangeText={setFullName}
      />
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
      <PasswordInput
        style={styles.input}
        placeholder="Confirm password"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
      />
      <Button
        title={loading ? "Creating account..." : "Sign Up"}
        onPress={handleSignup}
        loading={loading}
        style={{ marginTop: theme.spacing.sm }}
      />
      <Link href="/(auth)/login" style={styles.link}>
        <Text>Already have an account? Log in</Text>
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
  body: { color: theme.colors.text, fontSize: 15, lineHeight: 22 },
  bold: { fontWeight: "700" },
  hint: { color: theme.colors.muted, marginTop: theme.spacing.sm },
});
