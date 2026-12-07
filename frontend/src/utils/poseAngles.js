/**
 * Real biomechanical joint angle computations from MediaPipe Pose 33 landmarks.
 * Never fabricates or randomizes missing joints: returns null when visibility < threshold.
 */

export const LANDMARK_INDEX = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_FOOT: 31,
  RIGHT_FOOT: 32,
};

export const POSE_CONNECTIONS = [
  [11, 12],
  [11, 13], [13, 15],
  [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 31],
  [24, 26], [26, 28], [28, 32],
];

export function calculateAngleDeg(a, b, c) {
  if (!a || !b || !c) return null;
  const baX = a.x - b.x;
  const baY = a.y - b.y;
  const bcX = c.x - b.x;
  const bcY = c.y - b.y;
  const magBA = Math.hypot(baX, baY);
  const magBC = Math.hypot(bcX, bcY);
  if (magBA < 1e-6 || magBC < 1e-6) return null;
  const cosTheta = Math.max(-1, Math.min(1, (baX * bcX + baY * bcY) / (magBA * magBC)));
  return Number(((Math.acos(cosTheta) * 180) / Math.PI).toFixed(1));
}

function isConfident(lm, threshold) {
  if (!lm) return false;
  const vis = lm.visibility ?? 1.0;
  return vis >= threshold;
}

/**
 * Extracts real joint angles for the Java PostureAnalyzer from 33 MediaPipe Pose landmarks.
 */
export function extractPostureAngles(landmarks, dominantHand = 'RIGHT', confidenceThreshold = 0.5) {
  if (!landmarks || landmarks.length < 29) {
    return {
      angles: null,
      averageConfidence: 0,
      hasEnoughLandmarks: false,
    };
  }

  const isRight = dominantHand !== 'LEFT';
  const rShoulder = landmarks[isRight ? LANDMARK_INDEX.RIGHT_SHOULDER : LANDMARK_INDEX.LEFT_SHOULDER];
  const rElbow = landmarks[isRight ? LANDMARK_INDEX.RIGHT_ELBOW : LANDMARK_INDEX.LEFT_ELBOW];
  const rWrist = landmarks[isRight ? LANDMARK_INDEX.RIGHT_WRIST : LANDMARK_INDEX.LEFT_WRIST];
  const rHip = landmarks[isRight ? LANDMARK_INDEX.RIGHT_HIP : LANDMARK_INDEX.LEFT_HIP];
  const rKnee = landmarks[isRight ? LANDMARK_INDEX.RIGHT_KNEE : LANDMARK_INDEX.LEFT_KNEE];
  const rAnkle = landmarks[isRight ? LANDMARK_INDEX.RIGHT_ANKLE : LANDMARK_INDEX.LEFT_ANKLE];

  const nrShoulder = landmarks[isRight ? LANDMARK_INDEX.LEFT_SHOULDER : LANDMARK_INDEX.RIGHT_SHOULDER];
  const nrElbow = landmarks[isRight ? LANDMARK_INDEX.LEFT_ELBOW : LANDMARK_INDEX.RIGHT_ELBOW];
  const nrHip = landmarks[isRight ? LANDMARK_INDEX.LEFT_HIP : LANDMARK_INDEX.RIGHT_HIP];
  const nrKnee = landmarks[isRight ? LANDMARK_INDEX.LEFT_KNEE : LANDMARK_INDEX.RIGHT_KNEE];
  const nrAnkle = landmarks[isRight ? LANDMARK_INDEX.LEFT_ANKLE : LANDMARK_INDEX.RIGHT_ANKLE];

  const keyPoints = [rShoulder, rElbow, rWrist, rHip, rKnee, rAnkle, nrShoulder, nrHip, nrKnee, nrAnkle];
  const confidences = keyPoints.map((pt) => (pt?.visibility ?? 0));
  const avgConfidence = Number(
    (confidences.reduce((sum, v) => sum + v, 0) / confidences.length).toFixed(3)
  );

  const elbowAngle =
    isConfident(rShoulder, confidenceThreshold) &&
    isConfident(rElbow, confidenceThreshold) &&
    isConfident(rWrist, confidenceThreshold)
      ? calculateAngleDeg(rShoulder, rElbow, rWrist)
      : null;

  const shoulderElevation =
    isConfident(rHip, confidenceThreshold) &&
    isConfident(rShoulder, confidenceThreshold) &&
    isConfident(rElbow, confidenceThreshold)
      ? calculateAngleDeg(rHip, rShoulder, rElbow)
      : null;

  // Use the more deeply flexed (lead) knee when both are visible
  const domKnee =
    isConfident(rHip, confidenceThreshold) &&
    isConfident(rKnee, confidenceThreshold) &&
    isConfident(rAnkle, confidenceThreshold)
      ? calculateAngleDeg(rHip, rKnee, rAnkle)
      : null;
  const nonDomKnee =
    isConfident(nrHip, confidenceThreshold) &&
    isConfident(nrKnee, confidenceThreshold) &&
    isConfident(nrAnkle, confidenceThreshold)
      ? calculateAngleDeg(nrHip, nrKnee, nrAnkle)
      : null;

  let kneeAngle = null;
  if (domKnee !== null && nonDomKnee !== null) {
    kneeAngle = Math.min(domKnee, nonDomKnee);
  } else {
    kneeAngle = domKnee ?? nonDomKnee;
  }

  // Torso lean angle relative to vertical axis (0° = straight upright)
  let torsoLeanAngle = null;
  if (
    isConfident(rShoulder, confidenceThreshold) &&
    isConfident(nrShoulder, confidenceThreshold) &&
    isConfident(rHip, confidenceThreshold) &&
    isConfident(nrHip, confidenceThreshold)
  ) {
    const midShoulder = { x: (rShoulder.x + nrShoulder.x) / 2, y: (rShoulder.y + nrShoulder.y) / 2 };
    const midHip = { x: (rHip.x + nrHip.x) / 2, y: (rHip.y + nrHip.y) / 2 };
    const dx = Math.abs(midShoulder.x - midHip.x);
    const dy = Math.abs(midHip.y - midShoulder.y);
    if (dy > 1e-5) {
      torsoLeanAngle = Number(((Math.atan2(dx, dy) * 180) / Math.PI).toFixed(1));
    }
  }

  const hipAngle =
    isConfident(rShoulder, confidenceThreshold) &&
    isConfident(rHip, confidenceThreshold) &&
    isConfident(rKnee, confidenceThreshold)
      ? calculateAngleDeg(rShoulder, rHip, rKnee)
      : null;

  const nonRacketArmAngle =
    isConfident(nrHip, confidenceThreshold) &&
    isConfident(nrShoulder, confidenceThreshold) &&
    isConfident(nrElbow, confidenceThreshold)
      ? calculateAngleDeg(nrHip, nrShoulder, nrElbow)
      : null;

  // Ratio of ankle distance to shoulder width
  let stanceWidthRatio = null;
  if (
    isConfident(rShoulder, confidenceThreshold) &&
    isConfident(nrShoulder, confidenceThreshold) &&
    isConfident(rAnkle, confidenceThreshold) &&
    isConfident(nrAnkle, confidenceThreshold)
  ) {
    const shoulderW = Math.hypot(rShoulder.x - nrShoulder.x, rShoulder.y - nrShoulder.y);
    const ankleW = Math.hypot(rAnkle.x - nrAnkle.x, rAnkle.y - nrAnkle.y);
    if (shoulderW > 0.02) {
      stanceWidthRatio = Number((ankleW / shoulderW).toFixed(2));
    }
  }

  const measuredCount = [elbowAngle, shoulderElevation, kneeAngle, torsoLeanAngle, hipAngle]
    .filter((v) => v !== null).length;

  return {
    angles: {
      elbowAngle,
      shoulderElevation,
      kneeAngle,
      torsoLeanAngle,
      hipAngle,
      nonRacketArmAngle,
      stanceWidthRatio,
      averageLandmarkConfidence: avgConfidence,
    },
    averageConfidence: avgConfidence,
    hasEnoughLandmarks: avgConfidence >= confidenceThreshold && measuredCount >= 3,
  };
}

