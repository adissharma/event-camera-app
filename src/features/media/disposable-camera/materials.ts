/**
 * Materials for the disposable-camera viewfinder.
 *
 * The camera is drawn as a stylised object, not a photograph of one: solid
 * blocks of colour, one light source above, and depth built from a few simple
 * layers (a darker extrusion under a lighter face, a short shadow beneath).
 * Every control reads its colours and depth from here, so they all share the
 * same lighting, extrusion and material language.
 *
 * The body stays near-black; the brand's purple and pink arrive only as a
 * faint wash of coloured light across it and the small accent under the
 * event name. The shutter is the one saturated object on the camera.
 */

import { MOMENTS_SLIDER_GRADIENT } from '@/design';

export const surface = {
  /** The camera body. */
  body: '#0B0B0C',
  /** Coloured light washing across the body, strongest at the right edge. */
  washPurple: '#8A1E86',
  washPink: '#A01E70',
  /** Recesses: the zoom track, the spinner opening, the counter window. */
  recess: '#060607',
  recessEdge: 'rgba(255, 255, 255, 0.07)',
} as const;

export const control = {
  /** The top face of a raised control. */
  face: '#2A2A2E',
  faceLight: '#36363B',
  /** The extrusion seen below a raised face. */
  extrusion: '#111113',
  glyph: '#FFFFFF',
  glyphMuted: 'rgba(255, 255, 255, 0.55)',
  dot: 'rgba(255, 255, 255, 0.28)',
  /** The face of the zoom wheel's drum. */
  drum: '#141416',
  /** The recess a control sits in. */
  well: '#070708',
} as const;

export const shutter = {
  face: '#F4232D',
  extrusion: '#A3121A',
  seat: '#151517',
  record: '#FFFFFF',
} as const;

export const counter = {
  drum: '#050505',
  numeral: '#FFFFFF',
} as const;

/** The small purple-to-pink accent under the event name. */
export const accent = [MOMENTS_SLIDER_GRADIENT[1], MOMENTS_SLIDER_GRADIENT[2]] as const;

/** Points a raised control stands above the body. */
export const EXTRUSION = 4;

export const shadow = {
  /** The short shadow a raised control casts below itself. */
  cast: '0 3px 4px rgba(0, 0, 0, 0.55)',
  /** A light catching the upper edge of a raised face. */
  faceEdge: 'inset 0 1px 0 rgba(255, 255, 255, 0.13)',
  /** A recess: shadow under its upper lip. */
  recess: 'inset 0 2px 4px rgba(0, 0, 0, 0.85)',
} as const;
