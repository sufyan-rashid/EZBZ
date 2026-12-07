import { useState } from "react";
import { View, StyleSheet, ScrollView } from "react-native";
import { Text, TextInput } from "../../../../src/components/translated";
import { useRouter } from "expo-router";
import { Linking } from "react-native";
import { supabase } from "../../../../src/lib/supabase";
import { showAlert } from "../../../../src/lib/alert";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { theme } from "../../../../src/lib/theme";
import { can, GranularPermissions, ROLE_PRESETS } from "../../../../src/lib/permissions";
import { AccessEditor, RolePicker, matchingPreset } from "../../../../src/components/access-editor";
import { Button } from "../../../../src/components/button";

export default function InviteTeamMember() {
  const router = useRouter();
  const { business, permissions: myPermissions } = useBusiness();
  const [email, setEmail] = useState("");
  const [choice, setChoice] = useState(ROLE_PRESETS[0].label);
  const [title, setTitle] = useState("");
  const [permissions, setPermissions] = useState<GranularPermissions>(ROLE_PRESETS[0].permissions);
  const [loading, setLoading] = useState(false);
  const roleLabel = choice === "Custom" ? title.trim() || "Staff" : choice;

  function pick(label: string) {
    setChoice(label);
    const preset = ROLE_PRESETS.find((p) => p.label === label);
    if (preset) setPermissions(preset.permissions);
  }

  function change(next: GranularPermissions) {
    setPermissions(next);
    setChoice(matchingPreset(next));
  }

  async function handleInvite() {
    if (!business) return;
    if (!email.trim() || !email.includes("@")) {
      return showAlert("Missing info", "Enter a valid email address.");
    }
    setLoading(true);
    const { error } = await supabase.rpc("invite_team_member", {
      p_business_id: business.id,
      p_email: email.trim().toLowerCase(),
      p_permissions: permissions,
      p_role_label: roleLabel,
    });
    setLoading(false);
    if (error) {
      if (error.message.includes("User limit reached")) {
        showAlert(
          "Seat limit reached",
          "Your plan doesn't have any free team seats left. Contact EZBZ support to add more.",
        );
      } else {
        showAlert("Error", error.message);
      }
      return;
    }
    const address = email.trim().toLowerCase();
    const link = `https://ezbz-ruby.vercel.app/signup?email=${encodeURIComponent(address)}`;
    showAlert(
      "Invited",
      `An invitation was created for ${address}. Send them the signup link on WhatsApp so they can join.`,
      [
        {
          text: "Send on WhatsApp",
          onPress: () => {
            Linking.openURL(
              `https://wa.me/?text=${encodeURIComponent(`Assalam o Alaikum! ${business.name} pe EZBZ join karein: ${link} (isi email se signup karein: ${address})`)}`,
            );
            router.back();
          },
        },
        { text: "Done", onPress: () => router.back() },
      ],
    );
  }

  if (!can(myPermissions, "team", "add")) {
    return (
      <View style={styles.centered}>
        <Text style={{ color: theme.colors.muted }}>
          You don&apos;t have permission to invite team members.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <TextInput
        style={styles.input}
        placeholder="Team member's email *"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Text style={styles.label}>What will they do?</Text>
      <RolePicker selected={choice} onPick={pick} />
      {choice === "Custom" && (
        <TextInput
          style={styles.input}
          placeholder="Job title (e.g. Helper)"
          value={title}
          onChangeText={setTitle}
        />
      )}

      <Text style={styles.label}>Exactly what they can do</Text>
      <Text style={styles.subHint}>Tap a section to see or change it.</Text>
      <AccessEditor permissions={permissions} onChange={change} />

      <Button
        title={loading ? "Sending..." : "Send Invitation"}
        onPress={handleInvite}
        loading={loading}
        style={{ marginTop: theme.spacing.lg }}
      />
      <Text style={styles.footNote}>
        You can change this any time from the Team screen.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: theme.spacing.lg, backgroundColor: theme.colors.background },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.background,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  label: { fontSize: 15, fontWeight: "700", color: theme.colors.text, marginBottom: theme.spacing.sm, marginTop: theme.spacing.sm },
  subHint: { color: theme.colors.muted, fontSize: 12, marginTop: -4, marginBottom: theme.spacing.sm },
  footNote: { color: theme.colors.muted, fontSize: 12, textAlign: "center", marginTop: theme.spacing.sm },
});
