import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { AppText } from '@/components/ui/text';
import { fontFamilies, useMotion } from '@/design';

import { COUNTER_HEIGHT, COUNTER_WIDTH, FilmCounter, type FilmCounterValue } from './film-counter';
import { FilmSpinner, SPINNER_HEIGHT, SPINNER_WIDTH } from './film-spinner';
import { GALLERY_THUMB_OUTER, GalleryThumb } from './gallery-thumb';
import { accent, control, surface } from './materials';
import { RaisedButton, WELL_MARGIN, Well } from './raised';
import { SHUTTER_SEAT, ShutterButton, type ShutterButtonProps } from './shutter-button';
import { ZOOM_WHEEL_OUTER, ZoomWheel, type ZoomLevel } from './zoom-wheel';

// ── Geometry ──────────────────────────────────────────────────────────────────
//
// The controls are sized like a handheld object, generously, and the camera
// screen gives the viewfinder every point they leave. On shorter screens the
// plates scale down together (never below 80%) so the preview keeps its room.

const GUTTER = 30;
const CLOSE_SIZE = 44;
const SIDE_BUTTON = 58;
const SIDE_DEPTH = 5;
const SIDE_OUTER = SIDE_BUTTON + WELL_MARGIN * 2;
const SIDE_GAP = 10;
const TOP_ROW = SIDE_OUTER * 2 + SIDE_GAP;
/**
 * The top controls rise a little into the safe area, as a camera's top plate
 * runs up to its edge: the status bar is hidden here, and the island sits in
 * the middle, clear of the controls at the sides.
 */
const TOP_LIFT = 10;
const TOP_BOTTOM_PADDING = 8;

const BOTTOM_TOP_PADDING = 12;
const LEFT_COLUMN_GAP = 8;
const COUNTER_OUTER_WIDTH = COUNTER_WIDTH + WELL_MARGIN * 2;
const COUNTER_OUTER_HEIGHT = COUNTER_HEIGHT + WELL_MARGIN * 2;
const BOTTOM_ROW = Math.max(
  SHUTTER_SEAT,
  ZOOM_WHEEL_OUTER + LEFT_COLUMN_GAP + GALLERY_THUMB_OUTER,
  COUNTER_OUTER_HEIGHT,
);
const BOTTOM_ROW_GAP = 6;
const HINT_HEIGHT = 18;

/** How much the plates are scaled for a screen this tall. */
export function controlScale(screenHeight: number) {
  return Math.min(1, Math.max(0.8, screenHeight / 852));
}

/** Room above the top plate's controls: the safe area, or the close row. */
function topReserve(topInset: number) {
  return Math.max(topInset, CLOSE_SIZE);
}

/** The top plate's full height, safe area included. */
export function topPlateHeight(topInset: number, scale: number) {
  return topReserve(topInset) - TOP_LIFT + TOP_ROW * scale + TOP_BOTTOM_PADDING;
}

/**
 * The hint under the shutter sits in the home-indicator area when there is
 * one (above the indicator itself), and gets its own row when there isn't.
 */
function hintFitsInInset(bottomInset: number) {
  return bottomInset >= 24;
}

/** The bottom plate's height above the safe-area inset. */
export function bottomPlateHeight(bottomInset: number, scale: number) {
  return (
    BOTTOM_TOP_PADDING +
    BOTTOM_ROW * scale +
    BOTTOM_ROW_GAP +
    (hintFitsInInset(bottomInset) ? 0 : HINT_HEIGHT + 4)
  );
}

/** The gallery thumbnail's centre, where a posted frame flies to. */
export function galleryThumbCentre(
  screen: { width: number; height: number },
  bottomInset: number,
  scale: number,
) {
  // Laid out at full size, then scaled about the top centre of the row.
  const x = GUTTER + Math.max(ZOOM_WHEEL_OUTER, GALLERY_THUMB_OUTER) / 2;
  const columnTop = (BOTTOM_ROW - (ZOOM_WHEEL_OUTER + LEFT_COLUMN_GAP + GALLERY_THUMB_OUTER)) / 2;
  const y = columnTop + ZOOM_WHEEL_OUTER + LEFT_COLUMN_GAP + GALLERY_THUMB_OUTER / 2;
  const plateTop = screen.height - bottomInset - bottomPlateHeight(bottomInset, scale);
  return {
    x: screen.width / 2 + (x - screen.width / 2) * scale,
    y: plateTop + BOTTOM_TOP_PADDING + y * scale,
  };
}

/**
 * Where the film counter's centre sits in an unscaled bottom plate this wide,
 * from the plate's top-left: for something that frames or zooms in on it.
 */
export function filmCounterCentre(plateWidth: number) {
  return {
    x: plateWidth - GUTTER - COUNTER_OUTER_WIDTH / 2,
    y: BOTTOM_TOP_PADDING + BOTTOM_ROW / 2,
  };
}

