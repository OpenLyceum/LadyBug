/**
 * LadyBugModel.ts
 *
 * The simulation model: drives the ladybug, records its state over time, and plays
 * it back. Ported from the original Ladybug Motion sim (LadybugMotionSimulation +
 * its Simulation base). Backbone change-events become axon Properties/Emitters and
 * the object pools are dropped (axon handles change notification).
 */

import { BooleanProperty, Emitter, EnumerationProperty, NumberProperty, Property } from "scenerystack/axon";
import { Bounds2, Vector2 } from "scenerystack/dot";
import type { TModel } from "scenerystack/joist";
import LadyBugConstants from "../../LadyBugConstants.js";
import type { LadyBugPreferencesModel } from "../../preferences/LadyBugPreferencesModel.js";
import ladyBugQueryParameters from "../../preferences/ladyBugQueryParameters.js";
import { closestIndex } from "./binarySearch.js";
import { CIRCLE_RADIUS_BY_SIZE, CircleSize } from "./CircleSize.js";
import { Ladybug } from "./Ladybug.js";
import { LadybugMover, type MoverContext } from "./LadybugMover.js";
import { LadybugStateRecord } from "./LadybugStateRecord.js";
import { MotionType } from "./MotionType.js";
import { estimateDerivative, type TimeValue } from "./motionMath.js";
import { SamplingMotionModel } from "./SamplingMotionModel.js";
import { TraceMode } from "./TraceMode.js";
import { UpdateMode } from "./UpdateMode.js";

type PenPoint = { x: number; y: number };

export class LadyBugModel implements TModel, MoverContext {
  public readonly ladybug = new Ladybug();

  // Observable state.
  public readonly motionTypeProperty = new Property<MotionType>(MotionType.MANUAL);
  public readonly circleSizeProperty = new Property<CircleSize>(CircleSize.LARGE);
  public readonly updateModeProperty = new Property<UpdateMode>(UpdateMode.POSITION);
  public readonly recordingProperty = new BooleanProperty(true);
  public readonly isPlayingProperty = new BooleanProperty(false);
  public readonly timeProperty = new NumberProperty(0);
  public readonly furthestRecordedTimeProperty = new NumberProperty(0);
  public readonly showPositionProperty = new BooleanProperty(ladyBugQueryParameters.showPosition);
  public readonly showVelocityProperty = new BooleanProperty(ladyBugQueryParameters.showVelocity);
  public readonly showAccelerationProperty = new BooleanProperty(ladyBugQueryParameters.showAcceleration);
  public readonly traceModeProperty = new EnumerationProperty(TraceMode.LINE);

  // Fired when a state record is appended / when history is removed.
  public readonly historyAddedEmitter = new Emitter();
  public readonly historyRemovedEmitter = new Emitter();

  public readonly maxRecordingTime = LadyBugConstants.MAX_RECORDING_TIME;

  // Plain (non-observable) state.
  private readonly mover = new LadybugMover(this);
  private readonly samplingMotionModel = new SamplingMotionModel(
    LadyBugConstants.SAMPLING_HALF_WINDOW,
    LadyBugConstants.SAMPLING_NUM_AVERAGED,
    0,
    0,
  );
  private readonly penPath: PenPoint[] = [];
  private penDown = false;
  private penPoint = new Vector2(0, 0);
  private readonly stateHistory: LadybugStateRecord[] = [];
  private readonly _culledStateHistory: LadybugStateRecord[] = [];

  public get culledStateHistory(): readonly LadybugStateRecord[] {
    return this._culledStateHistory;
  }
  private historyTimes: number[] | null = null;
  private bounds = new Bounds2(
    -LadyBugConstants.SCENE_DIAMETER / 2,
    -LadyBugConstants.SCENE_DIAMETER / 2,
    LadyBugConstants.SCENE_DIAMETER / 2,
    LadyBugConstants.SCENE_DIAMETER / 2,
  );

  private time = 0;
  private timeAccumulator = 0;

