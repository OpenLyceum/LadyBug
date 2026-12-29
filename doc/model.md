# Lady Bug — Model

See the [implementation notes](implementation-notes.md) for the sampling and recording code.

## Overview

On the Lady Bug screen, drag the bug or use the remote pad to control position,
velocity or acceleration. Compare the arrows with the line or dot trace, then
scrub the recording to inspect a turn. The flower marks the fixed origin.
The bug starts there at rest, paused in manual Position mode with a line trace.
Velocity and acceleration are visible by default. Turn on position to see the
arrow from the flower to the bug.

## Quantities and units

Position **r** is measured in centimetres, velocity **v** in cm/s and acceleration
**a** in cm/s². The model advances in steps of h = 1/30 s. The bug's heading
follows its estimated direction of travel in manual mode and holds near rest.

## What the pad controls

- **Position.** Dragging the bug also selects this behavior for the duration
  of the drag. The bug follows a smoothed target. The model averages overlapping
  groups of 21 positions, then groups the resulting 15 averages into three
  means B, M and E in time order. The plotted position is M. The displayed
  estimates are (E − B)/(10h) and (E − 2M + B)/(5h)², because neighbouring
  means are five steps apart. This averaging explains why even position lags
  a sudden reversal.
- **Velocity.** Each step adds h**v** to position. The acceleration arrow
  estimates the slope of the previous velocity samples by a straight-line
  fit over at most six recorded states.
- **Acceleration.** Forward Euler advances position using the **old** velocity,
  then adds h**a** to velocity. From rest, velocity changes one step before
  position does.

## Prescribed paths

**Linear** launches along the current heading at 0.8 cm/s. At a rectangular
play-area edge the normal velocity component reverses. The acceleration
estimate spreads that instantaneous reversal over several samples.

**Circular** first moves toward the chosen ring, then turns clockwise. Small,
Medium and Large (default) have radii 0.7, 1.4 and 2.1 cm. The model rounds
the number of steps per turn up to 207, giving T = 6.9 s on every ring.
Once on the ring, speed is ωr and inward acceleration is ω²r, with ω = 2π/T.
Both magnitudes therefore scale 1 ∶ 2 ∶ 3. Changing rings introduces another
radial transition.

**Elliptical** sets (x, y) = (2 cos φ, 1.4 sin φ) cm. Phase increases by
2π/570 per step, so one turn takes 19 s and fits in a single recording. The model uses the exact derivatives of this path. Speed
varies even though phase advances uniformly, and **a** = −(dφ/dt)²**r**.

## Simplifications and assumptions

Motion is prescribed without a force or mass model. Only Linear reflects
at the edges. The bug can leave the visible area in manual motion.
Recording stops at 20 s and returns to the beginning. Choosing a motion during
playback switches back to Record, and Play then replaces the old recording. Playback uses the
nearest saved state, so scrubbing between samples cannot reveal finer motion.

## References

PhET Interactive Simulations, [Ladybug Motion 2D](https://phet.colorado.edu/en/simulations/ladybug-motion-2d),
the original simulation and source of the position smoothing approach.