/**
 * Estimates player's normalized foot/ground anchor point in video coordinates (0..1)
 * using midpoint of left & right ankles (fallback to hips if ankles are occluded).
 */
export function extractGroundAnchor(landmarks, minConfidence = 0.45) {
  if (!landmarks || landmarks.length < 29) return null;

  const lAnkle = landmarks[LANDMARK_INDEX.LEFT_ANKLE];
  const rAnkle = landmarks[LANDMARK_INDEX.RIGHT_ANKLE];
  const lHip = landmarks[LANDMARK_INDEX.LEFT_HIP];
  const rHip = landmarks[LANDMARK_INDEX.RIGHT_HIP];

  if (isConfident(lAnkle, minConfidence) && isConfident(rAnkle, minConfidence)) {
    return {
      x: (lAnkle.x + rAnkle.x) / 2,
      y: Math.min(0.99, (lAnkle.y + rAnkle.y) / 2 + 0.02),
      confidence: ((lAnkle.visibility ?? 0.8) + (rAnkle.visibility ?? 0.8)) / 2,
      hipCenter: isConfident(lHip, minConfidence) && isConfident(rHip, minConfidence)
        ? { x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2 }
        : null,
    };
  }

  if (isConfident(lHip, minConfidence) && isConfident(rHip, minConfidence)) {
    const hx = (lHip.x + rHip.x) / 2;
    const hy = (lHip.y + rHip.y) / 2;
    return {
      x: hx,
      y: Math.min(0.98, hy + 0.28),
      confidence: (((lHip.visibility ?? 0.6) + (rHip.visibility ?? 0.6)) / 2) * 0.8,
      hipCenter: { x: hx, y: hy },
    };
  }

  return null;
}

