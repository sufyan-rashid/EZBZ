import { DefaultTheme, Slot, ThemeProvider, useRouter, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { Platform, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "../src/hooks/useAuth";
import { BusinessProvider, useBusiness } from "../src/hooks/useBusiness";
import { SubscriptionProvider } from "../src/hooks/useSubscription";
import { NetworkProvider } from "../src/hooks/useNetwork";
import { OfflineSyncProvider } from "../src/hooks/useOfflineSync";
import { AlertHost } from "../src/components/alert-host";
import { OfflineBanner } from "../src/components/offline-banner";
import { getLandingRoute } from "../src/lib/permissions";
import { theme } from "../src/lib/theme";
import { useIsDesktop } from "../src/hooks/useIsDesktop";
import { LanguageProvider } from "../src/lib/i18n";
import Constants from "expo-constants";
import { supabase } from "../src/lib/supabase";

function RootLayoutNav() {
  const { session, loading: authLoading } = useAuth();
  const {
    business,
    permissions,
    loading: businessLoading,
    memberships,
    needsBusinessPicker,
  } = useBusiness();
  const segments = useSegments();
  const isDesktop = useIsDesktop();
  const router = useRouter();

  const landingRoute = getLandingRoute(permissions);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    supabase
      .rpc("report_app_client", {
        p_version: Constants.expoConfig?.version ?? "unknown",
        p_platform: Platform.OS,
      })
      .then(({ error }) => {
        if (error) console.log("Version report failed:", error.message);
      });
  }, [userId]);

  // Blank the app only for the very first load. Later reloads (saving
  // settings, uploading a logo, a session refresh) used to unmount the whole
  // tree, throwing the user off their screen and swallowing any alert.
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  if (!initialLoadDone && !authLoading && !businessLoading) {
    setInitialLoadDone(true);
  }

  useEffect(() => {
    if (authLoading || businessLoading) return;

    const inAuthGroup = segments[0] === "(auth)";
    const inOnboardingGroup = segments[0] === "(onboarding)";
    const onboardingScreen = segments[1];

    if (!session) {
      if (!inAuthGroup) router.replace("/(auth)/login");
      return;
    }

    if (memberships.length === 0) {
      if (!inOnboardingGroup) router.replace("/(onboarding)/welcome");
      return;
    }

    if (needsBusinessPicker && !business) {
      if (onboardingScreen !== "select-business") router.replace("/(onboarding)/select-business");
      return;
    }

    if (business) {
      if (inAuthGroup) {
        router.replace(landingRoute);
      } else if (
        inOnboardingGroup &&
        onboardingScreen !== "select-business" &&
        onboardingScreen !== "business-info" &&
        onboardingScreen !== "first-product"
      ) {
        // An existing Owner can reach business-info/first-product from
        // "+ Create New Business" (on select-business) to add another
        // business — don't bounce them back to their current one mid-flow.
        router.replace(landingRoute);
      }
    }
  }, [session, authLoading, business, businessLoading, memberships, needsBusinessPicker, segments, landingRoute]);

  if (!initialLoadDone) return null;

  // Inside the app on a wide screen, use the room for a side menu and
  // two-column screens; sign-in and onboarding stay a narrow column.
  const wide = isDesktop && segments[0] === "(app)";

  return (
    <View style={styles.page}>
      <View style={[styles.frame, wide && styles.frameWide]}>
        {/* Dark icons (clock/battery/signal) since the app is light-themed
            only — without this it defaults to "auto", which can render
            invisible light icons on a light background depending on the
            device's system theme. */}
        <StatusBar style="dark" />
        <OfflineBanner />
        <ThemeProvider value={navigationTheme}>
          <Slot />
        </ThemeProvider>
        <AlertHost />
      </View>
    </View>
  );
}

// Sign-in and onboarding are designed for phone width, so on a desktop
// browser they sit in a centered column. Inside the app the shell fills the
// window like any desktop app, with its own side menu.
const FRAME_MAX_WIDTH = 640;

// Screens, headers and the gaps beside centered desktop content all use the
// app palette instead of the navigator defaults.
const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: theme.colors.primary,
    background: theme.colors.background,
    card: theme.colors.surface,
    text: theme.colors.text,
    border: theme.colors.border,
  },
};

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: Platform.OS === "web" ? "#E2E8F0" : theme.colors.background,
    alignItems: "center",
  },
  frame: {
    flex: 1,
    width: "100%",
    maxWidth: Platform.OS === "web" ? FRAME_MAX_WIDTH : undefined,
    backgroundColor: theme.colors.background,
    ...(Platform.OS === "web"
      ? { borderLeftWidth: 1, borderRightWidth: 1, borderColor: theme.colors.border }
      : null),
  },
  frameWide: { maxWidth: "100%", borderLeftWidth: 0, borderRightWidth: 0 },
});

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
      <NetworkProvider>
        <AuthProvider>
          <BusinessProvider>
            <SubscriptionProvider>
              <OfflineSyncProvider>
                <RootLayoutNav />
              </OfflineSyncProvider>
            </SubscriptionProvider>
          </BusinessProvider>
        </AuthProvider>
      </NetworkProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
