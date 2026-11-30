import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native';
import { useEvent, useEventListener } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';

import { AppText } from '@/components/ui/text';
import { ChevronLeftIcon, ImageIcon } from '@/components/ui/icons';
import { SHIMMER_INK, ShimmerButton } from '@/components/ui/shimmer-button';
import { colours, fontFamilies, layout, spacing, useMotion } from '@/design';
import { copy } from '@/i18n';
import { EventStatStrip } from '@/features/celebrations/event-stat-strip';
import type { EventCountdown } from '@/features/celebrations/event-countdown';

/**
 * The end of an event: the wrap-up every viewer sees when it finishes.
 *
 * It opens on the camera, pre-rendered because it is the same for everyone:
 * the counter runs out, the door drops, the film pops out of the top and the
 * screen goes dark under a pink safelight (tools/camera-intro, `wrap.js` with
 * `?app&camera`). From there it is this event's own: its photographs unroll
 * on a strip of film and develop as they pass the light, lift off as prints
 * and settle above "That's a wrap!", the event's title and the stat strip the
 * event page carries.
 *
 * Before the reveal the film does not develop. The frames pass the light and
 * stay as blurred negatives, and the closing line says when they will be
 * ready. When the reveal lands while this is open, the frames develop where
 * they are.
 */

const CAMERA_FILM = require('../../../../assets/video/wrap-camera.mp4');
/** When the counter hits zero in the camera film, for the haptic. */
const ZERO_AT_MS = 1500;

/** Laid out at 1080 wide, as the film was, and scaled to the screen. */
const BASE_W = 1080;
const FRAME = { w: 420, h: 560, margin: 78, gap: 44 };
/** Where the safelight sits, as a share of the screen's height. */
const BAND = 0.42;
/** How long the strip takes to unroll, and the pause before the prints lift. */
const STRIP_MS = 3300;
const LIFT_PAUSE_MS = 150;
const MAX_FRAMES = 9;

/** Where each print lands (share of the screen; width at 1080; degrees), and the order they are drawn, back to front. */
const SLOTS = [
  { x: 0.5, y: 0.235, w: 340, r: -2 },
  { x: 0.2, y: 0.185, w: 270, r: -10 },
  { x: 0.8, y: 0.185, w: 270, r: 9 },
  { x: 0.33, y: 0.09, w: 235, r: 6 },
  { x: 0.67, y: 0.085, w: 235, r: -7 },
  { x: 0.1, y: 0.32, w: 220, r: -4 },
  { x: 0.9, y: 0.32, w: 220, r: 5 },
  { x: 0.3, y: 0.355, w: 230, r: 7 },
  { x: 0.7, y: 0.355, w: 230, r: -6 },
] as const;
const DRAW_ORDER = [3, 4, 5, 6, 1, 2, 7, 8, 0];

type Phase = 'camera' | 'strip' | 'prints';

export interface EventWrapUpProps {
  visible: boolean;
  /** Before the photos are out, or after. */
  state: 'awaiting_reveal' | 'revealed';
  eventName: string;
  photoCount: number;
  joinedCount: number;
  countdown: EventCountdown;
  /** Countdown copy for the awaiting state, e.g. "2h 14m". */
  countdownLabel: string;
  /** The host is keeping the photos private, so there is no reveal to wait for. */
  guestsNeverSeePhotos?: boolean;
  /** The event's first photographs, which develop on the strip. Up to nine are used. */
  thumbnails: ImageSourcePropType[];
  /** True while the post-countdown server confirmation is in flight. */
  confirming?: boolean;
  onDismiss: () => void;
  /** Revealed state only: close and open the album. */
  onViewPhotos: () => void;
}

export function EventWrapUp(props: EventWrapUpProps) {
  // Mounted only while showing, so every appearance starts from the counter.
  return (
    <Modal
      visible={props.visible}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
      onRequestClose={props.onDismiss}
      presentationStyle="fullScreen"
    >
      {props.visible ? <WrapUpScreen {...props} /> : null}
    </Modal>
  );
}

