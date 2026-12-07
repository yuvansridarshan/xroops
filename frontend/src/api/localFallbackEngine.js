/**
 * Browser-side fallback analytics & localStorage persistence used ONLY when the app
 * is hosted statically on GitHub Pages without a reachable Java Spring Boot server.
 * Locally (or when a hosted Java API URL is configured), all scoring and SQLite storage
 * runs exclusively on the Java 21 backend.
 */

const LS_PLAYERS = 'xroops_static_players_v1';
const LS_SESSIONS = 'xroops_static_sessions_v1';

const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

function loadPlayers() {
  try {
    const raw = localStorage.getItem(LS_PLAYERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  const initial = [
    {
      id: 1,
      name: 'Default Athlete',
      skillLevel: 'INTERMEDIATE',
      dominantHand: 'RIGHT',
      heightCm: 175.0,
      preferredDifficulty: 'INTERMEDIATE',
      createdAt: new Date().toISOString(),
    },
  ];
  localStorage.setItem(LS_PLAYERS, JSON.stringify(initial));
  return initial;
}

function savePlayers(list) {
  localStorage.setItem(LS_PLAYERS, JSON.stringify(list));
}

function loadSessions() {
  try {
    const raw = localStorage.getItem(LS_SESSIONS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSessions(list) {
  localStorage.setItem(LS_SESSIONS, JSON.stringify(list));
}

function nextId(list) {
  return list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

function appendSession(record) {
  const players = loadPlayers();
  const player = players.find((p) => p.id === record.playerId) || players[0];
  const sessions = loadSessions();
  const saved = {
    ...record,
    id: nextId(sessions),
    playerId: player.id,
    playerName: player.name,
    createdAt: new Date().toISOString(),
  };
  sessions.unshift(saved);
  saveSessions(sessions);
  return saved;
}

const DIFF_CFG = {
  BEGINNER: { tol: 0.85, win: 3800 },
  INTERMEDIATE: { tol: 0.65, win: 2700 },
  ADVANCED: { tol: 0.45, win: 1900 },
};

const ZONE_LABELS = {
  FRONT_LEFT: 'Front-Left Net',
  FRONT_RIGHT: 'Front-Right Net',
  MID_LEFT: 'Mid-Court Left',
  MID_RIGHT: 'Mid-Court Right',
  CENTER_BASE: 'Center Base',
  REAR_LEFT: 'Rear-Left Backhand',
  REAR_RIGHT: 'Rear-Right Forehand',
};

function classifyZone(x, y) {
  if (y < 2.25) return x < 3.05 ? 'FRONT_LEFT' : 'FRONT_RIGHT';
  if (y >= 4.55) return x < 3.05 ? 'REAR_LEFT' : 'REAR_RIGHT';
  if (x >= 1.85 && x <= 4.25) return 'CENTER_BASE';
  return x < 3.05 ? 'MID_LEFT' : 'MID_RIGHT';
}

function analyzeCoverageInternal(req) {
  const cols = 6;
  const rows = 7;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(0));
  const zoneVisits = {
    FRONT_LEFT: 0, FRONT_RIGHT: 0, MID_LEFT: 0, CENTER_BASE: 0, MID_RIGHT: 0, REAR_LEFT: 0, REAR_RIGHT: 0,
  };
  let valid = 0;
  let discarded = 0;
  let totalDist = 0;
  let prev = null;

  for (const p of req.points || []) {
    if (!p || p.confidence < 0.45) {
      discarded++;
      continue;
    }
    const x = clamp(p.x, 0, 6.1);
    const y = clamp(p.y, 0, 6.7);
    valid++;
    if (prev) {
      const d = dist(prev.x, prev.y, x, y);
      if (d <= 3.0) totalDist += d;
    }
    prev = { x, y };
    const c = Math.min(cols - 1, Math.floor((x / 6.1) * cols));
    const r = Math.min(rows - 1, Math.floor((y / 6.7) * rows));
    grid[r][c]++;
    zoneVisits[classifyZone(x, y)]++;
  }

  if (valid === 0) {
    return {
      courtCoveragePct: 0, gridCoveragePct: 0, zoneBalancePct: 0, totalDistanceMeters: 0,
      validPointsCount: 0, discardedLowConfidenceCount: discarded, gridCols: cols, gridRows: rows,
      heatmapCells: [], zoneBreakdown: {}, frequentlyCoveredAreas: [], weakAreas: [],
      suggestions: ['No valid high-confidence court points recorded.'],
      dataSource: req.dataSource || 'CAMERA', savedSessionId: null,
    };
  }

  let visitedCells = 0;
  let maxCount = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] > 0) {
        visitedCells++;
        if (grid[r][c] > maxCount) maxCount = grid[r][c];
      }
    }
  }

  const heatmapCells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      heatmapCells.push({
        col: c, row: r,
        centerX: round2((c + 0.5) * (6.1 / cols)),
        centerY: round2((r + 0.5) * (6.7 / rows)),
        count: grid[r][c],
        intensity: round2(grid[r][c] / maxCount),
      });
    }
  }

  const gridCoveragePct = round2((visitedCells * 100) / (rows * cols));
  let zonesCovered = 0;
  let entropy = 0;
  const zoneBreakdown = {};
  const frequent = [];
  const weak = [];

  Object.entries(zoneVisits).forEach(([id, visits]) => {
    const sharePct = round2((visits * 100) / valid);
    if (visits > 0) {
      zonesCovered++;
      const p = visits / valid;
      entropy -= p * Math.log(p);
    }
    let status = 'BALANCED';
    if (sharePct >= 22) { status = 'FREQUENT'; frequent.push(ZONE_LABELS[id]); }
    else if (sharePct < 7.5) { status = 'WEAK'; weak.push(ZONE_LABELS[id]); }
    zoneBreakdown[id] = { zoneId: id, zoneLabel: ZONE_LABELS[id], visitCount: visits, sharePct, status };
  });

  const zoneBalancePct = round2(clamp(((entropy / Math.log(7)) * 100) * 0.5 + ((zonesCovered * 100) / 7) * 0.5, 0, 100));
  const courtCoveragePct = round2(clamp(Math.min(100, gridCoveragePct * 1.25) * 0.55 + zoneBalancePct * 0.45, 0, 100));

  const suggestions = [];
  if (courtCoveragePct >= 82) suggestions.push(`Strong full-court coverage (${courtCoveragePct}%).`);
  else suggestions.push(`Court coverage is ${courtCoveragePct}%. Expand movement deeper into the corners.`);
  if (weak.length > 0) suggestions.push(`Under-covered zones: ${weak.slice(0, 3).join(', ')}. Add targeted XR footwork drills here.`);

  let savedSessionId = null;
  if (req.saveSession) {
    const saved = appendSession({
      playerId: req.playerId,
      trainingType: 'COURT_COVERAGE',
      difficulty: req.difficulty || 'INTERMEDIATE',
      dataSource: req.dataSource || 'CAMERA',
      durationSeconds: req.durationSeconds || 0,
      courtCoveragePct,
      summaryFeedback: suggestions.join(' '),
      detailsJson: JSON.stringify({ courtCoveragePct, zoneBalancePct, totalDistanceMeters: round2(totalDist), weakAreas: weak }),
    });
    savedSessionId = saved.id;
  }

  return {
    courtCoveragePct, gridCoveragePct, zoneBalancePct,
    totalDistanceMeters: round2(totalDist),
    validPointsCount: valid, discardedLowConfidenceCount: discarded,
    gridCols: cols, gridRows: rows, heatmapCells, zoneBreakdown,
    frequentlyCoveredAreas: frequent, weakAreas: weak, suggestions,
    dataSource: req.dataSource || 'CAMERA', savedSessionId,
  };
}

