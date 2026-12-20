# Lady Bug — Implementation Notes

The [model](model.md) explains the different meanings of the arrows in each mode.

## Architecture

In `src/lady-bug/model/`, `LadyBugModel` owns the clock, input samples and
recording. `Ladybug` holds the current vectors and heading. `LadybugMover`
drives the presets through the model's `MoverContext` interface. The remote
pad changes `UpdateMode` for manual motion, while `MotionType` selects manual
or a preset. The model reads vector preferences on construction and reset.
Startup values come from `showPosition`, `showVelocity` and `showAcceleration`
in `src/preferences/ladyBugQueryParameters.ts`.

## Key design decisions

- Keep the 1/30 s slices in `src/LadyBugConstants.ts`. The accumulator accepts
  at most five slices of backlog. Both preset phase increments and the
  position filter depend on that cadence. Circular rounds a revolution up
  to a whole number of steps, while Elliptical rounds down.
- The pen holds the last target between input events. `penDown` overrides
  the manual mode. Position waits for more than two pen samples before
  feeding `SamplingMotionModel`. Reset the filter around the current point
  when changing rings or returning to manual control to avoid an artificial
  jump. The approach to a ring uses this filter too.
- `stateHistory` includes pauses in motion. Removing repeated positions
  here would change the slope fits and playback timing. `LadybugTraceNode`
  uses a separate culled history and fades old marks over two seconds.
  Playback caches timestamps for nearest-sample lookup. Recording again
  trims both histories at the cursor and invalidates that cache.

## Layout and accessibility

`LadyBugScreenView` converts the available rectangle back to model bounds
when the window or control column changes. Recompute the return button's
visibility even if the bug has stayed still. `LadybugVectorsNode` draws the
slimmer position arrow last so the opposing acceleration arrow remains
visible during circular motion.

Attach keyboard drag listeners to the focusable remote pad and seek bar.
Pointer handles alone are outside the keyboard focus trail. Left and right
scrub the timeline, with Shift for finer changes.

## Testing

`LadyBugModel.test.ts` checks ring changes and acceleration ratios, the
recording limit, paused edits, reset and playback at the endpoint.
`SamplingMotionModel.test.ts` checks steady motion and filter reset.
`SeekBar.test.ts` checks partial recordings. The browser test
`tests/browser/remote-control.spec.ts` verifies that keyboard input on the
pad starts recording.
