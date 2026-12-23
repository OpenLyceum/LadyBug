import type { TReadOnlyProperty } from "scenerystack/axon";
import type { Node } from "scenerystack/scenery";
import { describe, expect, it } from "vitest";
import { LadyBugModel } from "../../../src/lady-bug/model/LadyBugModel.js";
import { MotionType } from "../../../src/lady-bug/model/MotionType.js";
import { LadyBugScreenSummaryContent } from "../../../src/lady-bug/view/LadyBugScreenSummaryContent.js";
import { LadyBugPreferencesModel } from "../../../src/preferences/LadyBugPreferencesModel.js";

function collectText(node: Node): string {
  const own = [node.innerContent, node.accessibleParagraph].map((content) => {
    const value = content as string | TReadOnlyProperty<string> | null;
    return typeof value === "string" ? value : (value?.value ?? "");
  });
  return [...own, ...node.children.map(collectText)].join(" ");
}

describe("LadyBugScreenSummaryContent", () => {
  it("describes a known state in centimeters, with directions in words", () => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    const summary = new LadyBugScreenSummaryContent(model);
    model.motionTypeProperty.value = MotionType.CIRCULAR;
    // Model +y points down the screen.
    model.ladybug.setPositionXY(-1.2, 0.5);
    model.ladybug.setVelocityXY(0.3, 0.4);
    model.ladybug.setAccelerationXY(0, -0.7);

    const text = collectText(summary);
    expect(text).toContain("1.2 centimeters left of and 0.5 centimeters below the flower");
    expect(text).toContain("moving at 0.5 centimeters per second");
    expect(text).toContain("acceleration of 0.7 centimeters per second squared");
    expect(text).toContain("Selected motion: Circular.");
    expect(text).not.toMatch(/\bmeters/);

    model.ladybug.setPositionXY(1.2, -0.5);
    expect(collectText(summary)).toContain("1.2 centimeters right of and 0.5 centimeters above the flower");
  });
});