export const VIEWFINDER_MARGIN = 12;
export const VIEWFINDER_RADIUS = 26;

// ── Body ──────────────────────────────────────────────────────────────────────

/**
 * The camera body: near-black, with the brand's purple and pink falling
 * across it as soft coloured light from the right, not as a coloured surface.
 */
export function CameraBodyBackdrop() {
  const { width, height } = useWindowDimensions();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id="washTop" cx={width} cy={height * 0.06} rx={width * 0.95} ry={height * 0.34} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={surface.washPurple} stopOpacity={0.78} />
            <Stop offset="0.55" stopColor={surface.washPurple} stopOpacity={0.22} />
            <Stop offset="1" stopColor={surface.washPurple} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="washBottom" cx={width * 1.02} cy={height * 0.9} rx={width * 0.85} ry={height * 0.3} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={surface.washPink} stopOpacity={0.62} />
            <Stop offset="0.6" stopColor={surface.washPink} stopOpacity={0.1} />
            <Stop offset="1" stopColor={surface.washPink} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill={surface.body} />
        <Ellipse cx={width} cy={height * 0.06} rx={width * 0.95} ry={height * 0.34} fill="url(#washTop)" />
        <Ellipse cx={width * 1.02} cy={height * 0.9} rx={width * 0.85} ry={height * 0.3} fill="url(#washBottom)" />
      </Svg>
    </View>
  );
}

/** Fine rule-of-thirds lines over the preview. Never touchable. */
export function ViewfinderGrid() {
  return (
    <View style={[StyleSheet.absoluteFill, S.grid]} pointerEvents="none">
      <View style={[S.gridLine, S.gridVertical, { left: '33.333%' }]} />
      <View style={[S.gridLine, S.gridVertical, { left: '66.666%' }]} />
      <View style={[S.gridLine, S.gridHorizontal, { top: '33.333%' }]} />
      <View style={[S.gridLine, S.gridHorizontal, { top: '66.666%' }]} />
    </View>
  );
}

/**
 * Black over the preview while the camera starts, fading away once it is
 * live. Purely visual; capture is never held up by it.
 */
export function ViewfinderCover({ open }: { open: boolean }) {
  const motion = useMotion();
  const opacity = useSharedValue(open ? 0 : 1);

  useEffect(() => {
    opacity.set(withTiming(open ? 0 : 1, { duration: motion.duration('standard') }));
  }, [motion, opacity, open]);

  const coverStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, S.cover, coverStyle]} />;
}

/** Lets a control settle into the body as the camera opens. Never blocks touch. */
function SettleIn({ index, children }: { index: number; children: ReactNode }) {
  const motion = useMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(
      motion.reduceMotion
        ? withTiming(1, { duration: motion.duration('micro') })
        : withTiming(1, { duration: 320 + index * 30 }),
    );
    // Only on mount: the camera opening, not every re-render.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const settleStyle = useAnimatedStyle(() => {
    const p = progress.get();
    const eased = 1 - Math.pow(1 - p, 3);
    return {
      opacity: Math.min(1, p * 1.6),
      transform: motion.reduceMotion ? [] : [{ translateY: (1 - eased) * 8 }],
    };
  });

  return <Animated.View style={settleStyle}>{children}</Animated.View>;
}

// ── Top plate ─────────────────────────────────────────────────────────────────

export type FlashMode = 'off' | 'on' | 'auto';

export interface CameraTopPlateProps {
  topInset: number;
  scale: number;
  title: string;
  /** Hidden mid-recording, when the shutter is the only way out of a take. */
  showClose: boolean;
  onClose: () => void;
  /** Omitted where there is no flash to offer (audio; a web front camera). */
  flashMode?: FlashMode;
  onFlash?: () => void;
  showFlip: boolean;
  flipDisabled: boolean;
  onFlip: () => void;
  /** The film counter's position, which the wind wheel is geared to. */
  filmPosition: SharedValue<number>;
}

