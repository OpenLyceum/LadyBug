# AGENTS.md — Lady Bug

Sim-specific context for AI assistants. General SceneryStack guidance: [OpenLyceum/.github/AGENTS.md](https://github.com/OpenLyceum/.github/blob/main/AGENTS.md).

## Project

SceneryStack port of the PhET *Ladybug Motion 2D* simulation. Single screen: drive a ladybug around a 2D play area by **position, velocity, or acceleration**, or hand control to a **motion preset** (Linear / Circular / Elliptical), and study the resulting kinematics with on-screen position/velocity/acceleration vectors and a motion trace. A flower marks the origin (the position vector's tail). Motion is **recorded** and can be scrubbed/played back.

> **Not Ladybug Revolution.** There is **no rotatable platform** here — only the ladybug's heading (it turns to face its velocity) and the circular-motion preset's path around a Small / Medium / Large ring.

Physics for educators: `doc/model.md`. Architecture: `doc/implementation-notes.md`.

## Key files

| Area | Location |
|---|---|
| Screen | `src/lady-bug/LadyBugScreen.ts` |
| Model | `model/LadyBugModel.ts` (state + record/playback step), `Ladybug.ts`, `LadybugMover.ts` (motion presets), `SamplingMotionModel.ts` (derivative estimation), `LadybugStateRecord.ts`, `LadyBugConstants.ts` |
| Enums | `model/MotionType.ts` (Manual/Linear/Circular/Elliptical), `model/UpdateMode.ts` (position/velocity/acceleration), `model/CircleSize.ts` (Small/Medium/Large → ring radius) |
| Numeric helpers | `model/motionMath.ts`, `model/binarySearch.ts` |
| View | `view/LadyBugScreenView.ts`, `LadybugNode.ts`, `LadybugTraceNode.ts`, `LadybugVectorsNode.ts`, `FlowerNode.ts`, `PlaybackControls.ts`, `SeekBar.ts`, `RemoteControlPanel.ts`, `VectorsControlPanel.ts`, `LadyBugScreenSummaryContent.ts` |
| Colors / strings | `LadyBugColors.ts`, `LadyBugNamespace.ts`, `src/i18n/StringManager.ts` |

## Model

`LadyBugModel` is the single screen model. Two string-union enums drive its behavior: `MotionType` (the automated preset, or `Manual`) and `UpdateMode` (which kinematic quantity the user is dragging in manual mode).

| Property | Type | Meaning |
|---|---|---|
| `motionTypeProperty` | `Property<MotionType>` | Manual / Linear / Circular / Elliptical; `lazyLink` → `mover.setMotionType` |
| `circleSizeProperty` | `Property<CircleSize>` (default Large) | ring of the circular preset; read by `mover` via `getCircleRadius()` |
| `updateModeProperty` | `Property<UpdateMode>` | manual control via position, velocity, or acceleration |
| `recordingProperty` | `BooleanProperty` (default true) | recording vs. playback |
| `isPlayingProperty` | `BooleanProperty` (default false) | play/pause of the step loop |
| `timeProperty` | `NumberProperty` | current time (recording head or playback cursor) |
| `furthestRecordedTimeProperty` | `NumberProperty` | length of the recording (SeekBar extent) |
| `showPositionProperty` / `showVelocityProperty` / `showAccelerationProperty` | `BooleanProperty` | vector overlays (position defaults off; `?showPosition=true` / Preferences) |
| `traceModeProperty` | `Property<TraceMode>` | path-trace style (`"line"`, …) |

### Stepping, record/playback & numerics

- **Fixed timestep accumulator.** `step(dt)` runs whole `FIXED_DT` slices (capped by `MAX_CATCHUP_STEPS`); `stepOnce()` is the Step button.
- Each slice (`stepInternal`) branches on `recordingProperty`: **recording** advances the `mover`, records a pen point + state, trims sample history, and bumps `furthestRecordedTime`; **playback** applies the recorded state at `timeProperty`. Recording auto-stops at `MAX_RECORDING_TIME`.
- **Velocity & acceleration are not integrated — they are differentiated.** `SamplingMotionModel` (ported from PhET's `Motion2DModel`) keeps a rolling history of sampled positions and derives **smoothed** velocity and acceleration via windowed averaging. It is pure numeric code with no observable state; the smoothing window means the vectors lag sharp manual moves slightly (by design).
- The ladybug heading only rotates when speed exceeds `MIN_HEADING_VELOCITY`, so a near-stationary bug doesn't spin from numerical jitter. Circular preset angular speed is the calibrated `CIRCULAR_ANGULAR_RATE`, shared by all three rings (radii 0.7 / 1.4 / 2.1 cm), so speed and centripetal acceleration compare 1 : 2 : 3.

## Accessibility

Follows the shared [OpenLyceum accessibility convention](https://github.com/OpenLyceum/Baton/blob/main/ACCESSIBILITY.md).
`LadyBugScreenView` registers `LadyBugScreenSummaryContent` (live current-details: ladybug
position, speed, acceleration, motion type, play state) via the `screenSummaryContent` super-option, and orders the PDOM
through a wrapper `Node`. A11y strings live under the top-level `a11y` key in each locale JSON,
via `StringManager.getLadyBugA11yStrings()` (nested under `a11y.ladyBug`).

## Compliance carve-outs

None. This sim follows the template, the compliance audit and the skill probes without approved deviations.

## Design decisions

Deliberate departures from fleet conventions, kept here to explain them. No Baton check reads this section; exemptions a check needs stay under Compliance carve-outs.

- **Choosing a motion during playback switches to Record** (decided 2026-12-28), and so does a new ring size while Circular is selected. Playback ignores the motion controls, so the alternative was to disable them there; switching matches what dragging the ladybug or the remote pad already does. The trade-off: the old recording is replaced from the current time on the next Play or Step (at once if playback is running). Until then, choosing Playback again keeps it.
- **Domain clock:** recording/playback uses the model's own `recordingProperty` / `isPlayingProperty` / `timeProperty` instead of composing fleet-standard `TimeModel`.

## Testing

| Path | Purpose |
|---|---|
| `vitest.config.ts` | `happy-dom` environment, `setupFiles`, `execArgv: ["--expose-gc"]` |
| `tests/setup.ts` | Canvas / AudioContext mocks + `init({ name: "…" })` before SceneryStack imports |
| `tests/**/*.test.ts` | Model/physics unit tests — mirror `src/` under `tests/` |
| `tests/memory-leak.test.ts` | WeakRef + `forceGC` dispose regression (fleet pattern) |

Actual specs:

- `tests/lady-bug/model/LadyBugModel.test.ts`, `SamplingMotionModel.test.ts`
- `tests/lady-bug/view/LadyBugScreenSummaryContent.test.ts`, `RemoteControlPanel.test.ts`, `SeekBar.test.ts`
- `tests/browser/remote-control.spec.ts` (`npm run test:browser`)
- `tests/memory-leak.test.ts`

Run `npm test`. CI runs the suite when a `test` script is present.

## Development notes

- Vector display and the manual position/velocity/acceleration modes are the core pedagogical features; keep the velocity/acceleration smoothing intact when touching `SamplingMotionModel`.