const POSTURE_RULES = {
  SMASH: [
    { key: 'elbowAngle', label: 'Racket Elbow', min: 115, max: 168, tol: 65, w: 0.28, unit: '°', ok: 'Strong high contact extension.', low: 'Extend your hitting elbow higher above your head.', high: 'Avoid locking your elbow completely.' },
    { key: 'shoulderElevation', label: 'Racket Shoulder', min: 115, max: 172, tol: 65, w: 0.27, unit: '°', ok: 'Great overhead shoulder elevation.', low: 'Raise your racket shoulder higher before contact.', high: 'Keep shoulder elevation controlled.' },
    { key: 'kneeAngle', label: 'Knee Loading', min: 122, max: 165, tol: 50, w: 0.20, unit: '°', ok: 'Balanced knee coil for explosive drive.', low: 'Avoid squatting too deep during preparation.', high: 'Bend your knees slightly to load power.' },
    { key: 'torsoLeanAngle', label: 'Torso Lean', min: 8, max: 32, tol: 35, w: 0.13, unit: '°', ok: 'Controlled core rotation and forward transfer.', low: 'Add slight athletic inclination into the shot.', high: 'Reduce excessive torso tilt for balance.' },
    { key: 'nonRacketArmAngle', label: 'Non-Racket Arm', min: 60, max: 140, tol: 65, w: 0.12, unit: '°', ok: 'Effective counterbalance and aiming.', low: 'Lift your non-racket arm to aim and balance.', high: 'Pull non-racket arm smoothly as you swing.' },
  ],
  SERVE: [
    { key: 'elbowAngle', label: 'Serving Elbow', min: 90, max: 145, tol: 55, w: 0.30, unit: '°', ok: 'Clean compact serving elbow.', low: 'Open your racket elbow slightly.', high: 'Keep serving elbow slightly bent for control.' },
    { key: 'shoulderElevation', label: 'Serving Shoulder', min: 18, max: 65, tol: 45, w: 0.25, unit: '°', ok: 'Legal, relaxed shoulder height.', low: 'Bring racket arm slightly forward for clearance.', high: 'Lower your serving shoulder below service line.' },
    { key: 'kneeAngle', label: 'Knee Stability', min: 145, max: 175, tol: 40, w: 0.20, unit: '°', ok: 'Stable lower body base.', low: 'Straighten your stance slightly.', high: 'Unlock knees slightly for quick split-step.' },
    { key: 'torsoLeanAngle', label: 'Torso Posture', min: 4, max: 22, tol: 28, w: 0.15, unit: '°', ok: 'Balanced forward weight bias.', low: 'Lean chest slightly forward.', high: 'Keep torso upright and steady.' },
    { key: 'stanceWidthRatio', label: 'Stance Width', min: 0.75, max: 1.55, tol: 0.85, w: 0.10, unit: 'x', ok: 'Compact staggered stance.', low: 'Widen your base slightly.', high: 'Narrow feet slightly for quicker first step.' },
  ],
  LUNGE: [
    { key: 'kneeAngle', label: 'Front Knee Flexion', min: 85, max: 122, tol: 45, w: 0.34, unit: '°', ok: 'Safe, strong lunge knee angle.', low: 'Avoid bending knee past toes (<85°).', high: 'Bend front knee deeper into the lunge.' },
    { key: 'torsoLeanAngle', label: 'Torso Alignment', min: 8, max: 28, tol: 32, w: 0.24, unit: '°', ok: 'Upright torso for quick push-back.', low: 'Add slight athletic lean into net reach.', high: 'Keep chest more upright during the lunge.' },
    { key: 'hipAngle', label: 'Hip Depth', min: 85, max: 138, tol: 50, w: 0.18, unit: '°', ok: 'Good hip extension for long stride.', low: 'Lift chest slightly to open hip angle.', high: 'Drop hips lower into the lunge.' },
    { key: 'elbowAngle', label: 'Racket Arm Reach', min: 120, max: 172, tol: 55, w: 0.14, unit: '°', ok: 'Extended racket arm reaching early.', low: 'Extend racket arm further forward.', high: 'Keep slight softness at elbow.' },
    { key: 'nonRacketArmAngle', label: 'Counterbalance Arm', min: 45, max: 130, tol: 65, w: 0.10, unit: '°', ok: 'Rear arm extended for counterbalance.', low: 'Extend non-racket arm behind you for balance.', high: 'Keep rear arm relaxed at shoulder height.' },
  ],
  DEFENSIVE_STANCE: [
    { key: 'kneeAngle', label: 'Ready Knee Bend', min: 115, max: 148, tol: 45, w: 0.32, unit: '°', ok: 'Athletic low center of gravity.', low: 'Rise slightly to stay explosive.', high: 'Bend knees more to lower center of gravity.' },
    { key: 'torsoLeanAngle', label: 'Forward Lean', min: 12, max: 32, tol: 32, w: 0.22, unit: '°', ok: 'Proactive forward weight bias.', low: 'Lean slightly forward onto balls of feet.', high: 'Keep chest up slightly to track steep smashes.' },
    { key: 'elbowAngle', label: 'Racket Ready Elbow', min: 80, max: 128, tol: 50, w: 0.20, unit: '°', ok: 'Compact defensive elbow ready.', low: 'Relax elbow slightly away from torso.', high: 'Bend elbow in front of body for quick defense.' },
    { key: 'shoulderElevation', label: 'Racket Guard Height', min: 25, max: 75, tol: 50, w: 0.14, unit: '°', ok: 'Racket in optimal chest/hip guard zone.', low: 'Bring racket arm up in front of body.', high: 'Lower shoulders slightly for body defense.' },
    { key: 'stanceWidthRatio', label: 'Defensive Base Width', min: 1.1, max: 1.9, tol: 0.85, w: 0.12, unit: 'x', ok: 'Wide stable defensive base.', low: 'Widen stance beyond shoulder width.', high: 'Bring feet slightly closer for faster push-off.' },
  ],
};