export function CameraTopPlate({
  topInset,
  scale,
  title,
  showClose,
  onClose,
  flashMode,
  onFlash,
  showFlip,
  flipDisabled,
  onFlip,
  filmPosition,
}: CameraTopPlateProps) {
  const reserve = topReserve(topInset);

  return (
    <View style={[S.topPlate, { height: topPlateHeight(topInset, scale), paddingTop: reserve - TOP_LIFT }]}>
      {showClose ? (
        <Pressable
          onPress={onClose}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Back to event gallery"
          style={[S.close, { top: Math.max(0, (reserve - CLOSE_SIZE) / 2 - TOP_LIFT / 2) }]}
        >
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
            <Path d="M19 5L5 19M5 5l14 14" stroke={control.glyph} strokeOpacity={0.9} strokeWidth={2.2} strokeLinecap="round" />
          </Svg>
        </Pressable>
      ) : null}

      <View style={[S.topRow, { transform: [{ scale }] }]}>
        <View style={S.sideColumn}>
          <SettleIn index={0}>
            {showFlip ? (
              <RaisedButton
                size={SIDE_BUTTON}
                depth={SIDE_DEPTH}
                well
                onPress={onFlip}
                disabled={flipDisabled}
                accessibilityLabel="Flip camera"
              >
                <FlipGlyph />
              </RaisedButton>
            ) : (
              <View style={S.sideButtonSpace} />
            )}
          </SettleIn>
          <SettleIn index={1}>
            {flashMode ? (
              <RaisedButton
                size={SIDE_BUTTON}
                depth={SIDE_DEPTH}
                well
                onPress={onFlash}
                latched={flashMode !== 'off'}
                accessibilityLabel={`Flash ${flashMode}`}
                accessibilityState={{ checked: flashMode === 'on' ? true : flashMode === 'auto' ? 'mixed' : false }}
              >
                <FlashGlyph mode={flashMode} />
              </RaisedButton>
            ) : (
              <View style={S.sideButtonSpace} />
            )}
          </SettleIn>
        </View>

        <View style={S.titleBlock}>
          <AppText
            style={[S.title, titleSizeFor(title)]}
            numberOfLines={2}
            maxFontSizeMultiplier={1.15}
            accessibilityRole="header"
          >
            {title}
          </AppText>
          <LinearGradient colors={accent} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={S.accent} />
        </View>

        <View style={S.spinnerColumn}>
          <SettleIn index={2}>
            <FilmSpinner linkedTo={filmPosition} />
          </SettleIn>
        </View>
      </View>
    </View>
  );
}

/**
 * The event name is set large and breaks onto a second line when it needs
 * to, rather than being shrunk onto one. Longer names step down a size so
 * that two lines still hold the whole name.
 */
function titleSizeFor(title: string) {
  const length = title.trim().length;
  if (length <= 20) return null;
  if (length <= 32) return { fontSize: 25, lineHeight: 29 };
  return { fontSize: 22, lineHeight: 26 };
}

const GLYPH = 28;

function FlipGlyph() {
  return (
    <Svg width={GLYPH} height={GLYPH} viewBox="0 0 24 24" fill="none">
      <Path d="M4.5 10a7.6 7.6 0 0 1 13.8-3.4" stroke={control.glyph} strokeWidth={2.1} strokeLinecap="round" />
      <Path d="M19 3.2v4h-4" stroke={control.glyph} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M19.5 14a7.6 7.6 0 0 1-13.8 3.4" stroke={control.glyph} strokeWidth={2.1} strokeLinecap="round" />
      <Path d="M5 20.8v-4h4" stroke={control.glyph} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z" fill={control.glyph} />
    </Svg>
  );
}

/** On: a solid bolt. Auto: solid with an A. Off: outlined and struck through. */
function FlashGlyph({ mode }: { mode: FlashMode }) {
  return (
    <Svg width={GLYPH} height={GLYPH} viewBox="0 0 24 24" fill="none">
      <Path
        d="M13.5 2.5L5 13.6h6.2L10.3 21.5 19 10.3h-6.2l.7-7.8z"
        fill={mode === 'off' ? 'none' : control.glyph}
        stroke={control.glyph}
        strokeWidth={mode === 'off' ? 1.8 : 1}
        strokeLinejoin="round"
      />
      {mode === 'off' ? (
        <Path d="M4 4l16 16" stroke={control.glyph} strokeWidth={2} strokeLinecap="round" />
      ) : null}
      {mode === 'auto' ? (
        <SvgText x={19.5} y={22.5} fontSize={8} fontWeight="bold" fill={control.glyph} textAnchor="middle">
          A
        </SvgText>
      ) : null}
    </Svg>
  );
}

// ── Bottom plate ──────────────────────────────────────────────────────────────

export interface CameraBottomPlateProps {
  bottomInset: number;
  scale: number;
  /** Omitted where there is nothing to zoom (audio). */
  zoom?: { levels: readonly ZoomLevel[]; activeIndex: number; onSelect: (index: number) => void };
  /** Omitted where the gallery is not the way out (Guestbook, mid-take). */
  gallery?: { uri: string | null; onPress: () => void };
  shutter: ShutterButtonProps;
  counter: FilmCounterValue;
  holdCounter: boolean;
  filmPosition: SharedValue<number>;
  /** A quiet line under the shutter: how to use it, or a mode choice. */
  hint?: ReactNode;
  /** No haptics from the counter: for a picture of the camera, not the camera. */
  quiet?: boolean;
}

