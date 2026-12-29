import { Vector2 } from "scenerystack/dot";
import { describe, expect, it } from "vitest";
import LadyBugConstants from "../../../src/LadyBugConstants.js";
import { CIRCLE_RADIUS_BY_SIZE, CIRCLE_SIZE_VALUES, CircleSize } from "../../../src/lady-bug/model/CircleSize.js";
import { LadyBugModel } from "../../../src/lady-bug/model/LadyBugModel.js";
import { MotionType } from "../../../src/lady-bug/model/MotionType.js";
import { UpdateMode } from "../../../src/lady-bug/model/UpdateMode.js";
import { LadyBugPreferencesModel } from "../../../src/preferences/LadyBugPreferencesModel.js";

describe("LadyBugModel transport", () => {
  it("stops and preserves the full recording at the recording limit", () => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    model.motionTypeProperty.value = MotionType.LINEAR;
    model.play();
    for (let i = 0; i < 610; i++) {
      model.step(LadyBugConstants.FIXED_DT);
    }
    expect(model.isPlayingProperty.value).toBe(false);
    expect(model.recordingProperty.value).toBe(false);
    expect(model.furthestRecordedTimeProperty.value).toBe(model.maxRecordingTime);
    model.setTime(model.maxRecordingTime);
    expect(model.timeProperty.value).toBe(model.maxRecordingTime);
  });

  it("switching to manual position control holds the current position", () => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    model.motionTypeProperty.value = MotionType.LINEAR;
    for (let i = 0; i < 5; i++) {
      model.stepOnce();
    }
    const position = model.ladybug.position.copy();
    model.motionTypeProperty.value = MotionType.MANUAL;
    for (let i = 0; i < 30; i++) {
      model.stepOnce();
    }
    expect(model.ladybug.position.x).toBeCloseTo(position.x);
    expect(model.ladybug.position.y).toBeCloseTo(position.y);
  });

  it("stays at rest after Reset All from a displaced position", () => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    model.ladybug.setPosition(new Vector2(3, 4));
    model.reset();
    for (let i = 0; i < 4; i++) {
      model.stepOnce();
    }
    expect(model.ladybug.position.equals(Vector2.ZERO)).toBe(true);
    expect(model.ladybug.velocity.equals(Vector2.ZERO)).toBe(true);
  });

  it("clamps playback to the last recorded time, including repeated Step presses", () => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    model.motionTypeProperty.value = MotionType.LINEAR;
    for (let i = 0; i < 5; i++) {
      model.stepOnce();
    }
    const end = model.furthestRecordedTimeProperty.value;
    model.recordingProperty.value = false;
    for (let i = 0; i < 10; i++) {
      model.stepOnce();
    }
    expect(model.timeProperty.value).toBe(end);
    model.setTime(end + LadyBugConstants.FIXED_DT);
    expect(model.timeProperty.value).toBe(end);
    model.setTime(-1);
    expect(model.timeProperty.value).toBe(0);
  });
});

describe("LadyBugModel circular motion", () => {
  // Steps the circular preset long enough to reach the ring and settle on it. Two runs
  // stay under MAX_RECORDING_TIME (600 steps), which would otherwise switch to playback.
  const STEPS = 250;
  const runCircular = (size: CircleSize): LadyBugModel => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    model.circleSizeProperty.value = size;
    model.motionTypeProperty.value = MotionType.CIRCULAR;
    for (let i = 0; i < STEPS; i++) {
      model.stepOnce();
    }
    return model;
  };

  it("settles on the ring of the selected size, with acceleration pointing at the origin", () => {
    for (const size of CIRCLE_SIZE_VALUES) {
      const { ladybug } = runCircular(size);
      expect(ladybug.position.magnitude).toBeCloseTo(CIRCLE_RADIUS_BY_SIZE[size], 6);
      // Centripetal: acceleration is antiparallel to position, velocity is perpendicular.
      expect(ladybug.acceleration.normalized().dot(ladybug.position.normalized())).toBeCloseTo(-1, 6);
      expect(ladybug.velocity.dot(ladybug.position)).toBeCloseTo(0, 6);
    }
  });

  it("scales acceleration with radius at the fixed angular rate (small : medium : large = 1 : 2 : 3)", () => {
    const small = runCircular(CircleSize.SMALL).ladybug.acceleration.magnitude;
    const medium = runCircular(CircleSize.MEDIUM).ladybug.acceleration.magnitude;
    const large = runCircular(CircleSize.LARGE).ladybug.acceleration.magnitude;
    expect(medium / small).toBeCloseTo(2, 6);
    expect(large / small).toBeCloseTo(3, 6);
  });

  it("moves to the new ring when the size changes mid-motion, and Reset All restores Large", () => {
    const model = runCircular(CircleSize.LARGE);
    model.circleSizeProperty.value = CircleSize.SMALL;
    for (let i = 0; i < STEPS; i++) {
      model.stepOnce();
    }
    expect(model.ladybug.position.magnitude).toBeCloseTo(LadyBugConstants.CIRCLE_RADIUS_SMALL, 6);
    model.reset();
    expect(model.circleSizeProperty.value).toBe(CircleSize.LARGE);
  });
});

