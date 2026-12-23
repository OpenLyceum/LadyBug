/**
 * LadyBugScreenSummaryContent.ts
 *
 * Accessible screen summary (SceneryStack Interactive Description). Describes the
 * play area and controls, gives an interaction hint, and exposes a LIVE
 * "current details" paragraph derived from the model (the ladybug's position, speed
 * and acceleration, the motion type, and the play/pause state).
 *
 * Follows the OpenLyceum accessibility convention; see the canonical
 * SceneryStackTemplate/SimScreenSummaryContent.ts.
 */

import { DerivedProperty } from "scenerystack/axon";
import { toFixed } from "scenerystack/dot";
import { StringUtils } from "scenerystack/phetcommon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { StringManager } from "../../i18n/StringManager.js";
import type { LadyBugModel } from "../model/LadyBugModel.js";
import { MotionType } from "../model/MotionType.js";

export class LadyBugScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: LadyBugModel) {
    const a11y = StringManager.getInstance().getLadyBugA11yStrings();

    const directions = a11y.directions;
    const motion = StringManager.getInstance().getMotionStrings();

    // Model +y points down the screen, so the position is given in words, not signs.
    const horizontalProperty = new DerivedProperty(
      [model.ladybug.positionProperty, directions.leftStringProperty, directions.rightStringProperty],
      (position, left, right) => (position.x < 0 ? left : right),
    );
    const verticalProperty = new DerivedProperty(
      [model.ladybug.positionProperty, directions.aboveStringProperty, directions.belowStringProperty],
      (position, above, below) => (position.y > 0 ? below : above),
    );
    const motionNameProperty = new DerivedProperty(
      [
        model.motionTypeProperty,
        motion.manualStringProperty,
        motion.linearStringProperty,
        motion.circularStringProperty,
        motion.ellipticalStringProperty,
      ],
      (motionType, manual, linear, circular, elliptical) =>
        ({
          [MotionType.MANUAL]: manual,
          [MotionType.LINEAR]: linear,
          [MotionType.CIRCULAR]: circular,
          [MotionType.ELLIPTICAL]: elliptical,
        })[motionType],
    );

    const currentDetailsProperty = new DerivedProperty(
      [
        a11y.currentDetailsStringProperty,
        a11y.playingLabelStringProperty,
        a11y.pausedLabelStringProperty,
        model.ladybug.positionProperty,
        model.ladybug.velocityProperty,
        model.ladybug.accelerationProperty,
        model.isPlayingProperty,
        horizontalProperty,
        verticalProperty,
        motionNameProperty,
      ],
      (
        template,
        playingLabel,
        pausedLabel,
        position,
        velocity,
        acceleration,
        isPlaying,
        horizontal,
        vertical,
        motionName,
      ) =>
        StringUtils.fillIn(template, {
          x: toFixed(Math.abs(position.x), 1),
          horizontal,
          y: toFixed(Math.abs(position.y), 1),
          vertical,
          speed: toFixed(velocity.magnitude, 1),
          acceleration: toFixed(acceleration.magnitude, 1),
          motion: motionName,
          state: isPlaying ? playingLabel : pausedLabel,
        }),
    );

    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: currentDetailsProperty,
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });
  }
}
