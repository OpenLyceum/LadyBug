import type { Rectangle } from "scenerystack/scenery";
import { describe, expect, it } from "vitest";
import { LadyBugModel } from "../../../src/lady-bug/model/LadyBugModel.js";
import { MotionType } from "../../../src/lady-bug/model/MotionType.js";
import { SeekBar } from "../../../src/lady-bug/view/SeekBar.js";
import { LadyBugPreferencesModel } from "../../../src/preferences/LadyBugPreferencesModel.js";

describe("SeekBar", () => {
  it("puts the handle at the recorded progress endpoint on a partial recording", () => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    model.motionTypeProperty.value = MotionType.LINEAR;
    for (let i = 0; i < 30; i++) {
      model.stepOnce();
    }
    const bar = new SeekBar(model, 200);
    const progress = bar.children[1] as Rectangle;
    const handle = bar.children[2] as Rectangle;
    expect(handle.centerX).toBeCloseTo(progress.rectWidth);
    expect(handle.centerX).toBeLessThan(200);
    model.setTime(model.furthestRecordedTimeProperty.value / 2);
    expect(handle.centerX).toBeCloseTo(progress.rectWidth / 2);
    // The ladybug follows the handle: 0.8 cm/s for half of the 1 s recording.
    expect(model.ladybug.position.x).toBeCloseTo(0.4, 6);
  });

  it("is a slider with a spoken time, disabled while recording", () => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    const bar = new SeekBar(model, 200);
    const attribute = (name: string): unknown =>
      bar.getPDOMAttributes().find((entry) => entry.attribute === name)?.value;
    for (let i = 0; i < 60; i++) {
      model.stepOnce();
    }
    model.setTime(0.5);
    expect(bar.ariaRole).toBe("slider");
    expect(attribute("aria-valuenow")).toBe("0.5");
    expect(attribute("aria-valuemax")).toBe("2.0");
    expect(attribute("aria-valuetext")).toBe("0.5 of 2.0 seconds");
    expect(bar.enabled).toBe(true);
    model.play();
    expect(bar.enabled).toBe(false);
    model.pause();
    expect(bar.enabled).toBe(true);
  });
});
