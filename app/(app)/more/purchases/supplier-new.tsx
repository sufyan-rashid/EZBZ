import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Text, TextInput } from "../../../../src/components/translated";
import { supabase } from "../../../../src/lib/supabase";
import { showAlert } from "../../../../src/lib/alert";
import { useBusiness } from "../../../../src/hooks/useBusiness";
import { can } from "../../../../src/lib/permissions";
import { formStyles } from "../../../../src/lib/formStyles";
import { Button } from "../../../../src/components/button";

export default function NewSupplier() {
  const { business, permissions } = useBusiness();
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  if (!can(permissions, "purchases", "add")) {
    return (
      <View style={formStyles.centered}>
        <Text style={formStyles.muted}>You don&apos;t have permission to add suppliers.</Text>
      </View>
    );
  }

  async function save() {
    if (!business) return;
    if (!name.trim()) return showAlert("Missing info", "Enter the supplier's name.");
    setSaving(true);
    const { error } = await supabase.from("suppliers").insert({
      business_id: business.id,
      name: name.trim(),
      phone: phone.trim() || null,
      notes: notes.trim() || null,
    });
    setSaving(false);
    if (error) return showAlert("Error", error.message);
    router.back();
  }

  return (
    <ScrollView contentContainerStyle={formStyles.container}>
      <TextInput style={formStyles.input} placeholder="Supplier name *" value={name} onChangeText={setName} />
      <TextInput style={formStyles.input} placeholder="Phone (optional)" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
      <TextInput
        style={[formStyles.input, { height: 70 }]}
        placeholder="Notes (optional)"
        multiline
        value={notes}
        onChangeText={setNotes}
      />
      <Button title={saving ? "Saving..." : "Save Supplier"} onPress={save} loading={saving} />
    </ScrollView>
  );
}