describe("recording start snapshots", () => {
  it.each(["play", "step"])("preserves paused initial edits when starting with %s", (transport) => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    model.motionTypeProperty.value = MotionType.LINEAR;
    model.ladybug.setPositionXY(1, 2);
    if (transport === "play") {
      model.play();
      model.step(LadyBugConstants.FIXED_DT);
    } else {
      model.stepOnce();
    }
    model.rewind();
    expect(model.timeProperty.value).toBe(0);
    expect(model.ladybug.position.equals(new Vector2(1, 2))).toBe(true);
  });

  it("captures a new initial state after Clear and a paused recording branch", () => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    model.motionTypeProperty.value = MotionType.LINEAR;
    for (let i = 0; i < 5; i++) {
      model.stepOnce();
    }
    model.clear();
    const start = model.ladybug.position.copy();
    model.stepOnce();
    model.rewind();
    expect(model.ladybug.position.equals(start)).toBe(true);
    model.recordingProperty.value = true;
    model.ladybug.setPositionXY(2, 3);
    model.stepOnce();
    model.rewind();
    expect(model.ladybug.position.equals(new Vector2(2, 3))).toBe(true);
  });
});

const createModel = (): LadyBugModel => new LadyBugModel(new LadyBugPreferencesModel());
const run = (model: LadyBugModel, steps: number): void => {
  for (let i = 0; i < steps; i++) {
    model.step(LadyBugConstants.FIXED_DT);
  }
};
const stepTimes = (model: LadyBugModel, steps: number): void => {
  for (let i = 0; i < steps; i++) {
    model.stepOnce();
  }
};

describe("leaving an unfinished approach to the ring", () => {
  const abandonApproach = (motionType: MotionType): LadyBugModel => {
    const model = createModel();
    model.motionTypeProperty.value = MotionType.CIRCULAR;
    model.play();
    run(model, 15);
    expect(model.ladybug.position.magnitude).toBeLessThan(LadyBugConstants.CIRCLE_RADIUS_LARGE - 0.1);
    model.motionTypeProperty.value = motionType;
    run(model, 5);
    model.motionTypeProperty.value = MotionType.MANUAL;
    return model;
  };

  it.each([MotionType.MANUAL, MotionType.LINEAR, MotionType.ELLIPTICAL])("keeps velocity control via %s", (via) => {
    const model = abandonApproach(via);
    model.updateModeProperty.value = UpdateMode.VELOCITY;
    model.ladybug.setVelocityXY(0.5, 0);
    const startX = model.ladybug.position.x;
    run(model, 30);
    expect(model.ladybug.velocity.x).toBeCloseTo(0.5, 6);
    expect(model.ladybug.position.x - startX).toBeCloseTo(0.5, 6);
  });

  it("keeps acceleration control", () => {
    const model = abandonApproach(MotionType.MANUAL);
    model.updateModeProperty.value = UpdateMode.ACCELERATION;
    model.ladybug.setVelocityXY(0, 0);
    model.ladybug.setAccelerationXY(0.5, 0);
    run(model, 30);
    expect(model.ladybug.velocity.x).toBeCloseTo(0.5, 6);
  });
});