  // True once the ladybug has been set from the recording, until recording resumes.
  private restoredFromHistory = false;

  private readonly preferences: LadyBugPreferencesModel;

  public constructor(preferences: LadyBugPreferencesModel) {
    this.preferences = preferences;
    this.applyPreferences();
    this.recordingProperty.lazyLink((recording) => {
      if (!recording) {
        // Rewind to the start so Play doesn't immediately stop because this.time is
        // already at (or past) furthestRecordedTimeProperty.
        this.time = 0;
        this.timeProperty.value = 0;
        this.applyPlaybackState();
      } else if (this.isPlayingProperty.value) {
        // Playback turned into recording without a pause: branch off from here.
        this.clearHistoryAfter(this.time);
      }
    });
    this.isPlayingProperty.lazyLink((isPlaying) => this.pausedChanged(!isPlaying));
    this.updateModeProperty.lazyLink((mode) => {
      if (mode === UpdateMode.POSITION) {
        this.clearSampleHistory();
        this.resetSamplingMotionModel();
      }
    });
    this.motionTypeProperty.lazyLink((type) => {
      this.mover.setMotionType(type);
      this.recordNewMotion();
    });
    // The preferences set the startup vectors, and changing one applies at once.
    // The model and the preferences both live as long as the sim.
    preferences.showPositionProperty.lazyLink((show) => {
      this.showPositionProperty.value = show;
    });
    preferences.showVelocityProperty.lazyLink((show) => {
      this.showVelocityProperty.value = show;
    });
    preferences.showAccelerationProperty.lazyLink((show) => {
      this.showAccelerationProperty.value = show;
    });
    // A new ring size sends the bug back through the "move toward the ring" phase,
    // which samples position, so start that from a clean history.
    this.circleSizeProperty.lazyLink(() => {
      if (this.motionTypeProperty.value === MotionType.CIRCULAR) {
        this.clearSampleHistory();
        this.resetSamplingMotionModel();
        this.recordNewMotion();
      }
    });
  }

  /**
   * Playback only replays the recording, so a motion chosen there would have no effect.
   * Choosing one means the student wants to see it: go back to recording, as dragging the
   * ladybug does. While paused, the old recording stays until Play or Step.
   */
  private recordNewMotion(): void {
    this.recordingProperty.value = true;
  }

  // ── Stepping ────────────────────────────────────────────────────────────────

  public step(dt: number): void {
    if (!this.isPlayingProperty.value) {
      return;
    }
    const fixed = LadyBugConstants.FIXED_DT;
    this.timeAccumulator = Math.min(this.timeAccumulator + dt, fixed * LadyBugConstants.MAX_CATCHUP_STEPS);
    while (this.timeAccumulator >= fixed && this.isPlayingProperty.value) {
      this.timeAccumulator -= fixed;
      this.stepInternal(fixed);
    }
  }

  /** Advance exactly one fixed slice, regardless of play state (the Step button). */
  public stepOnce(): void {
    this.stepInternal(LadyBugConstants.FIXED_DT);
  }

  private stepInternal(deltaTime: number): void {
    // Capture paused edits and the initial pose before advancing either clock or motion.
    if (
      this.recordingProperty.value &&
      (this.stateHistory.length === 0 ||
        !this.isPlayingProperty.value ||
        (this.stateHistory[this.stateHistory.length - 1]?.time ?? 0) > this.time)
    ) {
      // Starting to play already cleared the history. Doing it again here would drop a
      // target set since then, such as a press on the remote pad.
      if (this.stateHistory.length > 0 || !this.isPlayingProperty.value) {
        this.clearHistoryAfter(this.time);
      }
      this.recordState();
    }
    this.time = Math.min(
      this.time + deltaTime,
      this.recordingProperty.value ? this.maxRecordingTime : this.furthestRecordedTimeProperty.value,
    );
    this.timeProperty.value = this.time;

    if (this.recordingProperty.value) {
      this.stepRecording(deltaTime);
    } else {
      this.stepPlayback();
    }
  }

