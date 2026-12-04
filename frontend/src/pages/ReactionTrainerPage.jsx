import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  FlaskConical,
  Play,
  Square,
  Zap,
  Gauge,
  TrendingUp,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { coachApi } from '../api/client';
import {
  COURT_TARGETS,
  SIX_DIRECTIONS,
  DIFFICULTY_PRESETS,
  buildCourtMappers,
  distanceMeters,
} from '../utils/courtGeometry';
import { getPoseLandmarker } from '../utils/mediaPipePose';
import { extractGroundAnchor } from '../utils/poseAngles';
import { audioCoach } from '../utils/audioCoach';
import ArCourtViewport from '../components/ArCourtViewport';
import {
  DataSourceBadge,
  TrackingConfidenceBadge,
  SafetyBanner,
} from '../components/TrackingBadge';

const INITIATION_DISPLACEMENT_METERS = 0.22;

export default function ReactionTrainerPage() {
  const {
    activePlayer,
    calibrationCorners,
    settings,
    webXrInfo,
    cameraSecurity,
    setLatestMovementTrack,
  } = useApp();

  const [difficulty, setDifficulty] = useState(
    activePlayer?.preferredDifficulty || settings.defaultDifficulty || 'INTERMEDIATE'
  );
  const [adaptiveDifficulty, setAdaptiveDifficulty] = useState(true);
  const [demoMode, setDemoMode] = useState(true);

  // Camera & MediaPipe
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [trackingConfidence, setTrackingConfidence] = useState(0);
  const mappers = useMemo(() => buildCourtMappers(calibrationCorners), [calibrationCorners]);

  // Reaction session state
  const [running, setRunning] = useState(false);
  const [activeTargetKey, setActiveTargetKey] = useState(null);
  const [targetStatus, setTargetStatus] = useState('IDLE');
  const [playerPos, setPlayerPos] = useState({ x: 3.05, y: 3.45 });
  const [trials, setTrials] = useState([]);
  const [banner, setBanner] = useState('Start a Reaction Drill — wait at Center Base for random virtual targets!');
  const [javaReport, setJavaReport] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState('');

  const sessionRef = useRef({
    active: false,
    startedAt: 0,
    trialIndex: 0,
    totalTrials: 8,
    targetKey: null,
    stimulusAt: 0,
    originPos: { x: 3.05, y: 3.45 },
    initiationAt: null,
    initiationDetected: false,
    trials: [],
    track: [],
    delayTimer: null,
    timeoutTimer: null,
  });

  const preset = DIFFICULTY_PRESETS[difficulty] || DIFFICULTY_PRESETS.INTERMEDIATE;
  const dataSource = demoMode ? 'SIMULATED' : 'CAMERA';

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      clearTimeout(sessionRef.current.delayTimer);
      clearTimeout(sessionRef.current.timeoutTimer);
    };
  }, [stopCamera]);

  // Finish session and send trials to Java ReactionTimeAnalyzer
  const finishAndAnalyze = useCallback(async () => {
    const s = sessionRef.current;
    s.active = false;
    s.targetKey = null;
    clearTimeout(s.delayTimer);
    clearTimeout(s.timeoutTimer);
    setRunning(false);
    setActiveTargetKey(null);
    setTargetStatus('IDLE');

    const trialsToSend = [...s.trials];
    const trackToSend = [...s.track];
    const durationSec = Math.max(1, Math.round((performance.now() - s.startedAt) / 1000));

    if (trackToSend.length > 0) setLatestMovementTrack(trackToSend);
    if (trialsToSend.length === 0) {
      setBanner('Stopped before any reaction trials finished.');
      return;
    }

    setSubmitting(true);
    setApiError('');
    setBanner('Calculating reaction stats in Java ReactionTimeAnalyzer...');

    try {
      const report = await coachApi.analyzeReaction({
        playerId: activePlayer?.id,
        difficulty,
        dataSource,
        durationSeconds: durationSec,
        trials: trialsToSend,
        movementTrack: trackToSend,
        saveSession: true,
      });
      setJavaReport(report);
      if (adaptiveDifficulty && report.recommendedNextDifficulty !== difficulty) {
        setDifficulty(report.recommendedNextDifficulty);
        setBanner(
          `Saved Session #${report.savedSessionId}! Adaptive difficulty adjusted to ${report.recommendedNextDifficulty}.`
        );
      } else {
        setBanner(
          `Saved Session #${report.savedSessionId}! Performance Score: ${report.performanceScore}/100.`
        );
      }
      audioCoach.playSuccess();
    } catch (err) {
      setApiError(err.message);
      setBanner('Error communicating with Java backend.');
    } finally {
      setSubmitting(false);
    }
  }, [activePlayer?.id, adaptiveDifficulty, dataSource, difficulty, setLatestMovementTrack]);

  // Spawn next random virtual target after randomized anticipation delay
  const queueNextTrial = useCallback(() => {
    const s = sessionRef.current;
    if (!s.active) return;

    if (s.trialIndex >= s.totalTrials) {
      finishAndAnalyze();
      return;
    }

    const waitMs =
      preset.minCueDelayMs + Math.random() * (preset.maxCueDelayMs - preset.minCueDelayMs);
    setActiveTargetKey(null);
    setTargetStatus('IDLE');
    setBanner(`Hold ready stance... Target ${s.trialIndex + 1}/${s.totalTrials} incoming`);

    s.delayTimer = setTimeout(() => {
      if (!s.active) return;
      const chosen = SIX_DIRECTIONS[Math.floor(Math.random() * SIX_DIRECTIONS.length)];
      const target = COURT_TARGETS[chosen];

      s.trialIndex += 1;
      s.targetKey = chosen;
      s.stimulusAt = performance.now();
      s.originPos = { ...playerPos };
      s.initiationAt = null;
      s.initiationDetected = false;

      setActiveTargetKey(chosen);
      setTargetStatus('ACTIVE');
      setBanner(`GO! Reach ${target.label.toUpperCase()}!`);
      audioCoach.playCue();

      s.timeoutTimer = setTimeout(() => {
        if (!s.active || s.targetKey !== chosen) return;
        const missed = {
          targetZone: chosen,
          targetX: target.x,
          targetY: target.y,
          reactionTimeMs: s.initiationDetected
            ? Math.round(s.initiationAt - s.stimulusAt)
            : null,
          movementTimeMs: null,
          totalReachTimeMs: preset.timeLimitMs,
          reached: false,
          movementInitiationDetected: s.initiationDetected,
          trackingConfidence: demoMode ? 0.95 : Number(Math.max(0.5, trackingConfidence).toFixed(2)),
        };
        s.trials.push(missed);
        s.targetKey = null;
        setTrials([...s.trials]);
        setTargetStatus('MISS');
        setBanner(`TIMEOUT on ${target.label} (>${preset.timeLimitMs} ms)`);
        audioCoach.playMiss();
        setTimeout(() => queueNextTrial(), 750);
      }, preset.timeLimitMs);
    }, waitMs);
  }, [demoMode, finishAndAnalyze, playerPos, preset.maxCueDelayMs, preset.minCueDelayMs, preset.timeLimitMs, trackingConfidence]);

  // Process position stream: separately detect movement initiation AND target arrival
  const handlePositionUpdate = useCallback(
    (pos, confidence) => {
      const s = sessionRef.current;
      if (!s.active) return;

      const now = performance.now();
      s.track.push({
        x: Number(pos.x.toFixed(2)),
        y: Number(pos.y.toFixed(2)),
        timestampMs: Math.round(now),
        confidence: Number(confidence.toFixed(2)),
      });

      if (!s.targetKey || confidence < 0.45) return;

      // Step 1: Detect separate movement initiation latency when displacement > 0.22m
      if (!s.initiationDetected) {
        const movedFromOrigin = distanceMeters(pos, s.originPos);
        if (movedFromOrigin >= INITIATION_DISPLACEMENT_METERS) {
          const dt = now - s.stimulusAt;
          if (dt >= 85) {
            s.initiationDetected = true;
            s.initiationAt = now;
          }
        }
      }

      // Step 2: Check arrival at virtual target
      const target = COURT_TARGETS[s.targetKey];
      if (distanceMeters(pos, target) <= preset.toleranceMeters) {
        clearTimeout(s.timeoutTimer);
        const totalReachMs = Math.round(now - s.stimulusAt);
        const reactionMs = s.initiationDetected
          ? Math.round(s.initiationAt - s.stimulusAt)
          : null;
        const moveMs = reactionMs !== null ? Math.max(0, totalReachMs - reactionMs) : null;

        const trial = {
          targetZone: s.targetKey,
          targetX: target.x,
          targetY: target.y,
          reactionTimeMs: reactionMs,
          movementTimeMs: moveMs,
          totalReachTimeMs: totalReachMs,
          reached: true,
          movementInitiationDetected: s.initiationDetected,
          trackingConfidence: Number(confidence.toFixed(2)),
        };

        s.trials.push(trial);
        s.targetKey = null;
        setTrials([...s.trials]);
        setTargetStatus('HIT');
        setBanner(
          reactionMs !== null
            ? `HIT ${target.shortLabel}! Initiation: ${reactionMs}ms · Total Reach: ${totalReachMs}ms`
            : `HIT ${target.shortLabel}! Total Reach: ${totalReachMs}ms`
        );
        audioCoach.playSuccess();

        setTimeout(() => {
          if (demoMode) setPlayerPos({ x: 3.05, y: 3.45 });
          queueNextTrial();
        }, 650);
      }
    },
    [demoMode, preset.toleranceMeters, queueNextTrial]
  );

  // Detect pointer-move initiation in Demo Mode so separate reactionTimeMs vs totalReachTimeMs works cleanly!
  const handleDemoPointerMove = () => {
    const s = sessionRef.current;
    if (!demoMode || !s.active || !s.targetKey || s.initiationDetected) return;
    const dt = performance.now() - s.stimulusAt;
    if (dt >= 95) {
      s.initiationDetected = true;
      s.initiationAt = performance.now();
    }
  };

  const handleDemoCourtClick = useCallback(
    (pt) => {
      if (!demoMode) return;
      setPlayerPos(pt);
      setTrackingConfidence(0.95);
      handlePositionUpdate(pt, 0.95);
    },
    [demoMode, handlePositionUpdate]
  );

  const startCamera = async () => {
    setCameraError('');
    if (!cameraSecurity.canUseCamera) {
      setCameraError('Camera access requires HTTPS or localhost.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: settings.facingMode || 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      setDemoMode(false);
      const landmarker = await getPoseLandmarker();

      let lastTime = -1;
      const loop = () => {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || !streamRef.current) return;
        if (video.currentTime !== lastTime) {
          lastTime = video.currentTime;
          try {
            const res = landmarker.detectForVideo(video, performance.now());
            const lms = res?.landmarks?.[0];
            if (lms) {
              const anchor = extractGroundAnchor(lms, settings.confidenceThreshold * 0.85);
              if (anchor) {
                setTrackingConfidence(anchor.confidence);
                const pt = mappers.screenToCourt(anchor.x, anchor.y);
                setPlayerPos(pt);
                handlePositionUpdate(pt, anchor.confidence);
              }
            }
          } catch {
            // ignore transient frame error
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setCameraError(err?.message || 'Camera failed to start.');
    }
  };

  const startDrill = () => {
    setJavaReport(null);
    setApiError('');
    setTrials([]);
    const s = sessionRef.current;
    clearTimeout(s.delayTimer);
    clearTimeout(s.timeoutTimer);
    s.active = true;
    s.startedAt = performance.now();
    s.trialIndex = 0;
    s.totalTrials = 8;
    s.targetKey = null;
    s.trials = [];
    s.track = [{ x: 3.05, y: 3.45, timestampMs: Math.round(performance.now()), confidence: 0.95 }];
    setPlayerPos({ x: 3.05, y: 3.45 });
    setRunning(true);
    queueNextTrial();
  };

  const liveReactionValues = trials
    .filter((t) => t.movementInitiationDetected && t.reactionTimeMs !== null)
    .map((t) => t.reactionTimeMs);
  const liveAvgReaction = liveReactionValues.length
    ? Math.round(liveReactionValues.reduce((a, b) => a + b, 0) / liveReactionValues.length)
    : null;

  return (
    <div className="space-y-5" onPointerMove={handleDemoPointerMove}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Reaction Time Trainer
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Random virtual court targets with separate movement-initiation latency, total reach timing, and adaptive Java difficulty.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DataSourceBadge dataSource={dataSource} />
          <TrackingConfidenceBadge confidence={demoMode ? 0.95 : trackingConfidence} />
        </div>
      </div>

      {settings.showSafetyNotice && <SafetyBanner compact />}

      {/* Controls */}
      <div className="sport-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-700 bg-obsidian-950 p-1">
            <button
              type="button"
              onClick={() => {
                setDemoMode(false);
                if (!cameraActive) startCamera();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                !demoMode ? 'bg-neon-500 text-obsidian-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Live Camera
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setDemoMode(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                demoMode ? 'bg-amber-400 text-obsidian-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Demo Mode
            </button>
          </div>

          <select
            value={difficulty}
            disabled={running}
            onChange={(e) => setDifficulty(e.target.value)}
            className="rounded-xl border border-slate-700 bg-obsidian-850 px-3 py-2 text-xs font-semibold text-slate-100 focus:border-neon-500 focus:outline-none"
          >
            <option value="BEGINNER">Beginner</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="ADVANCED">Advanced</option>
          </select>

          <label className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-obsidian-850 px-3 py-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={adaptiveDifficulty}
              onChange={(e) => setAdaptiveDifficulty(e.target.checked)}
              className="accent-neon-500"
            />
            <TrendingUp className="h-3.5 w-3.5 text-neon-400" />
            Adaptive Difficulty
          </label>

          {!demoMode && (
            <button
              type="button"
              onClick={cameraActive ? stopCamera : startCamera}
              className="btn-secondary text-xs py-2"
            >
              {cameraActive ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
              {cameraActive ? 'Stop Camera' : 'Start Camera'}
            </button>
          )}
        </div>

        <div>
          {!running ? (
            <button type="button" onClick={startDrill} disabled={submitting} className="btn-neon">
              <Play className="h-4 w-4" />
              Start Reaction Drill (8 Targets)
            </button>
          ) : (
            <button type="button" onClick={finishAndAnalyze} className="btn-danger">
              <Square className="h-4 w-4" />
              Finish & Analyze
            </button>
          )}
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {cameraError}
        </div>
      )}

      {/* Viewport + Live Reaction Metrics */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 space-y-3">
          <div
            className={`rounded-xl border px-4 py-3 flex items-center justify-between ${
              targetStatus === 'ACTIVE'
                ? 'border-neon-500 bg-neon-500/15 text-neon-300 shadow-neon'
                : targetStatus === 'MISS'
                ? 'border-rose-500 bg-rose-500/15 text-rose-200'
                : 'border-slate-700 bg-obsidian-900 text-white'
            }`}
          >
            <span className="flex items-center gap-2 font-display text-sm sm:text-base font-bold">
              <Zap className="h-4 w-4 text-neon-400" />
              {banner}
            </span>
            <span className="font-mono text-xs text-slate-400">{trials.length}/8</span>
          </div>

          <ArCourtViewport
            videoRef={videoRef}
            cameraActive={cameraActive}
            demoMode={demoMode}
            activeTargetKey={activeTargetKey}
            targetStatus={targetStatus}
            playerPos={playerPos}
            toleranceMeters={preset.toleranceMeters}
            webXrSupported={webXrInfo.supported}
            onCourtClick={handleDemoCourtClick}
          />

          {demoMode && (
            <div className="sport-card p-3">
              <p className="text-[11px] text-slate-400 mb-2">
                Demo Mode: Click directly on the glowing 3D target (or tap the matching corner button below) as fast as you react!
              </p>
              <div className="grid grid-cols-3 gap-2">
                {SIX_DIRECTIONS.map((dir) => {
                  const t = COURT_TARGETS[dir];
                  const isTarget = activeTargetKey === dir;
                  return (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => handleDemoCourtClick({ x: t.x, y: t.y })}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                        isTarget
                          ? 'border-neon-500 bg-neon-500 text-obsidian-950 shadow-neon-strong animate-pulse'
                          : 'border-slate-700 bg-obsidian-850 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Side Stats & Java Report */}
        <div className="space-y-4">
          <div className="sport-card p-4 space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Gauge className="h-4 w-4 text-neon-500" />
              Real-Time Reaction Metrics
            </h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="metric-pill">
                <p className="text-slate-400">Live Initiation Avg</p>
                <p className="font-mono text-base font-bold text-neon-400 mt-0.5">
                  {liveAvgReaction !== null ? `${liveAvgReaction} ms` : '—'}
                </p>
              </div>
              <div className="metric-pill">
                <p className="text-slate-400">Hits / Trials</p>
                <p className="font-mono text-base font-bold text-white mt-0.5">
                  {trials.filter((t) => t.reached).length} / {trials.length}
                </p>
              </div>
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1.5">
              {trials.length === 0 ? (
                <p className="text-xs text-slate-500 italic">
                  Reaction trials will appear here with both movement initiation time and total reach time.
                </p>
              ) : (
                [...trials].reverse().map((t, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-obsidian-950/70 px-2.5 py-1.5 text-xs"
                  >
                    <span className="flex items-center gap-1.5 font-medium text-slate-200">
                      {t.reached ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-neon-500" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-rose-400" />
                      )}
                      {COURT_TARGETS[t.targetZone]?.shortLabel || t.targetZone}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">
                      {t.movementInitiationDetected && t.reactionTimeMs !== null
                        ? `Init ${t.reactionTimeMs}ms · `
                        : ''}
                      Reach {Math.round(t.totalReachTimeMs)}ms
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {apiError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
              Java API Error: {apiError}
            </div>
          )}

          {javaReport && (
            <div className="sport-card border-neon-500/50 p-4 space-y-3 shadow-neon">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-neon-400 uppercase tracking-wider">
                  Java Reaction Report
                </h2>
                <span className="text-[11px] font-mono text-slate-400">
                  Next: {javaReport.recommendedNextDifficulty}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="metric-pill px-2">
                  <p className="text-[10px] text-slate-400">Avg React</p>
                  <p className="text-sm font-bold text-neon-400">
                    {javaReport.averageReactionTimeMs != null
                      ? `${Math.round(javaReport.averageReactionTimeMs)}ms`
                      : `${Math.round(javaReport.averageTotalReachTimeMs)}ms`}
                  </p>
                </div>
                <div className="metric-pill px-2">
                  <p className="text-[10px] text-slate-400">Fastest</p>
                  <p className="text-sm font-bold text-sky-400">
                    {javaReport.fastestReactionTimeMs != null
                      ? `${Math.round(javaReport.fastestReactionTimeMs)}ms`
                      : `${Math.round(javaReport.fastestTotalReachTimeMs)}ms`}
                  </p>
                </div>
                <div className="metric-pill px-2">
                  <p className="text-[10px] text-slate-400">Slowest</p>
                  <p className="text-sm font-bold text-amber-300">
                    {javaReport.slowestReactionTimeMs != null
                      ? `${Math.round(javaReport.slowestReactionTimeMs)}ms`
                      : `${Math.round(javaReport.slowestTotalReachTimeMs)}ms`}
                  </p>
                </div>
              </div>

              <div className="text-xs text-slate-300 space-y-1">
                <p>
                  Total Reach Avg: <strong className="text-white">{Math.round(javaReport.averageTotalReachTimeMs)} ms</strong> · Hit Rate:{' '}
                  <strong className="text-neon-400">{javaReport.hitRatePct}%</strong>
                </p>
                {javaReport.feedback?.map((f, i) => (
                  <p key={i} className="text-slate-300">• {f}</p>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
