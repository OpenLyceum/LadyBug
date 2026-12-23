/**
 * LadybugMover.ts
 *
 * Drives the ladybug along an automated path (Linear / Circular / Elliptical), or
 * does nothing in Manual mode. The magic constants are calibrated for the fixed
 * model timestep (LadyBugConstants.FIXED_DT); see LadyBugConstants.
 *
 * Modeled after edu.colorado.phet.ladybugmotion2d.model.LadybugMotionModel.
 */

import { type Bounds2, roundSymmetric, Vector2 } from "scenerystack/dot";
import LadyBugConstants from "../../LadyBugConstants.js";
import type { Ladybug } from "./Ladybug.js";
import { MotionType } from "./MotionType.js";

/** What the mover needs from the simulation model (decouples it from LadyBugModel). */
export interface MoverContext {
  readonly ladybug: Ladybug;
  getBounds(): Bounds2;
  /** Radius (cm) of the circular preset's ring, centered on the origin. */
  getCircleRadius(): number;
  estimateAcceleration(): Vector2;
  setSamplePoint(point: Vector2): void;
  updatePositionMode(dt: number): void;
  clearSampleHistory(): void;
  resetSamplingMotionModel(): void;
  initManual(): void;
}

export class LadybugMover {
  private motionType: MotionType = MotionType.MANUAL;
  private ellipticalPhase = 0; // radians
  private readonly context: MoverContext;

  public constructor(context: MoverContext) {
    this.context = context;
  }

  public setMotionType(motionType: MotionType): void {
    if (this.motionType !== motionType) {
      this.motionType = motionType;
      this.init();
    }
  }

  public isManual(): boolean {
    return this.motionType === MotionType.MANUAL;
  }

  public reset(): void {
    this.setMotionType(MotionType.MANUAL);
  }

  /**
   * Continues from the ladybug's current state after it was restored from the recording.
   * Linear and Circular read everything from the ladybug; Elliptical also needs its phase,
   * recovered from the position. A bug that is not on the ellipse starts it afresh.
   */
  public resumeFromLadybugState(): void {
    if (this.motionType !== MotionType.ELLIPTICAL) {
      return;
    }
    const cosPhase = this.context.ladybug.position.x / LadyBugConstants.ELLIPSE_A;
    const sinPhase = this.context.ladybug.position.y / LadyBugConstants.ELLIPSE_B;
    const isOnEllipse = Math.abs(Math.hypot(cosPhase, sinPhase) - 1) < LadyBugConstants.ON_ELLIPSE_TOLERANCE;
    this.ellipticalPhase = isOnEllipse ? Math.atan2(sinPhase, cosPhase) : 0;
  }

  private init(): void {
    const { context } = this;
    const ladybug = context.ladybug;
    switch (this.motionType) {
      case MotionType.MANUAL:
        context.initManual();
        break;
      case MotionType.LINEAR:
        ladybug.setVelocity(Vector2.createPolar(LadyBugConstants.LINEAR_SPEED, ladybug.angleProperty.value));
        break;
      case MotionType.CIRCULAR:
        context.clearSampleHistory();
        context.resetSamplingMotionModel();
        break;
      case MotionType.ELLIPTICAL:
        this.ellipticalPhase = 0;
        break;
    }
  }

  public update(dt: number): void {
    switch (this.motionType) {
      case MotionType.MANUAL:
        break;
      case MotionType.LINEAR:
        this.updateLinear(dt);
        break;
      case MotionType.CIRCULAR:
        this.updateCircular(dt);
        break;
      case MotionType.ELLIPTICAL:
        this.updateElliptical(dt);
        break;
    }
  }