  private stepRecording(deltaTime: number): void {
    this.mover.update(deltaTime);
    this.recordCurrentPenPoint();
    this.trimSampleHistory();
    if (this.mover.isManual()) {
      this.updateManualMovement(deltaTime);
    }
    this.recordState();
    this.furthestRecordedTimeProperty.value = this.time;
    if (this.time >= this.maxRecordingTime) {
      this.pause();
      this.timeAccumulator = 0;
      this.recordingProperty.value = false;
    }
  }

  private stepPlayback(): void {
    this.applyPlaybackState();
    if (this.time >= this.furthestRecordedTimeProperty.value) {
      this.pause();
    }
  }

  private updateManualMovement(deltaTime: number): void {
    if (this.penDown) {
      this.updatePositionMode(deltaTime);
      return;
    }
    switch (this.updateModeProperty.value) {
      case UpdateMode.POSITION:
        this.updatePositionMode(deltaTime);
        break;
      case UpdateMode.VELOCITY:
        this.updateVelocityMode(deltaTime);
        break;
      case UpdateMode.ACCELERATION:
        this.updateAccelerationMode(deltaTime);
        break;
    }
  }

  public updatePositionMode(deltaTime: number): void {
    if (this.penPath.length > 2) {
      this.samplingMotionModel.addPointAndUpdate(this.getLastSamplePoint());
      this.ladybug.setPosition(this.samplingMotionModel.getAverageMid());

      // Convert differences between window averages to cm/s and cm/s²; see LadyBugConstants.
      const vscale = 1 / deltaTime / LadyBugConstants.POSITION_MODE_V_SCALE_FACTOR;
      const ascale = vscale * vscale * LadyBugConstants.POSITION_MODE_A_SCALE_FACTOR;
      this.ladybug.setVelocity(this.samplingMotionModel.getVelocity().timesScalar(vscale));
      this.ladybug.setAcceleration(this.samplingMotionModel.getAcceleration().timesScalar(ascale));
    } else {
      this.ladybug.setVelocityXY(0, 0);
      this.ladybug.setAccelerationXY(0, 0);
    }
    this.pointInDirectionOfMotion();
  }

  private updateVelocityMode(deltaTime: number): void {
    if (this.penPath.length > 0) {
      this.samplingMotionModel.addPointAndUpdate(this.getLastSamplePoint());
    }
    this.ladybug.updatePositionFromVelocity(deltaTime);
    this.ladybug.setAcceleration(this.estimateAcceleration());
    this.pointInDirectionOfMotion();
  }

  private updateAccelerationMode(deltaTime: number): void {
    this.ladybug.updatePositionFromVelocity(deltaTime);
    this.ladybug.updateVelocity(deltaTime);
    this.pointInDirectionOfMotion();
  }

  // ── Sampling (the virtual "pen" that draws where the ladybug should go) ───────

  public initManual(): void {
    this.resetSamplingMotionModel();
    this.clearSampleHistory();
  }

  public startSampling(): void {
    this.penDown = true;
  }

  public stopSampling(): void {
    this.penDown = false;
  }

  public setSamplePoint(point: Vector2): void {
    this.penPoint = new Vector2(point.x, point.y);
  }

  /**
   * Moves the target by a delta. Keyboard drags use this rather than offsetting the
   * ladybug's position, which lags the target and would swallow each small step.
   */
  public translateSamplePoint(delta: Vector2): void {
    this.penPoint = this.penPoint.plus(delta);
  }

  private recordCurrentPenPoint(): void {
    this.penPath.push({ x: this.penPoint.x, y: this.penPoint.y });
  }

  private getLastSamplePoint(): Vector2 {
    const last = this.penPath[this.penPath.length - 1];
    return last ? new Vector2(last.x, last.y) : new Vector2(0, 0);
  }