describe("keyboard dragging", () => {
  it("covers the distance of the accumulated key movement", () => {
    const model = createModel();
    model.startSampling();
    model.play();
    // 60 Hz key callbacks at 1.2 cm/s for 2 s, then time for the filter to catch up.
    for (let i = 0; i < 120; i++) {
      model.translateSamplePoint(new Vector2(0.02, 0));
      model.step(1 / 60);
    }
    expect(model.ladybug.position.x).toBeGreaterThan(1.5);
    model.stopSampling();
    run(model, 40);
    expect(model.ladybug.position.x).toBeCloseTo(2.4, 6);
  });
});

describe("position target", () => {
  it("keeps a target set between Play and the first step", () => {
    const model = createModel();
    model.play();
    model.startSampling();
    model.setSamplePoint(new Vector2(1, 0));
    run(model, 60);
    expect(model.ladybug.position.x).toBeCloseTo(1, 6);
  });
});

describe("seeking", () => {
  it("restores the ladybug in a recording made with Step", () => {
    const model = createModel();
    model.motionTypeProperty.value = MotionType.LINEAR;
    stepTimes(model, 30);
    model.setTime(0.5);
    expect(model.ladybug.position.x).toBeCloseTo(0.4, 6);
  });

  it("resumes position mode from the restored position", () => {
    const model = createModel();
    model.play();
    model.setSamplePoint(new Vector2(2, 0));
    run(model, 60);
    model.pause();
    model.setTime(0.6);
    const x = model.ladybug.position.x;
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(1.9);
    model.play();
    run(model, 20);
    expect(model.ladybug.position.x).toBeCloseTo(x, 6);
  });

  it.each(["pause and Play", "switching to Record during playback"])("resumes the ellipse in phase after %s", (how) => {
    const model = createModel();
    model.motionTypeProperty.value = MotionType.ELLIPTICAL;
    model.play();
    run(model, 300);
    if (how === "pause and Play") {
      model.pause();
      model.setTime(3);
      model.play();
    } else {
      model.recordingProperty.value = false;
      model.setTime(3);
      model.recordingProperty.value = true;
    }
    const position = model.ladybug.position.copy();
    const { velocity } = model.ladybug;
    run(model, 1);
    expect(model.ladybug.position.distance(position)).toBeCloseTo(velocity.magnitude * LadyBugConstants.FIXED_DT, 3);
  });

  it("replays from the start when Play is pressed at the end of a recording", () => {
    const model = createModel();
    model.motionTypeProperty.value = MotionType.LINEAR;
    stepTimes(model, 30);
    model.recordingProperty.value = false;
    model.play();
    run(model, 40);
    expect(model.isPlayingProperty.value).toBe(false);
    expect(model.timeProperty.value).toBeCloseTo(1, 6);
    model.play();
    run(model, 5);
    expect(model.isPlayingProperty.value).toBe(true);
    expect(model.timeProperty.value).toBeCloseTo(5 / 30, 6);
    expect(model.ladybug.position.x).toBeCloseTo((0.8 * 5) / 30, 6);
  });
});

describe("choosing a motion during playback", () => {
  it("records the new motion on the next Play, keeping the old recording until then", () => {
    const model = createModel();
    model.motionTypeProperty.value = MotionType.LINEAR;
    model.play();
    run(model, 610);
    expect(model.recordingProperty.value).toBe(false);

    model.motionTypeProperty.value = MotionType.ELLIPTICAL;
    expect(model.recordingProperty.value).toBe(true);
    expect(model.isPlayingProperty.value).toBe(false);
    expect(model.furthestRecordedTimeProperty.value).toBe(model.maxRecordingTime);

    model.play();
    run(model, 20);
    const { x, y } = model.ladybug.position;
    expect(Math.hypot(x / LadyBugConstants.ELLIPSE_A, y / LadyBugConstants.ELLIPSE_B)).toBeCloseTo(1, 6);
    expect(model.furthestRecordedTimeProperty.value).toBeCloseTo(20 / 30, 6);
  });

  it("branches off at the current time when playback is running", () => {
    const model = createModel();
    model.motionTypeProperty.value = MotionType.LINEAR;
    stepTimes(model, 60);
    model.recordingProperty.value = false;
    model.play();
    run(model, 30);
    model.motionTypeProperty.value = MotionType.CIRCULAR;
    expect(model.recordingProperty.value).toBe(true);
    expect(model.isPlayingProperty.value).toBe(true);
    expect(model.timeProperty.value).toBeCloseTo(1, 6);
    expect(model.furthestRecordedTimeProperty.value).toBeCloseTo(1, 6);
  });

  it("does the same for a new ring size, but only while Circular is selected", () => {
    const model = createModel();
    model.motionTypeProperty.value = MotionType.CIRCULAR;
    stepTimes(model, 30);
    model.recordingProperty.value = false;
    model.circleSizeProperty.value = CircleSize.SMALL;
    expect(model.recordingProperty.value).toBe(true);

    model.motionTypeProperty.value = MotionType.LINEAR;
    model.recordingProperty.value = false;
    model.circleSizeProperty.value = CircleSize.LARGE;
    expect(model.recordingProperty.value).toBe(false);
  });
});

