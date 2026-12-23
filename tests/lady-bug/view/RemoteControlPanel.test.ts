import { Vector2 } from "scenerystack/dot";
import type { Node } from "scenerystack/scenery";
import { ArrowNode } from "scenerystack/scenery-phet";
import { describe, expect, it } from "vitest";
import LadyBugConstants from "../../../src/LadyBugConstants.js";
import { LadyBugModel } from "../../../src/lady-bug/model/LadyBugModel.js";
import { RemoteControlPanel } from "../../../src/lady-bug/view/RemoteControlPanel.js";
import { LadyBugPreferencesModel } from "../../../src/preferences/LadyBugPreferencesModel.js";

function findArrow(node: Node): ArrowNode | null {
  if (node instanceof ArrowNode) {
    return node;
  }
  for (const child of node.children) {
    const arrow = findArrow(child);
    if (arrow) {
      return arrow;
    }
  }
  return null;
}

describe("RemoteControlPanel", () => {
  it("keeps the direction of a vector too large for the pad", () => {
    const model = new LadyBugModel(new LadyBugPreferencesModel());
    const arrow = findArrow(new RemoteControlPanel(model));
    if (!arrow) {
      throw new Error("The pad has no arrow");
    }
    const half = LadyBugConstants.REMOTE_PAD_SIZE / 2;

    model.ladybug.setPositionXY(8, -2);
    expect(arrow.tipX).toBeCloseTo(half, 6);
    expect(arrow.tipY).toBeCloseTo(-half / 4, 6);

    // A vector that fits is drawn to scale.
    model.ladybug.setPositionXY(1, 1);
    const tip = new Vector2(arrow.tipX, arrow.tipY);
    expect(tip.x).toBeCloseTo(LadyBugConstants.REMOTE_PAD_SIZE / LadyBugConstants.SCENE_DIAMETER, 6);
    expect(tip.angle).toBeCloseTo(Math.PI / 4, 6);
  });
});