  private trimSampleHistory(): void {
    while (this.penPath.length > LadyBugConstants.PEN_PATH_MAX) {
      this.penPath.shift();
    }
  }

  public clearSampleHistory(): void {
    this.penPath.length = 0;
    this.penPoint = this.ladybug.position.copy();
  }

  public resetSamplingMotionModel(): void {
    this.samplingMotionModel.reset(this.ladybug.position);
  }

  // ── State history (record / playback) ─────────────────────────────────────────

  private recordState(): void {
    const record = new LadybugStateRecord();
    record.record(this.time, this.ladybug);

    if (!this.stateMatchesPrevious(record)) {
      this._culledStateHistory.push(record);
    }
    this.stateHistory.push(record);
    this.historyTimes = null;
    this.historyAddedEmitter.emit();
  }

  private stateMatchesPrevious(state: LadybugStateRecord): boolean {
    const last = this.stateHistory[this.stateHistory.length - 1];
    return this.stateHistory.length > 1 && last !== undefined && last.position.equals(state.position);
  }

  private applyPlaybackState(): void {
    const record = this.findStateWithClosestTime(this.time);
    if (record) {
      record.apply(this.ladybug);
      this.restoredFromHistory = true;
    }
  }

  private findStateWithClosestTime(time: number): LadybugStateRecord | null {
    // recordState() drops the cache, including for paused Step presses, so rebuild on demand.
    this.historyTimes ??= this.stateHistory.map((state) => state.time);
    const index = closestIndex(this.historyTimes, time);
    return this.stateHistory[index] ?? null;
  }

  private pausedChanged(paused: boolean): void {
    if (paused) {
      return;
    }
    if (this.recordingProperty.value) {
      this.clearHistoryAfter(this.time);
    } else if (this.time > this.furthestRecordedTimeProperty.value - LadyBugConstants.FIXED_DT / 2) {
      // Play at the end of the recording replays it from the start.
      this.setTime(0);
    }
  }

  public clearHistory(): void {
    this.stateHistory.length = 0;
    this._culledStateHistory.length = 0;
    this.historyTimes = null;
    this.clearSampleHistory();
    this.historyRemovedEmitter.emit();
  }

  private clearHistoryAfter(time: number): void {
    const historyIdx = this.stateHistory.findIndex((s) => s.time >= time);
    if (historyIdx !== -1) {
      this.stateHistory.splice(historyIdx);
    }
    const culledIdx = this._culledStateHistory.findIndex((s) => s.time >= time);
    if (culledIdx !== -1) {
      this._culledStateHistory.splice(culledIdx);
    }
    this.historyTimes = null;
    this.furthestRecordedTimeProperty.value = time;

    // The filter, pen target and ellipse phase are not part of a state record. After a
    // seek they still describe the discarded motion, so restart them from the ladybug.
    if (this.restoredFromHistory || (this.penDown && this.mover.isManual())) {
      this.clearSampleHistory();
      this.resetSamplingMotionModel();
    }
    if (this.restoredFromHistory) {
      this.mover.resumeFromLadybugState();
      this.restoredFromHistory = false;
    }
    this.historyRemovedEmitter.emit();
  }

  // ── Public controls ───────────────────────────────────────────────────────────

  public play(): void {
    this.isPlayingProperty.value = true;
  }

  public pause(): void {
    this.isPlayingProperty.value = false;
  }

  public clear(): void {
    const wasPlaying = this.isPlayingProperty.value;
    this.pause();
    this.time = 0;
    this.timeProperty.value = 0;
    this.furthestRecordedTimeProperty.value = 0;
    this.recordingProperty.value = true;
    this.clearHistory();
    this.resetSamplingMotionModel();
    this.timeAccumulator = 0;
    if (wasPlaying) {
      this.play();
    }
  }

