/**
 * LadyBugConstants.ts
 *
 * Numeric physics and layout constants, ported from the original Ladybug Motion sim.
 * Colors live in LadyBugColors; user-facing strings live in StringManager.
 */
import LadyBugNamespace from "./LadyBugNamespace.js";

const LadyBugConstants = {
  // The model runs on a fixed internal timestep. The original sim stepped at a fixed
  // ~33 ms (30 fps), and every motion-preset constant plus the velocity/acceleration
  // scaling factors below are calibrated around this dt. Stepping with the real (variable)
  // frame dt would make the tuned motion run at the wrong speed, so we substep instead.
  FIXED_DT: 1 / 30,
  MAX_CATCHUP_STEPS: 5,

  // Smallest scene dimension, in centimeters, used to derive the model-view scale.
  SCENE_DIAMETER: 5,

  // Number of recent samples used to estimate velocity / acceleration derivatives.
  ESTIMATION_SAMPLE_SIZE: 6,

  // Ladybug size, in centimeters.
  LADYBUG_WIDTH: 0.4,
  LADYBUG_LENGTH: 0.6,

  // Speed (cm/s) at or above which the ladybug spreads its wings.
  WING_OPEN_VELOCITY: 2,

  // Motion-preset constants (all calibrated for FIXED_DT).
  LINEAR_SPEED: 0.8, // cm/s
  // Circular-preset ring radii (cm) for the Small / Medium / Large choices. In a 1:2:3
  // ratio so that, at the fixed angular rate, speed (ωr) and centripetal acceleration
  // (ω²r) also compare 1:2:3. Large keeps the whole bug inside SCENE_DIAMETER / 2.
  CIRCLE_RADIUS_SMALL: 0.7,
  CIRCLE_RADIUS_MEDIUM: 1.4,
  CIRCLE_RADIUS_LARGE: 2.1,
  CIRCLE_SPEED: 0.018, // arbitrary tuned value
  ELLIPSE_A: 2, // cm
  ELLIPSE_B: 1.4, // cm

  // Trace opacity fade.
  TRACE_NEW_OPACITY: 1,
  TRACE_OLD_OPACITY: 0.15,
  TRACE_SECONDS_TO_BE_OLD: 2,

  // Recording / playback.
  MAX_RECORDING_TIME: 20, // seconds
  PEN_PATH_MAX: 100, // max retained pen-path samples

  // SamplingMotionModel tuning (halfWindowSize, numPointsAveraged).
  SAMPLING_HALF_WINDOW: 10,
  SAMPLING_NUM_AVERAGED: 5,

  // Remote-control pad: side length of the square drag area, in view pixels.
  REMOTE_PAD_SIZE: 130,

  // ── Manual (position-mode) velocity / acceleration scale factors ─────────────
  //
  // These turn the differences between the sampled window averages into cm/s and cm/s².
  // They follow from the window spacing (SAMPLING_NUM_AVERAGED = 5 steps), so change
  // them together.
  //
  //   vscale = 1 / deltaTime / POSITION_MODE_V_SCALE_FACTOR
  //   ascale = vscale² × POSITION_MODE_A_SCALE_FACTOR
  // The first and last window averages are 10 steps apart.
  POSITION_MODE_V_SCALE_FACTOR: 10,
  // The three window averages are 5 steps apart, so a = (E − 2M + B) / (5h)² = 4 × (E − 2M + B) / (10h)².
  POSITION_MODE_A_SCALE_FACTOR: 4,

  // Minimum speed (cm/s) required to update the ladybug's heading angle.
  // Below this threshold the heading holds steady to prevent jitter when nearly stopped.
  MIN_HEADING_VELOCITY: 1e-6,

  // ── Circular-motion preset ───────────────────────────────────────────────────
  //
  // CIRCULAR_ANGULAR_RATE (rad/s): calibrated angular speed around the ring.
  // Derived from the original Java values:
  //   (π/64) × 1.3 × 30 × 0.7 × 2 × 0.85 × 0.4
  // where 30 is the reference frame rate (fps), π/64 is the base angular step per
  // frame at that rate, and the remaining five factors are empirical tuning constants.
  // The sign is positive; code negates it to produce clockwise (decreasing-angle) motion.
  CIRCULAR_ANGULAR_RATE: (Math.PI / 64) * 1.3 * 30 * 0.7 * 2 * 0.85 * 0.4,

  // Distance tolerance (cm) for deciding whether the ladybug has reached the ring.
  CIRCULAR_RING_TOLERANCE: 1e-6,

  // ── Elliptical-motion preset ─────────────────────────────────────────────────
  //
  // Time (s) for one turn. It must stay below MAX_RECORDING_TIME so that a single
  // recording shows a complete, closed ellipse.
  ELLIPTICAL_PERIOD: 19,

  // Relative distance from the ellipse within which the bug counts as being on it.
  ON_ELLIPSE_TOLERANCE: 1e-6,
} as const;

LadyBugNamespace.register("LadyBugConstants", LadyBugConstants);

export default LadyBugConstants;
