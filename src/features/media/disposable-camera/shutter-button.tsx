import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { cameraHaptics } from './haptics';
import { shadow, shutter } from './materials';
import { RaisedDisc } from './raised';

export const SHUTTER_SEAT = 152;
const FACE = 140;
const DEPTH = 8;
/** How long a press must last to count as a hold rather than a tap. */
const HOLD_DELAY_MS = 280;

const RING_RADIUS = SHUTTER_SEAT / 2 - 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export interface ShutterButtonProps {
  /** A quick tap: take a photo, or start/stop a tap-to-record take. */
  onTap: () => void;
  /** Held past the hold delay: start recording. Omit where holding means nothing. */
  onHoldStart?: () => void;
  /** Released after a hold: stop recording. */
  onHoldEnd?: () => void;
  /** What the face shows: a camera to take a photo, a dot for a recorder. */
  glyph: 'camera' | 'record';
  recording: boolean;
  /** 0–1 through the longest take allowed; drawn round the seat while recording. */
  recordingProgress?: number;
  disabled: boolean;
  accessibilityLabel: string;
  accessibilityHint?: string;
}

/**
 * The shutter: a solid red disc standing on a darker red extrusion, seated in
 * the body. Touch drives it down onto its base with a firm haptic, the moment
 * the mechanism trips; it springs back on release. Held, it stays down for as
 * long as the recording lasts.
 */
export function ShutterButton({
  onTap,
  onHoldStart,
  onHoldEnd,
  glyph,
  recording,
  recordingProgress = 0,
  disabled,
  accessibilityLabel,
  accessibilityHint,
}: ShutterButtonProps) {
  const travel = useSharedValue(0);
  const holding = useRef(false);

  useEffect(() => {
    travel.set(recording ? withTiming(1, { duration: 80 }) : withSpring(0, { damping: 14, stiffness: 480, mass: 0.6 }));
  }, [recording, travel]);

  return (
    <Pressable
      onPress={onTap}
      onLongPress={
        onHoldStart
          ? () => {
              holding.current = true;
              cameraHaptics.shutter();
              onHoldStart();
            }
          : undefined
      }
      delayLongPress={HOLD_DELAY_MS}
      onPressIn={() => {
        travel.set(withTiming(1, { duration: 60 }));
        cameraHaptics.shutter();
      }}
      onPressOut={() => {
        if (holding.current) {
          holding.current = false;
          onHoldEnd?.();
        }
        if (!recording) travel.set(withSpring(0, { damping: 14, stiffness: 480, mass: 0.6 }));
      }}
      disabled={disabled}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, busy: recording }}
      style={S.seat}
    >
      {recording ? (
        <Svg width={SHUTTER_SEAT} height={SHUTTER_SEAT} style={S.ring} pointerEvents="none">
          <Circle
            cx={SHUTTER_SEAT / 2}
            cy={SHUTTER_SEAT / 2}
            r={RING_RADIUS}
            stroke={shutter.record}
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${RING_LENGTH * Math.min(1, Math.max(0.002, recordingProgress))} ${RING_LENGTH}`}
            transform={`rotate(-90 ${SHUTTER_SEAT / 2} ${SHUTTER_SEAT / 2})`}
          />
        </Svg>
      ) : null}

      <RaisedDisc
        size={FACE}
        depth={DEPTH}
        travel={travel}
        faceColour={shutter.face}
        extrusionColour={shutter.extrusion}
        solid
        style={[S.disc, disabled && S.discDisabled]}
      >
        {recording ? (
          <View style={S.stop} />
        ) : glyph === 'record' ? (
          <View style={S.dot} />
        ) : (
          <CameraGlyph />
        )}
      </RaisedDisc>
    </Pressable>
  );
}

const CAMERA_GLYPH = 56;

/** A little camera: body, viewfinder hump and lens, drawn in one weight. */
function CameraGlyph() {
  return (
    <Svg width={CAMERA_GLYPH} height={CAMERA_GLYPH} viewBox="0 0 48 48" fill="none">
      <Path
        d="M10 14h4.6l3-4.4A3 3 0 0 1 20.1 8.3h7.8a3 3 0 0 1 2.5 1.3l3 4.4H38a5 5 0 0 1 5 5v16.4a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V19a5 5 0 0 1 5-5z"
        stroke={shutter.record}
        strokeWidth={3.6}
        strokeLinejoin="round"
      />
      <Circle cx={24} cy={26.8} r={7.4} stroke={shutter.record} strokeWidth={3.6} />
    </Svg>
  );
}

const S = StyleSheet.create({
  seat: {
    width: SHUTTER_SEAT,
    height: SHUTTER_SEAT,
    borderRadius: SHUTTER_SEAT / 2,
    backgroundColor: shutter.seat,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: `${shadow.recess}, 0 1px 0 rgba(255, 255, 255, 0.06)`,
  },
  ring: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  disc: {
    // The face sits a little high in its seat, as its extrusion sits below it.
    marginTop: -DEPTH,
  },
  discDisabled: {
    opacity: 0.45,
  },
  dot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: shutter.record,
  },
  stop: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: shutter.record,
  },
});