export function CameraBottomPlate({
  bottomInset,
  scale,
  zoom,
  gallery,
  shutter,
  counter,
  holdCounter,
  filmPosition,
  hint,
  quiet = false,
}: CameraBottomPlateProps) {
  const inInset = hintFitsInInset(bottomInset);
  const plateHeight = bottomPlateHeight(bottomInset, scale);

  return (
    <View style={[S.bottomPlate, { height: plateHeight + bottomInset }]}>
      <View style={[S.bottomRow, { transform: [{ scale }] }]}>
        <View style={S.leftColumn}>
          {zoom ? (
            <SettleIn index={3}>
              <ZoomWheel levels={zoom.levels} activeIndex={zoom.activeIndex} onSelect={zoom.onSelect} />
            </SettleIn>
          ) : (
            <View style={S.leftSpace} />
          )}
          {gallery ? (
            <SettleIn index={5}>
              <GalleryThumb uri={gallery.uri} onPress={gallery.onPress} />
            </SettleIn>
          ) : (
            <View style={S.leftSpace} />
          )}
        </View>

        <SettleIn index={4}>
          <ShutterButton {...shutter} />
        </SettleIn>

        <Well diameter={COUNTER_OUTER_WIDTH} height={COUNTER_OUTER_HEIGHT} radius={18 + WELL_MARGIN}>
          <FilmCounter
            value={counter}
            hold={holdCounter}
            position={filmPosition}
            haptics={!quiet}
            style={S.counter}
          />
        </Well>
      </View>

      {hint ? (
        <View
          style={[
            S.hint,
            // Placed from the scaled row: a scale transform leaves the row's
            // layout box at full size, so flowing after it would push the
            // hint out of the plate on a smaller screen.
            { top: BOTTOM_TOP_PADDING + BOTTOM_ROW * scale + (inInset ? BOTTOM_ROW_GAP - 2 : 4) },
          ]}
        >
          {hint}
        </View>
      ) : null}
    </View>
  );
}

/** The quiet line of text under the shutter. */
export function ShutterHint({ children }: { children: ReactNode }) {
  return (
    <AppText style={S.hintText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
      {children}
    </AppText>
  );
}

/** A choice of recorder, set as quiet words under the shutter (the Guestbook's audio or video). */
export function ShutterModeChoice<K extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  disabled?: boolean;
}) {
  return (
    <View style={S.modeChoice}>
      {options.map((option, index) => {
        const active = option.key === value;
        return (
          <View key={option.key} style={S.modeChoiceItem}>
            {index > 0 ? <AppText style={S.hintText}>·</AppText> : null}
            <Pressable
              onPress={() => onChange(option.key)}
              disabled={disabled || active}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${option.label.toLowerCase()} mode`}
              accessibilityState={{ selected: active, disabled }}
            >
              <AppText style={[S.hintText, active && S.modeChoiceActive]}>{option.label}</AppText>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const S = StyleSheet.create({
  grid: {
    zIndex: 5,
  },
  gridLine: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  gridVertical: {
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
  },
  gridHorizontal: {
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  cover: {
    backgroundColor: '#000000',
    zIndex: 4,
  },

  topPlate: {
    zIndex: 10,
  },
  close: {
    position: 'absolute',
    right: 8,
    width: CLOSE_SIZE,
    height: CLOSE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  topRow: {
    height: TOP_ROW,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: GUTTER,
    transformOrigin: 'top',
  },
  sideColumn: {
    width: SIDE_OUTER,
    gap: SIDE_GAP,
  },
  sideButtonSpace: {
    width: SIDE_OUTER,
    height: SIDE_OUTER,
  },
  titleBlock: {
    flex: 1,
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
  },
  title: {
    fontFamily: fontFamilies.display,
    fontSize: 29,
    lineHeight: 33,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  accent: {
    width: 30,
    height: 3,
    borderRadius: 1.5,
  },
  spinnerColumn: {
    width: SPINNER_WIDTH,
    height: TOP_ROW,
    justifyContent: 'flex-end',
  },

  bottomPlate: {
    paddingTop: BOTTOM_TOP_PADDING,
  },
  bottomRow: {
    height: BOTTOM_ROW,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: GUTTER,
    transformOrigin: 'top',
  },
  leftColumn: {
    width: Math.max(ZOOM_WHEEL_OUTER, GALLERY_THUMB_OUTER),
    gap: LEFT_COLUMN_GAP,
    alignItems: 'center',
  },
  leftSpace: {
    width: ZOOM_WHEEL_OUTER,
    height: ZOOM_WHEEL_OUTER,
  },
  counter: {
    marginTop: WELL_MARGIN,
  },
  hint: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: HINT_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintText: {
    fontFamily: 'InstrumentSans_500Medium',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: 'rgba(255, 255, 255, 0.42)',
  },
  modeChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modeChoiceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modeChoiceActive: {
    color: 'rgba(255, 255, 255, 0.92)',
  },
});

export { SHUTTER_SEAT, SPINNER_HEIGHT };