export const localFallbackApi = {
  health: async () => ({
    status: 'UP',
    service: 'XR + AI Badminton Smart Coach (Static GitHub Pages Mode)',
    runtime: 'Browser Fallback',
    mode: 'static',
    analyzers: ['FootworkAnalyzer', 'PostureAnalyzer', 'ReactionTimeAnalyzer', 'CourtCoverageAnalyzer'],
    timestamp: new Date().toISOString(),
  }),

  getPlayers: async () => loadPlayers(),

  createPlayer: async (payload) => {
    const list = loadPlayers();
    const created = {
      id: nextId(list),
      name: payload.name.trim(),
      skillLevel: payload.skillLevel || 'INTERMEDIATE',
      dominantHand: payload.dominantHand || 'RIGHT',
      heightCm: Number(payload.heightCm) || 175,
      preferredDifficulty: payload.preferredDifficulty || 'INTERMEDIATE',
      createdAt: new Date().toISOString(),
    };
    list.push(created);
    savePlayers(list);
    return created;
  },

  updatePlayer: async (id, payload) => {
    const list = loadPlayers();
    const idx = list.findIndex((p) => p.id === Number(id));
    if (idx < 0) throw new Error('Player not found');
    list[idx] = { ...list[idx], ...payload };
    savePlayers(list);
    return list[idx];
  },

  deletePlayer: async (id) => {
    const list = loadPlayers();
    if (list.length <= 1) throw new Error('Cannot delete the last remaining player profile.');
    savePlayers(list.filter((p) => p.id !== Number(id)));
    return { deleted: true };
  },

  analyzeFootwork: async (req) => {
    const diff = req.difficulty || 'INTERMEDIATE';
    const { tol, win } = DIFF_CFG[diff] || DIFF_CFG.INTERMEDIATE;
    let valid = 0, hits = 0, skipped = 0;
    const times = [], errs = [], precs = [];
    const byDir = {};

    for (const st of req.steps || []) {
      if (st.trackingConfidence < 0.45) { skipped++; continue; }
      valid++;
      const err = st.actualX != null && st.actualY != null ? dist(st.targetX, st.targetY, st.actualX, st.actualY) : (st.reached ? tol * 0.5 : tol * 1.8);
      const hit = st.reached && err <= tol * 1.15;
      if (hit) hits++;
      times.push(Math.max(0, st.timeToReachMs));
      errs.push(err);
      precs.push(clamp(100 * (1 - err / (tol * 2.5)), 0, 100));
      byDir[st.direction] = byDir[st.direction] || [];
      byDir[st.direction].push({ hit, t: st.timeToReachMs, err });
    }

    const accuracyPct = valid ? round2((hits * 100) / valid) : 0;
    const spatialPrecisionScore = precs.length ? round2(precs.reduce((a, b) => a + b, 0) / precs.length) : 0;
    const avgTime = times.length ? round2(times.reduce((a, b) => a + b, 0) / times.length) : 0;
    const avgErr = errs.length ? round2(errs.reduce((a, b) => a + b, 0) / errs.length) : 0;
    const speedScore = clamp(100 * (1 - Math.max(0, avgTime - win * 0.45) / (win * 1.15)), 0, 100);
    const compositeScore = round2(clamp(accuracyPct * 0.55 + spatialPrecisionScore * 0.25 + speedScore * 0.2, 0, 100));

    let courtCoveragePct = null;
    if (req.movementTrack?.length) {
      const cov = analyzeCoverageInternal({ ...req, points: req.movementTrack, saveSession: false });
      if (cov.validPointsCount > 0) courtCoveragePct = cov.courtCoveragePct;
    }

    const feedback = [
      accuracyPct >= 85
        ? `Excellent footwork accuracy (${accuracyPct}%). Ready for higher speed.`
        : `Footwork accuracy is ${accuracyPct}%. Focus on balanced recovery to center base.`,
    ];

    let savedSessionId = null;
    if (req.saveSession && valid > 0) {
      const saved = appendSession({
        playerId: req.playerId,
        trainingType: 'FOOTWORK',
        difficulty: diff,
        dataSource: req.dataSource || 'CAMERA',
        durationSeconds: req.durationSeconds || 0,
        footworkAccuracy: accuracyPct,
        courtCoveragePct,
        summaryFeedback: feedback.join(' '),
        detailsJson: JSON.stringify({ accuracyPct, compositeScore, totalAttempts: valid, successfulHits: hits }),
      });
      savedSessionId = saved.id;
    }

    return {
      accuracyPct, spatialPrecisionScore, compositeScore,
      totalAttempts: valid, successfulHits: hits, lowConfidenceSkipped: skipped,
      avgTimeToReachMs: avgTime, avgDistanceErrorMeters: avgErr,
      difficulty: diff, dataSource: req.dataSource || 'CAMERA',
      directionBreakdown: {}, courtCoveragePct, feedback, savedSessionId,
    };
  },

  analyzePosture: async (req) => {
    const stance = req.stanceType || 'SMASH';
    const frames = req.frameSamples?.length ? req.frameSamples : (req.angles ? [req.angles] : []);
    const confident = frames.filter((f) => f && f.averageLandmarkConfidence >= 0.5);
    const avgConf = frames.length ? round2(frames.reduce((s, f) => s + (f.averageLandmarkConfidence || 0), 0) / frames.length) : 0;

    if (!confident.length) {
      return {
        stanceType: stance, postureScore: 0, trackingQuality: 'INSUFFICIENT', averageConfidence: avgConf,
        validMeasurement: false, evaluatedJointCount: 0, totalFramesAnalyzed: frames.length,
        dataSource: req.dataSource || 'CAMERA', jointEvaluations: {},
        corrections: ['Full body not clearly detected. Step 2.5–3.5m back from camera with bright lighting.'],
        strengths: [], savedSessionId: null,
      };
    }

    const avgKey = (k) => {
      const vals = confident.map((f) => f[k]).filter((v) => v != null && Number.isFinite(v));
      return vals.length ? round2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    };

    const rules = POSTURE_RULES[stance] || POSTURE_RULES.SMASH;
    const jointEvaluations = {};
    const corrections = [];
    const strengths = [];
    let wSum = 0, wTotal = 0, count = 0;

    for (const r of rules) {
      const val = avgKey(r.key);
      if (val === null) {
        jointEvaluations[r.key] = {
          jointName: r.key, label: r.label, measuredValue: null, idealMin: r.min, idealMax: r.max,
          unit: r.unit, status: 'LOW_CONFIDENCE', score: 0, instruction: `Keep ${r.label.toLowerCase()} in frame.`,
        };
        continue;
      }
      count++;
      const ok = val >= r.min && val <= r.max;
      const dev = val < r.min ? r.min - val : val > r.max ? val - r.max : 0;
      const score = ok ? 100 : round2(clamp(100 - (dev / r.tol) * 100, 15, 92));
      const status = ok ? 'CORRECT' : 'INCORRECT';
      const instruction = ok ? r.ok : val < r.min ? r.low : r.high;
      if (ok) strengths.push(`${r.label}: ${r.ok}`);
      else corrections.push(instruction);
      wSum += score * r.w;
      wTotal += r.w;
      jointEvaluations[r.key] = {
        jointName: r.key, label: r.label, measuredValue: val, idealMin: r.min, idealMax: r.max,
        unit: r.unit, status, score, instruction,
      };
    }

    const postureScore = wTotal > 0 ? round2(clamp(wSum / wTotal, 0, 100)) : 0;
    const validMeasurement = count >= 2;
    if (!corrections.length) corrections.push(`Excellent ${stance.toLowerCase().replace('_', ' ')} form!`);

    let savedSessionId = null;
    if (req.saveSession && validMeasurement) {
      const saved = appendSession({
        playerId: req.playerId,
        trainingType: 'POSTURE',
        difficulty: req.difficulty || 'INTERMEDIATE',
        dataSource: req.dataSource || 'CAMERA',
        durationSeconds: req.durationSeconds || 0,
        postureScore,
        summaryFeedback: corrections.join(' '),
        detailsJson: JSON.stringify({ stanceType: stance, postureScore, jointEvaluations }),
      });
      savedSessionId = saved.id;
    }

    return {
      stanceType: stance, postureScore,
      trackingQuality: count === rules.length && avgConf >= 0.72 ? 'GOOD' : 'PARTIAL',
      averageConfidence: avgConf, validMeasurement, evaluatedJointCount: count,
      totalFramesAnalyzed: frames.length, dataSource: req.dataSource || 'CAMERA',
      jointEvaluations, corrections, strengths, savedSessionId,
    };
  },

  analyzeReaction: async (req) => {
    const curDiff = req.difficulty || 'INTERMEDIATE';
    const valid = (req.trials || []).filter((t) => t && t.trackingConfidence >= 0.45);
    const completed = valid.filter((t) => t.reached && t.totalReachTimeMs > 0);
    const rx = valid.filter((t) => t.movementInitiationDetected && t.reactionTimeMs >= 80).map((t) => t.reactionTimeMs);
    const reach = completed.map((t) => t.totalReachTimeMs);

    const mean = (arr) => (arr.length ? round2(arr.reduce((a, b) => a + b, 0) / arr.length) : null);
    const avgRx = mean(rx);
    const fastRx = rx.length ? round2(Math.min(...rx)) : null;
    const slowRx = rx.length ? round2(Math.max(...rx)) : null;
    const avgReach = mean(reach) || 0;
    const fastReach = reach.length ? round2(Math.min(...reach)) : 0;
    const slowReach = reach.length ? round2(Math.max(...reach)) : 0;
    const hitRatePct = valid.length ? round2((completed.length * 100) / valid.length) : 0;

    let nextDiff = curDiff;
    if (hitRatePct >= 85 && (avgRx != null ? avgRx <= 390 : avgReach <= 1600)) {
      nextDiff = curDiff === 'BEGINNER' ? 'INTERMEDIATE' : 'ADVANCED';
    } else if (hitRatePct < 60) {
      nextDiff = curDiff === 'ADVANCED' ? 'INTERMEDIATE' : 'BEGINNER';
    }

    const reachScore = avgReach > 0 ? clamp(100 - (avgReach - 750) / 22, 10, 100) : 0;
    const rxScore = avgRx != null ? clamp(100 - (avgRx - 200) / 5.5, 10, 100) : reachScore;
    const performanceScore = round2(clamp(hitRatePct * 0.4 + rxScore * 0.35 + reachScore * 0.25, 0, 100));
    const feedback = [
      avgRx != null ? `Movement initiation averaged ${Math.round(avgRx)} ms (fastest ${Math.round(fastRx)} ms).` : `Total reach averaged ${Math.round(avgReach)} ms.`,
    ];

    let savedSessionId = null;
    if (req.saveSession && valid.length > 0) {
      const saved = appendSession({
        playerId: req.playerId,
        trainingType: 'REACTION',
        difficulty: curDiff,
        dataSource: req.dataSource || 'CAMERA',
        durationSeconds: req.durationSeconds || 0,
        avgReactionTimeMs: avgRx ?? avgReach,
        fastestReactionTimeMs: fastRx ?? fastReach,
        slowestReactionTimeMs: slowRx ?? slowReach,
        summaryFeedback: feedback.join(' '),
        detailsJson: JSON.stringify({ hitRatePct, avgRx, avgReach, nextDiff }),
      });
      savedSessionId = saved.id;
    }

    return {
      totalTrials: valid.length, completedTrials: completed.length, initiationDetectedCount: rx.length,
      hitRatePct, averageReactionTimeMs: avgRx, fastestReactionTimeMs: fastRx, slowestReactionTimeMs: slowRx,
      reactionConsistencyMs: null, averageTotalReachTimeMs: avgReach, fastestTotalReachTimeMs: fastReach,
      slowestTotalReachTimeMs: slowReach, currentDifficulty: curDiff, recommendedNextDifficulty: nextDiff,
      performanceScore, dataSource: req.dataSource || 'CAMERA', courtCoveragePct: null, feedback, savedSessionId,
    };
  },

  analyzeCoverage: async (req) => analyzeCoverageInternal(req),

  analyzeVideo: async (req) => {
    const title = req.videoTitle?.trim() || 'Uploaded Badminton Gameplay';
    const frames = req.frames || [];
    const totalFrames = frames.length;
    const stanceLabels = {
      SMASH: 'Overhead Smash',
      SERVE: 'Serve',
      LUNGE: 'Net Lunge',
      DEFENSIVE_STANCE: 'Defensive Stance',
    };

    const actionScores = { SMASH: [], SERVE: [], LUNGE: [], DEFENSIVE_STANCE: [] };
    const faultMap = {};
    const strengthCounts = {};
    const postureScores = [];
    const xs = [];
    let validFrames = 0;
    let lowConf = 0;
    let confSum = 0;
    let travel = 0;
    let prevPos = null;

    for (const f of frames) {
      if (!f) continue;
      confSum += f.confidence || 0;
      if ((f.confidence || 0) < 0.48 || !f.angles) {
        lowConf++;
        continue;
      }
      const stance = stanceLabels[f.detectedAction] ? f.detectedAction : 'DEFENSIVE_STANCE';
      const evalRes = await localFallbackApi.analyzePosture({
        playerId: req.playerId,
        stanceType: stance,
        dominantHand: req.dominantHand,
        difficulty: req.difficulty,
        dataSource: req.dataSource,
        durationSeconds: 0,
        angles: f.angles,
        saveSession: false,
      });
      if (!evalRes.validMeasurement) {
        lowConf++;
        continue;
      }
      validFrames++;
      postureScores.push(evalRes.postureScore);
      actionScores[stance].push(evalRes.postureScore);

      if (f.normalizedX != null && f.normalizedY != null) {
        const nx = clamp(f.normalizedX, 0, 1);
        const ny = clamp(f.normalizedY, 0, 1);
        xs.push(nx);
        if (prevPos) {
          const step = dist(prevPos.x, prevPos.y, nx, ny);
          if (step <= 0.45) travel += step;
        }
        prevPos = { x: nx, y: ny };
      }

      Object.values(evalRes.jointEvaluations || {}).forEach((je) => {
        if (je.status === 'INCORRECT' && je.measuredValue != null) {
          const dir = je.measuredValue < je.idealMin ? 'LOW' : 'HIGH';
          const key = `${stance}:${je.jointName}:${dir}`;
          if (!faultMap[key]) {
            faultMap[key] = { stance, jointKey: je.jointName, dir, je, count: 0, sumVal: 0, sumScore: 0, ts: [] };
          }
          const acc = faultMap[key];
          acc.count++;
          acc.sumVal += je.measuredValue;
          acc.sumScore += je.score;
          const rTs = Math.round(f.timestampSec * 10) / 10;
          if (!acc.ts.length || rTs - acc.ts[acc.ts.length - 1] >= 1.2) {
            if (acc.ts.length < 8) acc.ts.push(rTs);
          }
        } else if (je.status === 'CORRECT') {
          const sk = `${stance}:${je.label}`;
          strengthCounts[sk] = (strengthCounts[sk] || 0) + 1;
        }
      });
    }

    const avgConf = totalFrames ? round2(confSum / totalFrames) : 0;
    if (validFrames === 0) {
      return {
        videoTitle: title,
        overallScore: 0,
        playingStyle: 'Insufficient Pose Visibility',
        playingStyleSummary: 'Player body could not be tracked clearly in this video. Record from behind the baseline with clear lighting.',
        totalFramesAnalyzed: totalFrames,
        validFramesCount: 0,
        lowConfidenceFramesCount: lowConf,
        averageConfidence: avgConf,
        postureScore: 0,
        movementActivityScore: 0,
        recoveryBalanceScore: 0,
        actionBreakdown: {},
        mistakes: [],
        strengths: [],
        practicePlan: ['Re-record with full head-to-ankle player visibility and clear lighting.'],
        dataSource: req.dataSource || 'CAMERA',
        savedSessionId: null,
      };
    }

    const postureScore = round2(postureScores.reduce((a, b) => a + b, 0) / postureScores.length);
    const avgStep = xs.length > 1 ? travel / (xs.length - 1) : 0;
    const movementActivityScore = round2(clamp((avgStep / 0.065) * 100, 28, 100));

    let recoveryBalanceScore = 75;
    let leftShare = 0.5;
    let rightShare = 0.5;
    if (xs.length >= 4) {
      const leftC = xs.filter((x) => x < 0.45).length;
      const rightC = xs.filter((x) => x > 0.55).length;
      const centerC = xs.length - leftC - rightC;
      leftShare = leftC / xs.length;
      rightShare = rightC / xs.length;
      const centerShare = centerC / xs.length;
      recoveryBalanceScore = round2(
        clamp(100 - Math.abs(leftShare - rightShare) * 120, 30, 100) * 0.6 +
          (centerShare >= 0.18 ? 95 : clamp(45 + centerShare * 250, 45, 95)) * 0.4
      );
    }

    const actionBreakdown = {};
    Object.entries(actionScores).forEach(([k, arr]) => {
      if (!arr.length) return;
      actionBreakdown[k] = {
        action: k,
        label: stanceLabels[k],
        frameCount: arr.length,
        sharePct: round2((arr.length * 100) / validFrames),
        averageScore: round2(arr.reduce((a, b) => a + b, 0) / arr.length),
      };
    });

    const mistakes = Object.values(faultMap).map((acc, i) => {
      const avgScore = acc.sumScore / acc.count;
      const ratio = acc.count / validFrames;
      const severity = avgScore < 58 || (ratio >= 0.3 && acc.count >= 3) ? 'HIGH' : avgScore < 76 || ratio >= 0.15 || acc.count >= 2 ? 'MEDIUM' : 'LOW';
      const stLabel = stanceLabels[acc.stance];
      const verb = acc.dir === 'LOW' ? 'Too Low' : 'Too High';
      let titleTxt = `${acc.je.label} ${verb} in ${stLabel}`;
      let category = 'Posture Biomechanics';
      let impact = `Deviating outside ${acc.je.idealMin}–${acc.je.idealMax}${acc.je.unit} reduces stroke power and recovery speed.`;
      let drill = `Practice ${stLabel} in AI Posture live mode until ${acc.je.label.toLowerCase()} stays neon green.`;

      if (acc.jointKey === 'elbowAngle' && acc.stance === 'SMASH' && acc.dir === 'LOW') {
        titleTxt = 'Low Smash Contact Point (Bent Hitting Elbow)';
        category = 'Overhead Technique';
        impact = 'Hitting with a cramped elbow flattens your smash trajectory into the net or mid-court.';
        drill = 'Do 20 slow shadow overhead swings reaching full high contact (115–168°) before forearm pronation.';
      } else if (acc.jointKey === 'kneeAngle' && acc.stance === 'DEFENSIVE_STANCE' && acc.dir === 'HIGH') {
        titleTxt = 'Standing Too Upright in Defensive Ready Stance';
        category = 'Defensive Readiness';
        impact = 'Straight legs raise your center of gravity and delay lateral reaction against smashes.';
        drill = 'Hold an athletic 120–145° knee bend on the balls of your feet between every rally shot.';
      } else if (acc.jointKey === 'kneeAngle' && acc.stance === 'LUNGE' && acc.dir === 'HIGH') {
        titleTxt = 'Shallow Net Lunge (Insufficient Knee Bend)';
        category = 'Lunge & Reach';
        impact = 'Staying upright shortens net reach and forces lower-back bending instead of leg drive.';
        drill = 'Run 3×8 heel-first net lunges sinking the lead knee to 95–115° while keeping chest upright.';
      } else if (acc.jointKey === 'torsoLeanAngle' && acc.dir === 'HIGH') {
        titleTxt = `Excessive Torso Lean During ${stLabel}`;
        category = 'Balance & Recovery';
        impact = 'Collapsing forward throws momentum off balance and slows center-base recovery.';
        drill = 'Engage core muscles to stack shoulders over hips during lunges and overhead finishes.';
      }

      return {
        id: `M-${i + 1}`,
        title: titleTxt,
        category,
        severity,
        stance: stLabel,
        occurrenceCount: acc.count,
        timestampsSec: acc.ts,
        measuredSummary: `Avg ${round2(acc.sumVal / acc.count)}${acc.je.unit} across ${acc.count} frame(s)`,
        idealRange: `${acc.je.idealMin}–${acc.je.idealMax}${acc.je.unit}`,
        impactExplanation: impact,
        correctionInstruction: acc.je.instruction,
        recommendedDrill: drill,
      };
    });

    if (xs.length >= 6 && movementActivityScore < 55) {
      mistakes.push({
        id: `M-${mistakes.length + 1}`,
        title: 'Static Footwork / Late Split-Step',
        category: 'Footwork & Mobility',
        severity: 'MEDIUM',
        stance: 'Full Rally',
        occurrenceCount: xs.length,
        timestampsSec: [round2(frames[0].timestampSec || 0)],
        measuredSummary: `Low court displacement (activity ${movementActivityScore}/100)`,
        idealRange: 'Active split-step & push-off between shots',
        impactExplanation: 'Standing flat-footed delays your first step to drop shots and deep clears.',
        correctionInstruction: 'Time a light split-step hop just before opponent contact and stay on the balls of your feet.',
        recommendedDrill: 'Run 3 sets of 10-step Six-Direction XR Footwork drills.',
      });
    }

    const sevRank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    mistakes.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || b.occurrenceCount - a.occurrenceCount);
    const topMistakes = mistakes.slice(0, 8);

    const smashPct = actionBreakdown.SMASH?.sharePct || 0;
    const lungePct = actionBreakdown.LUNGE?.sharePct || 0;
    const defPct = actionBreakdown.DEFENSIVE_STANCE?.sharePct || 0;
    let playingStyle = 'All-Round Rally Player';
    let playingStyleSummary = `Balanced mix of overhead, net, and defensive phases (posture ${postureScore}/100).`;
    if (smashPct >= 34) {
      playingStyle = 'Aggressive Overhead Attacker';
      playingStyleSummary = `Frequent overhead striking (${smashPct}% of frames). Focus on peak contact height and balance.`;
    } else if (lungePct >= 30) {
      playingStyle = 'Net-Control & Lunge Player';
      playingStyleSummary = `Frequent net-approach lunges (${lungePct}%). Keep lead knee aligned and torso upright.`;
    } else if (defPct >= 48) {
      playingStyle = 'Counter-Punching Defender';
      playingStyleSummary = `Strong defensive ready discipline (${defPct}%). Stay low and springy to convert blocks into drives.`;
    }

    const overallScore = round2(clamp(postureScore * 0.62 + movementActivityScore * 0.2 + recoveryBalanceScore * 0.18, 0, 100));
    const strengths = Object.entries(strengthCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([k, cnt]) => {
        const [st, lbl] = k.split(':');
        return `Consistent ${lbl} alignment during ${stanceLabels[st]} (${cnt} strong frames).`;
      });

    const practicePlan = [
      topMistakes[0]
        ? `1. Priority Technical Fix: ${topMistakes[0].recommendedDrill}`
        : '1. Maintain Form Under Speed: Run Advanced XR Footwork drills.',
      topMistakes[1]
        ? `2. Secondary Correction: ${topMistakes[1].recommendedDrill}`
        : '2. Reaction Sharpening: Target <320ms initiation in Reaction Trainer.',
      `3. Consistency Check (${playingStyle}): Review highlighted timestamps and re-upload an updated clip to track gains.`,
    ];

    let savedSessionId = null;
    if (req.saveSession) {
      const saved = appendSession({
        playerId: req.playerId,
        trainingType: 'VIDEO_ANALYSIS',
        difficulty: req.difficulty || 'INTERMEDIATE',
        dataSource: req.dataSource || 'CAMERA',
        durationSeconds: Math.max(1, req.videoDurationSeconds || 10),
        postureScore,
        courtCoveragePct: recoveryBalanceScore,
        summaryFeedback: `${playingStyle} (Overall ${overallScore}/100). ${topMistakes[0] ? `Top fix: ${topMistakes[0].title}` : 'Clean mechanics!'}`,
        detailsJson: JSON.stringify({ videoTitle: title, overallScore, playingStyle, mistakesCount: topMistakes.length }),
      });
      savedSessionId = saved.id;
    }

    return {
      videoTitle: title,
      overallScore,
      playingStyle,
      playingStyleSummary,
      totalFramesAnalyzed: totalFrames,
      validFramesCount: validFrames,
      lowConfidenceFramesCount: lowConf,
      averageConfidence: avgConf,
      postureScore,
      movementActivityScore,
      recoveryBalanceScore,
      actionBreakdown,
      mistakes: topMistakes,
      strengths,
      practicePlan,
      dataSource: req.dataSource || 'CAMERA',
      savedSessionId,
    };
  },

  getSessions: async ({ playerId, trainingType, dataSource } = {}) => {
    return loadSessions().filter((s) => {
      if (playerId && s.playerId !== Number(playerId)) return false;
      if (trainingType && trainingType !== 'ALL' && s.trainingType !== trainingType) return false;
      if (dataSource && dataSource !== 'ALL' && s.dataSource !== dataSource) return false;
      return true;
    });
  },

  deleteSession: async (id) => {
    saveSessions(loadSessions().filter((s) => s.id !== Number(id)));
    return { deleted: true };
  },

  getDashboard: async ({ playerId, dataSource } = {}) => {
    const players = loadPlayers();
    const player = players.find((p) => p.id === Number(playerId)) || players[0];
    const sessions = await localFallbackApi.getSessions({ playerId: player?.id, dataSource });

    const avgOf = (key) => {
      const vals = sessions.map((s) => s[key]).filter((v) => v != null);
      return vals.length ? round2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    };

    const fastestList = sessions.map((s) => s.fastestReactionTimeMs).filter((v) => v != null);
    const chrono = [...sessions].reverse().slice(-25);

    return {
      playerId: player?.id,
      playerName: player?.name || 'All Players',
      dataSourceFilter: dataSource || 'ALL',
      totalSessions: sessions.length,
      cameraSessions: sessions.filter((s) => s.dataSource === 'CAMERA').length,
      simulatedSessions: sessions.filter((s) => s.dataSource === 'SIMULATED').length,
      averageFootworkAccuracy: avgOf('footworkAccuracy'),
      averagePostureScore: avgOf('postureScore'),
      averageReactionTimeMs: avgOf('avgReactionTimeMs'),
      bestReactionTimeMs: fastestList.length ? round2(Math.min(...fastestList)) : null,
      averageCourtCoveragePct: avgOf('courtCoveragePct'),
      totalTrainingDurationSeconds: sessions.reduce((sum, s) => sum + (s.durationSeconds || 0), 0),
      sessionsByType: {},
      improvementTrend: chrono.map((s) => ({
        sessionId: s.id,
        dateLabel: new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        trainingType: s.trainingType,
        dataSource: s.dataSource,
        footworkAccuracy: s.footworkAccuracy,
        postureScore: s.postureScore,
        avgReactionTimeMs: s.avgReactionTimeMs,
        courtCoveragePct: s.courtCoveragePct,
      })),
      recentSessions: sessions.slice(0, 10),
      coachingHighlights:
        sessions.length === 0
          ? ['Running in GitHub Pages Static Mode. Complete any drill to populate charts, or connect your Java 21 backend locally for SQLite JDBC persistence.']
          : ['Analytics running in GitHub Pages browser mode. Run the Java 21 Spring Boot backend locally to persist sessions in SQLite via JDBC.'],
    };
  },
};