function WrapUpScreen({
  state,
  eventName,
  photoCount,
  joinedCount,
  countdown,
  countdownLabel,
  guestsNeverSeePhotos = false,
  thumbnails,
  confirming = false,
  onDismiss,
  onViewPhotos,
}: EventWrapUpProps) {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useMotion();
  const k = W / BASE_W;
  const revealed = state === 'revealed' && !guestsNeverSeePhotos;
  const photos = useMemo(() => thumbnails.slice(0, MAX_FRAMES), [thumbnails]);

  const fw = FRAME.w * k;
  const fh = FRAME.h * k;
  const stripW = fw + FRAME.margin * 2 * k;
  const pitch = fh + FRAME.gap * k;
  const band = H * BAND;
  // At rest, the fifth frame (or the last, on a short roll) sits a little below the light.
  const restFrame = Math.min(4, Math.max(0, photos.length - 1));
  const headEnd = H * 0.62 + (restFrame + 0.5) * pitch;

  const [phase, setPhase] = useState<Phase>(reduceMotion ? 'prints' : 'camera');
  const head = useRef(new Animated.Value(reduceMotion ? headEnd : -40)).current;
  const lift = useRef(photos.map(() => new Animated.Value(reduceMotion ? 1 : 0))).current;
  const stripOpacity = useRef(new Animated.Value(1)).current;
  const light = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const text = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  /** 0 before the reveal, 1 after: whether passing the light develops a frame. */
  const develop = useRef(new Animated.Value(revealed ? 1 : 0)).current;

  // ── The camera, then the strip ───────────────────────────────────
  const player = useVideoPlayer(CAMERA_FILM, (instance) => {
    instance.muted = true;
    instance.loop = false;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const toStrip = useCallback(() => setPhase((p) => (p === 'camera' ? 'strip' : p)), []);
  useEventListener(player, 'playToEnd', toStrip);

  useEffect(() => {
    if (phase !== 'camera') return;
    if (status === 'readyToPlay') player.play();
    if (status === 'error') toStrip();
  }, [phase, player, status, toStrip]);

  // A film that never starts still hands over to the strip.
  useEffect(() => {
    if (phase !== 'camera') return;
    const unready = setTimeout(() => {
      if (player.status !== 'readyToPlay') toStrip();
    }, 2500);
    const ceiling = setTimeout(toStrip, 7000);
    const zero = setTimeout(() => {
      if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }, ZERO_AT_MS);
    return () => {
      clearTimeout(unready);
      clearTimeout(ceiling);
      clearTimeout(zero);
    };
  }, [phase, player, toStrip]);

  // The strip unrolls, then the prints lift off it and the words arrive.
  useEffect(() => {
    if (phase !== 'strip') return;
    const run = Animated.sequence([
      Animated.timing(head, {
        toValue: headEnd,
        duration: STRIP_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.delay(LIFT_PAUSE_MS),
    ]);
    run.start(({ finished }) => {
      if (finished) setPhase('prints');
    });
    return () => run.stop();
  }, [head, headEnd, phase]);

  useEffect(() => {
    if (phase !== 'prints' || reduceMotion) return;
    // Before the reveal the prints come off as negatives, and sharpen in the
    // pile when it lands.
    const prints = Animated.parallel([
          Animated.timing(stripOpacity, { toValue: 0, duration: 420, delay: 100, useNativeDriver: true }),
          Animated.stagger(
            65,
            liftOrder(photos.length, restFrame).map((index) =>
              Animated.spring(lift[index], {
                toValue: 1,
                damping: 14,
                stiffness: 120,
                mass: 0.9,
                useNativeDriver: true,
              }),
            ),
          ),
        ]);
    const words = Animated.parallel([
      Animated.timing(light, { toValue: 1, duration: 900, useNativeDriver: true }),
      Animated.timing(text, {
        toValue: 1,
        duration: 700,
        delay: revealed ? 650 : 250,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    const all = Animated.parallel([prints, words]);
    all.start();
    const landed =
      revealed && Platform.OS !== 'web'
        ? setTimeout(() => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), 700)
        : undefined;
    return () => {
      all.stop();
      clearTimeout(landed);
    };
  }, [light, lift, phase, photos.length, reduceMotion, restFrame, revealed, stripOpacity, text]);

  // The reveal landing while this is open develops the frames in place.
  useEffect(() => {
    Animated.timing(develop, { toValue: revealed ? 1 : 0, duration: 900, useNativeDriver: true }).start();
  }, [develop, revealed]);

  const message = guestsNeverSeePhotos
    ? copy.create.guestsNeverSeeBody
    : revealed
      ? null
      : confirming
        ? 'Unlocking your photos…'
        : countdownLabel
          ? `Your photos are developing. Ready in ${countdownLabel}.`
          : 'Your host will share the photos soon.';

  const textStyle = {
    opacity: text,
    transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
  };

  return (
    <View style={S.root}>
      {/* The camera, which stays on its last frame as the darkroom behind the strip. */}
      {!reduceMotion ? (
        <VideoView
          player={player}
          style={S.fill}
          contentFit="cover"
          nativeControls={false}
          allowsPictureInPicture={false}
          playsInline
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        <View style={[S.fill, S.darkroom]} />
      )}

      {/* The strip and the light it develops under. */}
      {phase !== 'camera' ? (
        <Animated.View style={[S.fill, { opacity: stripOpacity }]} pointerEvents="none">
          {photos.map((source, index) => (
            <StripFrame
              key={index}
              index={index}
              source={source}
              head={head}
              develop={develop}
              lifted={lift[index]}
              left={(W - stripW) / 2}
              fw={fw}
              fh={fh}
              k={k}
              pitch={pitch}
              band={band}
              blurred={!revealed}
            />
          ))}
          <Safelight band={band} />
        </Animated.View>
      ) : null}

      {/* Up out of the darkroom into a soft violet for the words. */}
      <Animated.View style={[S.fill, { opacity: light }]} pointerEvents="none">
        <LinearGradient
          colors={['#2a1160', '#160a33', '#07030f']}
          locations={[0, 0.45, 1]}
          style={S.fill}
        />
      </Animated.View>

      {/* The prints, back to front. */}
      {DRAW_ORDER.filter((index) => index < photos.length).map((index) => (
        <Print
          key={index}
          index={index}
          source={photos[index]}
          lift={lift[index]}
          develop={develop}
          blurred={!revealed}
          W={W}
          H={H}
          k={k}
          fw={fw}
          from={{ x: W / 2, y: headEnd - (index + 0.5) * pitch }}
        />
      ))}

      {/* That's a wrap, the event, and its numbers, as the event page sets them. */}
      <Animated.View
        style={[S.summary, { top: H * 0.5 }, textStyle]}
        pointerEvents="none"
        accessibilityLiveRegion="polite"
      >
        <AppText variant="eyebrow" tone="secondary" align="center">
          That’s a wrap!
        </AppText>
        <AppText style={S.title} align="center" numberOfLines={3}>
          {eventName}
        </AppText>
        {guestsNeverSeePhotos ? (
          <AppText variant="titleMedium" align="center" style={S.thanks}>
            {copy.create.guestsNeverSeeTitle}
          </AppText>
        ) : (
          <EventStatStrip photoCount={photoCount} joinedCount={joinedCount} countdown={countdown} />
        )}
        {message ? (
          <AppText variant="body" tone="secondary" align="center" style={S.message}>
            {message}
          </AppText>
        ) : null}
      </Animated.View>

      <Animated.View
        style={[S.actions, { top: H * 0.835 - 40 }, textStyle]}
        pointerEvents={phase === 'prints' ? 'box-none' : 'none'}
      >
        <ShimmerButton
          label={revealed ? 'Open the album' : 'Back to event'}
          // Not the button's default plus, which is for creating an event.
          icon={
            revealed ? (
              <ImageIcon size={20} color={SHIMMER_INK} />
            ) : (
              <ChevronLeftIcon size={20} color={SHIMMER_INK} />
            )
          }
          onPress={revealed ? onViewPhotos : onDismiss}
        />
      </Animated.View>

      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Close"
        hitSlop={12}
        style={({ pressed }) => [S.close, { top: insets.top + spacing.sm }, pressed && S.pressed]}
      >
        <Svg width={18} height={18} viewBox="0 0 24 24">
          <Path d="M6 6l12 12M18 6L6 18" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
      </Pressable>
    </View>
  );
}

/** The prints lift in view first, then the rest fly in from off the strip. */
function liftOrder(count: number, rest: number): number[] {
  return Array.from({ length: count }, (_, index) => index).sort(
    (a, b) => Math.abs(a - rest) - Math.abs(b - rest) || a - b,
  );
}

/* ────────────────────────────────────────────────────────────────
   One frame of the strip
   ──────────────────────────────────────────────────────────────── */

function StripFrame({
  index,
  source,
  head,
  develop,
  lifted,
  left,
  fw,
  fh,
  k,
  pitch,
  band,
  blurred,
}: {
  index: number;
  source: ImageSourcePropType;
  head: Animated.Value;
  develop: Animated.Value;
  lifted: Animated.Value;
  left: number;
  fw: number;
  fh: number;
  k: number;
  pitch: number;
  band: number;
  blurred: boolean;
}) {
  const margin = FRAME.margin * k;
  // Where this frame's top edge is, as the strip's leading edge (`head`) comes down.
  const offset = (index + 1) * pitch;
  const top = Animated.subtract(head, offset);
  // The part of the frame still above the light stays a negative: a wipe that
  // follows the line down the frame as the strip passes through it.
  const reach = band + offset - FRAME.gap * k * 0.5;
  const wipe = head.interpolate({
    inputRange: [reach - fh, reach],
    outputRange: [0, -fh],
    extrapolate: 'clamp',
  });
  // Before the reveal nothing develops: the negative stays over the whole frame.
  const negative = Animated.multiply(wipe, develop);
  const holes = Array.from({ length: 6 }, (_, j) => (j + 0.5) * (pitch / 6) - 18 * k);

  return (
    <Animated.View
      style={[
        S.frame,
        { left, width: fw + margin * 2, height: pitch + 1, transform: [{ translateY: top }] },
      ]}
    >
      {holes.map((y, j) => (
        <View key={j}>
          <View style={[S.hole, { top: y, left: margin / 2 - 13 * k, width: 26 * k, height: 36 * k, borderRadius: 6 * k }]} />
          <View style={[S.hole, { top: y, right: margin / 2 - 13 * k, width: 26 * k, height: 36 * k, borderRadius: 6 * k }]} />
        </View>
      ))}
      <View style={[S.picture, { left: margin, top: (FRAME.gap * k) / 2, width: fw, height: fh }]}>
        {/* Once lifted, the print has gone and leaves the frame empty. */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: Animated.subtract(1, lifted.interpolate({ inputRange: [0, 0.05], outputRange: [0, 1], extrapolate: 'clamp' })) }]}>
          <Image source={source} style={S.fill} resizeMode="cover" blurRadius={blurred ? 18 : 0} />
          <Animated.View style={[S.negative, { height: fh, transform: [{ translateY: negative }] }]}>
            <Image source={source} style={[S.fill, S.negativeImage]} resizeMode="cover" blurRadius={blurred ? 18 : 6} />
            <View style={[S.fill, S.negativeTint]} />
          </Animated.View>
        </Animated.View>
      </View>
      <AppText style={[S.edge, { left: 6 * k, top: pitch / 2, fontSize: 18 * k }]}>{`STILLS 400  ${index + 1}`}</AppText>
    </Animated.View>
  );
}

/** The pink line the film develops under, and its glow. */
function Safelight({ band }: { band: number }) {
  return (
    <View style={[S.fill]} pointerEvents="none">
      <LinearGradient
        colors={['rgba(255,70,160,0)', 'rgba(255,70,160,0.22)', 'rgba(255,70,160,0)']}
        style={[S.glow, { top: band - 220, height: 440 }]}
      />
      <View style={[S.line, { top: band - 1.5 }]} />
    </View>
  );
}

/* ────────────────────────────────────────────────────────────────
   A print, lifting off the strip and settling in the pile
   ──────────────────────────────────────────────────────────────── */

function Print({
  index,
  source,
  lift,
  develop,
  blurred,
  W,
  H,
  k,
  fw,
  from,
}: {
  index: number;
  source: ImageSourcePropType;
  lift: Animated.Value;
  develop: Animated.Value;
  blurred: boolean;
  W: number;
  H: number;
  k: number;
  fw: number;
  from: { x: number; y: number };
}) {
  const slot = SLOTS[index];
  const w = slot.w * k;
  const h = (w * 4) / 3;
  const pad = w * 0.045;
  const to = { x: slot.x * W, y: slot.y * H };
  const style = {
    opacity: lift.interpolate({ inputRange: [0, 0.02, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateX: lift.interpolate({ inputRange: [0, 1], outputRange: [from.x - w / 2 - pad, to.x - w / 2 - pad] }) },
      { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [from.y - h / 2 - pad, to.y - h / 2 - pad] }) },
      { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [fw / w, 1] }) },
      { rotate: lift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${slot.r}deg`] }) },
    ],
  };
  return (
    <Animated.View style={[S.print, { width: w + pad * 2, height: h + pad * 2, padding: pad }, style]} pointerEvents="none">
      <Image source={source} style={{ width: w, height: h }} resizeMode="cover" blurRadius={blurred ? 18 : 0} />
      {/* Still a negative until the reveal; it clears when the photos are out. */}
      <Animated.View
        style={[S.printNegative, { left: pad, top: pad, width: w, height: h, opacity: Animated.subtract(1, develop) }]}
      />
    </Animated.View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  fill: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  darkroom: { backgroundColor: '#14050f' },
  frame: { position: 'absolute', top: 0, backgroundColor: '#2a1509' },
  hole: { position: 'absolute', backgroundColor: '#14050f' },
  picture: { position: 'absolute', overflow: 'hidden', backgroundColor: '#140a05' },
  // The undeveloped film: the picture faint under an orange base.
  negative: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden', backgroundColor: '#d98a4a' },
  negativeImage: { opacity: 0.38 },
  negativeTint: { backgroundColor: 'rgba(214,120,52,0.55)' },
  edge: {
    position: 'absolute',
    color: 'rgba(242,154,60,0.85)',
    fontFamily: fontFamilies.textMedium,
    transform: [{ rotate: '-90deg' }],
  },
  glow: { position: 'absolute', left: 0, right: 0 },
  line: { position: 'absolute', left: 0, right: 0, height: 3, backgroundColor: 'rgba(255,220,238,0.85)' },
  print: {
    position: 'absolute',
    left: 0,
    top: 0,
    backgroundColor: '#f6f1e7',
    shadowColor: '#080218',
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  printNegative: { position: 'absolute', backgroundColor: 'rgba(214,120,52,0.6)' },
  summary: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: layout.gutter + spacing.xs,
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    color: colours.textPrimary,
    fontFamily: fontFamilies.display,
    fontSize: 38,
    lineHeight: 44,
  },
  thanks: { color: colours.textPrimary, marginTop: spacing.xs },
  message: { marginTop: spacing.sm, maxWidth: 320 },
  actions: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  close: {
    position: 'absolute',
    right: spacing.base,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  pressed: { opacity: 0.6 },
});
