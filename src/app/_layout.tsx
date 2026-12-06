import { useEffect } from 'react';
import { Platform } from 'react-native';
import { CormorantGaramond_500Medium_Italic } from '@expo-google-fonts/cormorant-garamond/500Medium_Italic';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_500Medium_Italic,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
  useFonts,
} from '@expo-google-fonts/instrument-sans';
import { Analytics } from '@vercel/analytics/react';

import { colours } from '@/design';
import { queryClient } from '@/lib/query-client';
import { AuthContextProvider } from '@/features/auth/context';
import { CreationDraftProvider } from '@/features/celebrations/draft/store';
import { LiveActivitySyncManager } from '@/services/live-activity-sync';
import { seedMockDataIfNeeded } from '@/lib/mock-data-seed';

// Keep the splash up until fonts are ready, so no screen ever renders with a
// fallback face and then reflows into the real one.
void SplashScreen.preventAutoHideAsync();

/**
 * Root layout for the FULL app (host + guest).
 *
 * The App Clip does not use this tree at all. It builds against
 * `src/app-clip`, selected via the expo-router `root` option in
 * `app.config.js`, so nothing under `src/app` is bundled into the Clip.
 */
function RootNavigator() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colours.background },
        animation: 'slide_from_right',
      }}
    >
      {/*
        The browser tab. Expo Router pipes a route's `title` into the document
        through react-helmet, so this is the only place it can be set — a
        <title> in `+html.tsx` is overridden, and `expo-router/head`'s <Head>
        renders only while its route reports focus, which these never did.
        Native ignores it: the stack's header is hidden.
      */}
      <Stack.Screen name="index" options={{ title: 'Stills - Events Camera App' }} />
      {/* The sample album's wrap-up film: faded in, like the intro it follows. */}
      <Stack.Screen name="sample-reveal" options={{ animation: 'fade', title: 'Sample album — Stills' }} />
      <Stack.Screen
        name="privacy"
        options={{ title: 'Privacy Policy — Stills - Events Camera App' }}
      />
      <Stack.Screen
        name="join"
        options={{
          // Full screen rather than a card: it is a viewfinder, and the inset
          // sheet would letterbox the camera and shrink the scanning window.
          presentation: 'fullScreenModal',
          animation: 'slide_from_bottom',
        }}
      />
      <Stack.Screen
        name="celebration/[celebrationId]/camera"
        options={{
          presentation: 'transparentModal',
          animation: 'fade',
          contentStyle: { backgroundColor: 'transparent' },
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="celebration/[celebrationId]/photos/[photoId]"
        options={{
          presentation: 'transparentModal',
          animation: 'fade',
          contentStyle: { backgroundColor: 'transparent' },
          // The screen pages between photos with its own horizontal
          // PanResponder drag — see the same-named component. Native
          // swipe-to-dismiss can't be told apart from that by iOS, so it
          // fires on every drag right alongside it. Off entirely: this
          // screen has no legitimate case for the native gesture.
          gestureEnabled: false,
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Isolde_400Regular: require('../../assets/fonts/Isolde-Regular.ttf'),
    Isolde_400Italic: require('../../assets/fonts/Isolde-Italic.ttf'),
    CormorantGaramond_500Medium_Italic,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_500Medium_Italic,
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
    OpenMojiBlack: require('../../assets/fonts/OpenMoji-black-glyf.ttf'),
  });

  useEffect(() => {
    // Hide on error too — a missing font must degrade to the documented system
    // fallback, never strand the user on a splash screen.
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    // Auto-seed mock data on web for development testing
    void seedMockDataIfNeeded();
  }, []);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthContextProvider>
            <LiveActivitySyncManager />
            <CreationDraftProvider>
              {/* Light glyphs — the canvas is near-black on every screen. */}
              <StatusBar style="light" />
              <RootNavigator />
            </CreationDraftProvider>
          </AuthContextProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
      {Platform.OS === 'web' && <Analytics />}
    </GestureHandlerRootView>
  );
}