  private updateLinear(dt: number): void {
    const { context } = this;
    const ladybug = context.ladybug;
    const speed = LadyBugConstants.LINEAR_SPEED;

    // A stopped bug (e.g. just returned to the origin) has no velocity direction, so
    // relaunch it along its heading.
    const direction = ladybug.velocity.magnitude > 0 ? ladybug.velocity.angle : ladybug.angleProperty.value;
    ladybug.setVelocity(Vector2.createPolar(speed, direction));
    ladybug.updatePositionFromVelocity(dt);

    let x = ladybug.position.x;
    let y = ladybug.position.y;
    let vx = ladybug.velocity.x;
    let vy = ladybug.velocity.y;
    const bounds = context.getBounds();

    // Bounce off the scene edges.
    if (x > bounds.maxX && vx > 0) {
      vx = -Math.abs(vx);
      x = bounds.maxX;
    }
    if (x < bounds.minX && vx < 0) {
      vx = Math.abs(vx);
      x = bounds.minX;
    }
    if (y > bounds.maxY && vy > 0) {
      vy = -Math.abs(vy);
      y = bounds.maxY;
    }
    if (y < bounds.minY && vy < 0) {
      vy = Math.abs(vy);
      y = bounds.minY;
    }

    ladybug.setPositionXY(x, y);
    ladybug.setVelocityXY(vx, vy);
    ladybug.setAcceleration(context.estimateAcceleration());
    ladybug.setAngle(ladybug.velocity.angle);
    context.setSamplePoint(ladybug.position);
  }

  private updateCircular(dt: number): void {
    const { context } = this;
    const ladybug = context.ladybug;
    const position = ladybug.position;
    const distanceFromCenter = position.magnitude;
    const r = context.getCircleRadius();
    const distanceFromRing = Math.abs(distanceFromCenter - r);
    const dx = r - distanceFromCenter;
    const speed = LadyBugConstants.CIRCLE_SPEED;

    if (distanceFromRing > speed + LadyBugConstants.CIRCULAR_RING_TOLERANCE) {
      // Move toward the ring, through the position filter. This must not touch the user's
      // pen-down flag, which would outlive an approach that is abandoned partway.
      const velocity = new Vector2(speed, 0).rotated(position.angle).timesScalar(dx < 0 ? -1 : 1);
      context.setSamplePoint(new Vector2(position.x + velocity.x / dt, position.y + velocity.y / dt));
      context.updatePositionMode(dt);
    } else {
      // We are on the ring; advance around it.
      // Advance clockwise (decreasing angle) by one step; see CIRCULAR_ANGULAR_RATE.
      // Math.ceil here mirrors floor(2π / -|δ|) = -ceil(2π / |δ|), preserving the
      // original step size while making the clockwise direction explicit.
      // The angular rate is fixed, so speed (ωr) and centripetal acceleration (ω²r)
      // both scale with the chosen radius.
      const angle = position.angle;
      const stepsPerRevolution = Math.ceil((2 * Math.PI) / (LadyBugConstants.CIRCULAR_ANGULAR_RATE * dt));
      const newAngle = angle - (2 * Math.PI) / stepsPerRevolution;

      ladybug.setPosition(new Vector2(1, 0).rotated(newAngle).timesScalar(r));

      const velocity = new Vector2(1, 0).rotated(newAngle + Math.PI / 2).timesScalar(((newAngle - angle) / dt) * r);
      ladybug.setVelocity(velocity);
      ladybug.setAngle(velocity.angle);

      ladybug.setAcceleration(new Vector2(1, 0).rotated(newAngle + Math.PI).timesScalar(velocity.magnitude ** 2 / r));

      context.setSamplePoint(ladybug.position);
    }
  }

  private updateElliptical(dt: number): void {
    const ladybug = this.context.ladybug;
    const a = LadyBugConstants.ELLIPSE_A;
    const b = LadyBugConstants.ELLIPSE_B;

    // Advance the parametric angle by 2π / n per step, where n is the total number of
    // steps per revolution.
    const n = Math.max(1, roundSymmetric(LadyBugConstants.ELLIPTICAL_PERIOD / dt));
    const deltaT = (2 * Math.PI) / n;
    this.ellipticalPhase += deltaT;
    const t = this.ellipticalPhase;

    // omega (rad/s) converts parametric derivatives to real-time derivatives via the
    // chain rule: dPos/dt_real = dPos/dt_param × omega, d²Pos/dt_real² = … × omega².
    const omega = deltaT / dt;
    ladybug.setPositionXY(a * Math.cos(t), b * Math.sin(t));
    ladybug.setVelocityXY(-a * Math.sin(t) * omega, b * Math.cos(t) * omega);
    ladybug.setAccelerationXY(-a * Math.cos(t) * omega * omega, -b * Math.sin(t) * omega * omega);
    ladybug.setAngle(ladybug.velocity.angle);
  }
}
