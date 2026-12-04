/**
 * Real-world BWF badminton half-court coordinate system (meters):
 * X: 0.0 (left doubles sideline) -> 6.1 (right doubles sideline), center = 3.05
 * Y: 0.0 (net) -> 6.7 (rear baseline), center base = 3.45
 */
export const COURT_WIDTH_M = 6.1;
export const COURT_LENGTH_M = 6.7;

export const COURT_TARGETS = {
  FRONT_LEFT: { id: 'FRONT_LEFT', label: 'Front-Left Net', shortLabel: 'FL', x: 1.15, y: 1.35 },
  FRONT_RIGHT: { id: 'FRONT_RIGHT', label: 'Front-Right Net', shortLabel: 'FR', x: 4.95, y: 1.35 },
  MID_LEFT: { id: 'MID_LEFT', label: 'Mid-Court Left', shortLabel: 'ML', x: 0.95, y: 3.45 },
  MID_RIGHT: { id: 'MID_RIGHT', label: 'Mid-Court Right', shortLabel: 'MR', x: 5.15, y: 3.45 },
  REAR_LEFT: { id: 'REAR_LEFT', label: 'Rear-Left Corner', shortLabel: 'RL', x: 1.1, y: 5.75 },
  REAR_RIGHT: { id: 'REAR_RIGHT', label: 'Rear-Right Corner', shortLabel: 'RR', x: 5.0, y: 5.75 },
  CENTER_BASE: { id: 'CENTER_BASE', label: 'Center Base', shortLabel: 'BASE', x: 3.05, y: 3.45 },
};

export const SIX_DIRECTIONS = [
  'FRONT_LEFT',
  'FRONT_RIGHT',
  'MID_LEFT',
  'MID_RIGHT',
  'REAR_LEFT',
  'REAR_RIGHT',
];

export const DIFFICULTY_PRESETS = {
  BEGINNER: {
    label: 'Beginner',
    toleranceMeters: 0.85,
    timeLimitMs: 3800,
    minCueDelayMs: 1400,
    maxCueDelayMs: 2400,
    stepsPerDrill: 8,
  },
  INTERMEDIATE: {
    label: 'Intermediate',
    toleranceMeters: 0.65,
    timeLimitMs: 2700,
    minCueDelayMs: 950,
    maxCueDelayMs: 1850,
    stepsPerDrill: 10,
  },
  ADVANCED: {
    label: 'Advanced',
    toleranceMeters: 0.45,
    timeLimitMs: 1900,
    minCueDelayMs: 650,
    maxCueDelayMs: 1400,
    stepsPerDrill: 12,
  },
};

/**
 * Default normalized 4-corner trapezoid representing a typical rear-view camera perspective
 * looking onto a badminton half-court:
 * [0]: Top-Left (Net Left), [1]: Top-Right (Net Right),
 * [2]: Bottom-Right (Rear Right), [3]: Bottom-Left (Rear Left)
 */
export const DEFAULT_CALIBRATION_CORNERS = [
  { x: 0.24, y: 0.24 },
  { x: 0.76, y: 0.24 },
  { x: 0.90, y: 0.88 },
  { x: 0.10, y: 0.88 },
];

/**
 * Solves a 3x3 planar homography mapping 4 source points -> 4 destination points using Gaussian elimination.
 */
export function computeHomography(srcPts, dstPts) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = srcPts[i];
    const { x: u, y: v } = dstPts[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinearSystem(A, b);
  if (!h) {
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }
  return [...h, 1];
}

function solveLinearSystem(matrix, rhs) {
  const n = rhs.length;
  const aug = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) {
        pivotRow = r;
      }
    }
    if (Math.abs(aug[pivotRow][col]) < 1e-10) {
      return null;
    }
    [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];

    const pivot = aug[col][col];
    for (let j = col; j <= n; j++) {
      aug[col][j] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = col; j <= n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row[n]);
}

export function applyHomography(H, x, y) {
  const denom = H[6] * x + H[7] * y + H[8];
  if (Math.abs(denom) < 1e-9) {
    return { x: COURT_WIDTH_M / 2, y: COURT_LENGTH_M / 2 };
  }
  return {
    x: (H[0] * x + H[1] * y + H[2]) / denom,
    y: (H[3] * x + H[4] * y + H[5]) / denom,
  };
}

export function buildCourtMappers(corners = DEFAULT_CALIBRATION_CORNERS) {
  const courtWorldCorners = [
    { x: 0, y: 0 },
    { x: COURT_WIDTH_M, y: 0 },
    { x: COURT_WIDTH_M, y: COURT_LENGTH_M },
    { x: 0, y: COURT_LENGTH_M },
  ];

  const screenToCourtH = computeHomography(corners, courtWorldCorners);
  const courtToScreenH = computeHomography(courtWorldCorners, corners);

  return {
    screenToCourt: (nx, ny) => {
      const pt = applyHomography(screenToCourtH, nx, ny);
      return {
        x: Math.max(0, Math.min(COURT_WIDTH_M, pt.x)),
        y: Math.max(0, Math.min(COURT_LENGTH_M, pt.y)),
      };
    },
    courtToScreen: (cx, cy) => applyHomography(courtToScreenH, cx, cy),
  };
}

export function distanceMeters(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}