describe("Return Ladybug", () => {
  it("stops an accelerating ladybug at the origin", () => {
    const model = createModel();
    model.updateModeProperty.value = UpdateMode.ACCELERATION;
    model.ladybug.setAccelerationXY(0.5, 0);
    model.play();
    run(model, 120);
    expect(model.ladybugOutOfBounds()).toBe(true);
    model.returnLadybug();
    run(model, 60);
    expect(model.ladybug.position.equals(Vector2.ZERO)).toBe(true);
    expect(model.ladybug.acceleration.equals(Vector2.ZERO)).toBe(true);
  });

  it("relaunches Linear along the current heading", () => {
    const model = createModel();
    model.ladybug.setAngle(1);
    model.motionTypeProperty.value = MotionType.LINEAR;
    stepTimes(model, 5);
    model.returnLadybug();
    stepTimes(model, 5);
    expect(model.ladybug.position.angle).toBeCloseTo(1, 6);
    expect(model.ladybug.velocity.magnitude).toBeCloseTo(LadyBugConstants.LINEAR_SPEED, 6);
  });
});

describe("motion accuracy", () => {
  it("reports the true velocity and acceleration in position mode", () => {
    const model = createModel();
    model.play();
    for (let i = 0; i < 90; i++) {
      const t = i * LadyBugConstants.FIXED_DT;
      model.setSamplePoint(new Vector2(0.5 * t * t, 0.3 * t));
      run(model, 1);
    }
    expect(model.ladybug.acceleration.x).toBeCloseTo(1, 6);
    expect(model.ladybug.acceleration.y).toBeCloseTo(0, 6);
    expect(model.ladybug.velocity.y).toBeCloseTo(0.3, 6);
  });

  it("closes the ellipse within one recording", () => {
    const model = createModel();
    model.motionTypeProperty.value = MotionType.ELLIPTICAL;
    model.play();
    run(model, 610);
    expect(model.recordingProperty.value).toBe(false);
    // The first record is the pose before launch, so measure from the second one.
    const [, first, ...rest] = model.culledStateHistory;
    const closing = rest.slice(-60).map((state) => state.position.distance(first?.position ?? Vector2.ZERO));
    expect(Math.min(...closing)).toBeLessThan(0.02);
  });

  it("bounces Linear off a straight edge", () => {
    const model = createModel();
    model.ladybug.setAngle(0.5);
    model.motionTypeProperty.value = MotionType.LINEAR;
    model.play();
    run(model, 120);
    expect(model.ladybug.velocity.angle).toBeCloseTo(Math.PI - 0.5, 6);
    expect(model.ladybugOutOfBounds()).toBe(false);
  });
});

describe("vector preferences", () => {
  it("apply to the running model at once", () => {
    const preferences = new LadyBugPreferencesModel();
    const model = new LadyBugModel(preferences);
    preferences.showPositionProperty.value = true;
    preferences.showVelocityProperty.value = false;
    preferences.showAccelerationProperty.value = false;
    expect(model.showPositionProperty.value).toBe(true);
    expect(model.showVelocityProperty.value).toBe(false);
    expect(model.showAccelerationProperty.value).toBe(false);
  });
});