/**
 * Classifies the badminton phase/action in a single video frame using real landmark geometry.
 */
export function classifyBadmintonAction(landmarks, angles, dominantHand = 'RIGHT', wristSpeed = 0) {
  if (!landmarks || !angles) return 'DEFENSIVE_STANCE';
  const isRight = dominantHand !== 'LEFT';
  const rShoulder = landmarks[isRight ? LANDMARK_INDEX.RIGHT_SHOULDER : LANDMARK_INDEX.LEFT_SHOULDER];
  const rWrist = landmarks[isRight ? LANDMARK_INDEX.RIGHT_WRIST : LANDMARK_INDEX.LEFT_WRIST];
  const nose = landmarks[LANDMARK_INDEX.NOSE];

  const wristAboveShoulder = rWrist && rShoulder && rWrist.y < rShoulder.y - 0.04;
  const wristNearOrAboveHead = rWrist && nose && rWrist.y < nose.y + 0.05;

  // Overhead smash / clear preparation or strike
  if (
    wristNearOrAboveHead ||
    (wristAboveShoulder && (angles.shoulderElevation ?? 0) >= 102)
  ) {
    return 'SMASH';
  }

  // Net lunge (deep knee flexion or wide split with lower hip)
  if (
    (angles.kneeAngle !== null && angles.kneeAngle <= 122) ||
    ((angles.hipAngle !== null && angles.hipAngle <= 122) && (angles.stanceWidthRatio ?? 0) >= 1.35)
  ) {
    return 'LUNGE';
  }

  // Service posture (upright knees, controlled low shoulder, minimal fast motion)
  if (
    (angles.kneeAngle !== null && angles.kneeAngle >= 152) &&
    (angles.shoulderElevation !== null && angles.shoulderElevation <= 62) &&
    wristSpeed < 0.08
  ) {
    return 'SERVE';
  }

  return 'DEFENSIVE_STANCE';
}

/**
 * Provides clean simulated pose presets for Demonstration Mode (clearly marked SIMULATED).
 */
export const DEMO_POSTURE_PROFILES = {
  SMASH: {
    good: {
      elbowAngle: 146,
      shoulderElevation: 152,
      kneeAngle: 140,
      torsoLeanAngle: 19,
      hipAngle: 150,
      nonRacketArmAngle: 102,
      stanceWidthRatio: 1.3,
      averageLandmarkConfidence: 0.94,
    },
    needsWork: {
      elbowAngle: 88,
      shoulderElevation: 82,
      kneeAngle: 174,
      torsoLeanAngle: 41,
      hipAngle: 168,
      nonRacketArmAngle: 35,
      stanceWidthRatio: 0.9,
      averageLandmarkConfidence: 0.91,
    },
  },
  SERVE: {
    good: {
      elbowAngle: 118,
      shoulderElevation: 42,
      kneeAngle: 158,
      torsoLeanAngle: 13,
      hipAngle: 162,
      nonRacketArmAngle: 64,
      stanceWidthRatio: 1.15,
      averageLandmarkConfidence: 0.95,
    },
    needsWork: {
      elbowAngle: 168,
      shoulderElevation: 92,
      kneeAngle: 120,
      torsoLeanAngle: 33,
      hipAngle: 138,
      nonRacketArmAngle: 120,
      stanceWidthRatio: 1.85,
      averageLandmarkConfidence: 0.91,
    },
  },
  LUNGE: {
    good: {
      elbowAngle: 148,
      shoulderElevation: 88,
      kneeAngle: 104,
      torsoLeanAngle: 18,
      hipAngle: 112,
      nonRacketArmAngle: 86,
      stanceWidthRatio: 1.7,
      averageLandmarkConfidence: 0.93,
    },
    needsWork: {
      elbowAngle: 92,
      shoulderElevation: 55,
      kneeAngle: 152,
      torsoLeanAngle: 44,
      hipAngle: 160,
      nonRacketArmAngle: 22,
      stanceWidthRatio: 0.95,
      averageLandmarkConfidence: 0.9,
    },
  },
  DEFENSIVE_STANCE: {
    good: {
      elbowAngle: 104,
      shoulderElevation: 48,
      kneeAngle: 130,
      torsoLeanAngle: 22,
      hipAngle: 134,
      nonRacketArmAngle: 62,
      stanceWidthRatio: 1.48,
      averageLandmarkConfidence: 0.94,
    },
    needsWork: {
      elbowAngle: 160,
      shoulderElevation: 12,
      kneeAngle: 172,
      torsoLeanAngle: 4,
      hipAngle: 175,
      nonRacketArmAngle: 18,
      stanceWidthRatio: 0.72,
      averageLandmarkConfidence: 0.9,
    },
  },
};