  /**
   * Goes back to t = 0 without discarding anything. In record mode this switches
   * to playback (whose listener rewinds), so the recording is kept for replay
   * rather than silently erased; Clear is the only button that erases it.
   */
  public rewind(): void {
    this.pause();
    if (this.recordingProperty.value) {
      this.recordingProperty.value = false;
      return;
    }
    this.time = 0;
    this.timeProperty.value = 0;
    this.applyPlaybackState();
  }

  public setTime(time: number): void {
    this.time = Math.max(0, Math.min(time, this.furthestRecordedTimeProperty.value));
    this.timeProperty.value = this.time;
    this.timeAccumulator = 0;
    this.applyPlaybackState();
  }

  public returnLadybug(): void {
    this.ladybug.setPositionXY(0, 0);
    this.ladybug.setVelocityXY(0, 0);
    this.ladybug.setAccelerationXY(0, 0);
    this.clearSampleHistory();
    this.setSamplePoint(this.ladybug.position);
    this.resetSamplingMotionModel();
  }

  public ladybugOutOfBounds(): boolean {
    return !this.bounds.containsPoint(this.ladybug.position);
  }

  public setBounds(minX: number, minY: number, maxX: number, maxY: number): void {
    this.bounds = new Bounds2(minX, minY, maxX, maxY);
  }

  public getBounds(): Bounds2 {
    return this.bounds;
  }

  public getCircleRadius(): number {
    return CIRCLE_RADIUS_BY_SIZE[this.circleSizeProperty.value];
  }

  // ── Derivative estimation ─────────────────────────────────────────────────────

  public estimateVelocity(): Vector2 {
    return this.estimateDerivativeVector((state) => state.position);
  }

  public estimateAcceleration(): Vector2 {
    return this.estimateDerivativeVector((state) => state.velocity);
  }

  private estimateDerivativeVector(getValue: (state: LadybugStateRecord) => Vector2): Vector2 {
    const size = LadyBugConstants.ESTIMATION_SAMPLE_SIZE;
    const sample = this.stateHistory.slice(Math.max(0, this.stateHistory.length - size));

    if (sample.length < 2) {
      return Vector2.ZERO;
    }

    const xs: TimeValue[] = [];
    const ys: TimeValue[] = [];
    for (const state of sample) {
      const v = getValue(state);
      xs.push({ time: state.time, value: v.x });
      ys.push({ time: state.time, value: v.y });
    }
    return new Vector2(estimateDerivative(xs), estimateDerivative(ys));
  }

  private pointInDirectionOfMotion(): void {
    const velocity = this.estimateVelocity();
    // Only rotate when speed is non-trivial; see LadyBugConstants.MIN_HEADING_VELOCITY.
    if (velocity.magnitude > LadyBugConstants.MIN_HEADING_VELOCITY) {
      this.ladybug.setAngle(velocity.angle);
    }
  }

  // ── Reset ─────────────────────────────────────────────────────────────────────

  /**
   * Applies the simulation preferences (Preferences → Simulation). Called on
   * construction and Reset All so the preference defaults take effect.
   */
  private applyPreferences(): void {
    this.showPositionProperty.value = this.preferences.showPositionProperty.value;
    this.showVelocityProperty.value = this.preferences.showVelocityProperty.value;
    this.showAccelerationProperty.value = this.preferences.showAccelerationProperty.value;
  }

  public reset(): void {
    this.motionTypeProperty.reset();
    this.circleSizeProperty.reset();
    this.updateModeProperty.reset();
    this.recordingProperty.reset();
    this.isPlayingProperty.reset();
    this.timeProperty.reset();
    this.furthestRecordedTimeProperty.reset();
    this.showPositionProperty.reset();
    this.showVelocityProperty.reset();
    this.showAccelerationProperty.reset();
    this.traceModeProperty.reset();
    this.applyPreferences();

    this.time = 0;
    this.timeAccumulator = 0;
    this.clearHistory();
    this.ladybug.reset();
    this.resetSamplingMotionModel();
    this.penPoint = new Vector2(0, 0);
    this.restoredFromHistory = false;
    this.stopSampling();
    this.mover.reset();
  }
}
