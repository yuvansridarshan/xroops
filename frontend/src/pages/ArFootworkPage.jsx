import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  CameraOff,
  Crosshair,
  Play,
  Square,
  Volume2,
  FlaskConical,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Map as MapIcon,
  Bot,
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
import CalibrationModal from '../components/CalibrationModal';
import {
  DataSourceBadge,
  TrackingConfidenceBadge,
  SafetyBanner,
} from '../components/TrackingBadge';

export default function ArFootworkPage() {
  const {
    activePlayer,
    calibrationCorners,
    updateCalibration,
    settings,
    webXrInfo,
    cameraSecurity,
    setLatestMovementTrack,
  } = useApp();

  const [difficulty, setDifficulty] = useState(
    activePlayer?.preferredDifficulty || settings.defaultDifficulty || 'INTERMEDIATE'
  );
  const [demoMode, setDemoMode] = useState(true);
  const [autoDemoPlayer, setAutoDemoPlayer] = useState(false);

  // Camera + Pose state
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [poseStatus, setPoseStatus] = useState('Idle');
  const [trackingConfidence, setTrackingConfidence] = useState(0);

  // Calibration modal
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const mappers = useMemo(() => buildCourtMappers(calibrationCorners), [calibrationCorners]);

  // Drill runtime state
  const [drillActive, setDrillActive] = useState(false);
  const [activeTargetKey, setActiveTargetKey] = useState(null);
  const [targetStatus, setTargetStatus] = useState('IDLE');
  const [playerPos, setPlayerPos] = useState({ x: 3.05, y: 3.45 });
  const [stepIndex, setStepIndex] = useState(0);
  const [recordedSteps, setRecordedSteps] = useState([]);
  const [liveCueBanner, setLiveCueBanner] = useState('Press Start Drill to begin six-direction footwork training');
  const [submitting, setSubmitting] = useState(false);
  const [javaReport, setJavaReport] = useState(null);
  const [apiError, setApiError] = useState('');

  // Refs for low-latency animation loop & timeouts
  const drillRef = useRef({
    active: false,
    targetKey: null,
    targetShownAt: 0,
    startedAt: 0,
    stepIdx: 0,
    totalSteps: 10,
    steps: [],
    track: [],
    timeoutId: null,
    nextTimerId: null,
    lastTrackSample: 0,
  });

  const preset = DIFFICULTY_PRESETS[difficulty] || DIFFICULTY_PRESETS.INTERMEDIATE;
  const dataSource = demoMode ? 'SIMULATED' : 'CAMERA';

  // Stop camera cleanly on unmount
  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setPoseStatus('Camera stopped');
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      clearTimeout(drillRef.current.timeoutId);
      clearTimeout(drillRef.current.nextTimerId);
    };
  }, [stopCamera]);

  // Start WebRTC Camera + local MediaPipe Pose ground tracker
  const startCamera = async () => {
    setCameraError('');
    if (!cameraSecurity.canUseCamera) {
      setCameraError(
        'Camera access requires HTTPS or localhost. Use Demo Mode or launch Vite with HTTPS for smartphone access.'
      );
      return;
    }

    try {
      setPoseStatus('Requesting camera...');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: settings.facingMode || 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      setDemoMode(false);
      setPoseStatus('Loading MediaPipe Pose...');

      const landmarker = await getPoseLandmarker();
      setPoseStatus('Tracking live pose');

      let lastVideoTime = -1;
      const loop = () => {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || !streamRef.current) return;

        if (video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          try {
            const res = landmarker.detectForVideo(video, performance.now());
            const landmarks = res?.landmarks?.[0];
            if (landmarks) {
              const anchor = extractGroundAnchor(landmarks, settings.confidenceThreshold * 0.85);
              if (anchor) {
                setTrackingConfidence(anchor.confidence);
                const courtPt = mappers.screenToCourt(anchor.x, anchor.y);
                setPlayerPos(courtPt);
                handleLivePositionUpdate(courtPt, anchor.confidence);
              } else {
                setTrackingConfidence(0.2);
              }
            } else {
              setTrackingConfidence(0);
            }
          } catch {
            // Skip dropped frame
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setCameraError(err?.message || 'Camera permission denied or unavailable.');
      setPoseStatus('Camera unavailable');
    }
  };

  // Evaluate whether player has reached the active target zone
  const handleLivePositionUpdate = useCallback(
    (pos, confidence) => {
      const state = drillRef.current;
      if (!state.active) return;

      const now = performance.now();
      if (now - state.lastTrackSample >= 160) {
        state.lastTrackSample = now;
        state.track.push({
          x: Number(pos.x.toFixed(2)),
          y: Number(pos.y.toFixed(2)),
          timestampMs: Math.round(now),
          confidence: Number(confidence.toFixed(2)),
        });
      }

      if (!state.targetKey) return;
      const target = COURT_TARGETS[state.targetKey];
      const dist = distanceMeters(pos, target);

      if (dist <= preset.toleranceMeters && confidence >= 0.45) {
        const elapsed = Math.round(now - state.targetShownAt);
        clearTimeout(state.timeoutId);

        const stepRecord = {
          direction: state.targetKey,
          targetX: target.x,
          targetY: target.y,
          actualX: Number(pos.x.toFixed(2)),
          actualY: Number(pos.y.toFixed(2)),
          reached: true,
          timeToReachMs: elapsed,
          trackingConfidence: Number(confidence.toFixed(2)),
        };

        state.steps.push(stepRecord);
        state.targetKey = null;
        setRecordedSteps([...state.steps]);
        setTargetStatus('HIT');
        setLiveCueBanner(`HIT! ${target.label} reached in ${elapsed} ms`);
        audioCoach.playSuccess();

        scheduleNextStep();
      }
    },
    [preset.toleranceMeters]
  );

  // Finish drill & send real collected steps to Java backend for scoring + SQLite persistence
  const finishDrillAndAnalyze = useCallback(async () => {
    const state = drillRef.current;
    state.active = false;
    state.targetKey = null;
    clearTimeout(state.timeoutId);
    clearTimeout(state.nextTimerId);
    setDrillActive(false);
    setActiveTargetKey(null);
    setTargetStatus('IDLE');

    const stepsToSend = [...state.steps];
    const trackToSend = [...state.track];
    const durationSec = Math.max(1, Math.round((performance.now() - state.startedAt) / 1000));

    if (trackToSend.length > 0) {
      setLatestMovementTrack(trackToSend);
    }

    if (stepsToSend.length === 0) {
      setLiveCueBanner('Drill stopped before any steps were completed.');
      return;
    }

    setSubmitting(true);
    setApiError('');
    setLiveCueBanner('Sending footwork data to Java FootworkAnalyzer...');

    try {
      const report = await coachApi.analyzeFootwork({
        playerId: activePlayer?.id,
        difficulty,
        dataSource,
        durationSeconds: durationSec,
        steps: stepsToSend,
        movementTrack: trackToSend,
        saveSession: true,
      });
      setJavaReport(report);
      setLiveCueBanner(
        `Session saved! Java Footwork Accuracy: ${report.accuracyPct}% (Composite ${report.compositeScore}/100)`
      );
      audioCoach.speak(`Drill complete. Accuracy ${Math.round(report.accuracyPct)} percent.`);
    } catch (err) {
      setApiError(err.message);
      setLiveCueBanner('Could not reach Java backend to analyze session.');
    } finally {
      setSubmitting(false);
    }
  }, [activePlayer?.id, dataSource, difficulty, setLatestMovementTrack]);

  // Issue the next random six-direction target cue
  const issueNextTarget = useCallback(() => {
    const state = drillRef.current;
    if (!state.active) return;

    if (state.stepIdx >= state.totalSteps) {
      finishDrillAndAnalyze();
      return;
    }

    // Pick random direction from the 6 badminton corners (avoiding immediate duplicate)
    const prevDir = state.steps[state.steps.length - 1]?.direction;
    const pool = SIX_DIRECTIONS.filter((d) => d !== prevDir);
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    const target = COURT_TARGETS[chosen];

    state.stepIdx += 1;
    state.targetKey = chosen;
    state.targetShownAt = performance.now();

    setStepIndex(state.stepIdx);
    setActiveTargetKey(chosen);
    setTargetStatus('ACTIVE');
    setLiveCueBanner(`STEP ${state.stepIdx}/${state.totalSteps}: MOVE TO ${target.label.toUpperCase()}`);
    audioCoach.playCue();
    audioCoach.speak(target.label);

    // Timeout window if player doesn't reach in time
    state.timeoutId = setTimeout(() => {
      if (!state.active || state.targetKey !== chosen) return;
      const stepRecord = {
        direction: chosen,
        targetX: target.x,
        targetY: target.y,
        actualX: Number(playerPos.x.toFixed(2)),
        actualY: Number(playerPos.y.toFixed(2)),
        reached: false,
        timeToReachMs: preset.timeLimitMs,
        trackingConfidence: demoMode ? 0.95 : Number(Math.max(0.5, trackingConfidence).toFixed(2)),
      };
      state.steps.push(stepRecord);
      state.targetKey = null;
      setRecordedSteps([...state.steps]);
      setTargetStatus('MISS');
      setLiveCueBanner(`MISSED: ${target.label} (>${preset.timeLimitMs} ms)`);
      audioCoach.playMiss();
      scheduleNextStep();
    }, preset.timeLimitMs);
  }, [demoMode, finishDrillAndAnalyze, playerPos.x, playerPos.y, preset.timeLimitMs, trackingConfidence]);

  const scheduleNextStep = useCallback(() => {
    const state = drillRef.current;
    clearTimeout(state.nextTimerId);
    const delay = 850;
    state.nextTimerId = setTimeout(() => {
      if (state.active) {
        issueNextTarget();
      }
    }, delay);
  }, [issueNextTarget]);

  const startDrill = () => {
    setJavaReport(null);
    setApiError('');
    setRecordedSteps([]);
    setStepIndex(0);

    const state = drillRef.current;
    clearTimeout(state.timeoutId);
    clearTimeout(state.nextTimerId);
    state.active = true;
    state.targetKey = null;
    state.startedAt = performance.now();
    state.stepIdx = 0;
    state.totalSteps = preset.stepsPerDrill;
    state.steps = [];
    state.track = [
      {
        x: playerPos.x,
        y: playerPos.y,
        timestampMs: Math.round(performance.now()),
        confidence: demoMode ? 0.95 : Math.max(0.6, trackingConfidence),
      },
    ];

    setDrillActive(true);
    setLiveCueBanner('Get ready at Center Base...');
    audioCoach.speak('Starting six direction footwork drill.');
    state.nextTimerId = setTimeout(() => issueNextTarget(), 900);
  };

  // Interactive Demo Mode click-to-move handler
  const handleDemoCourtClick = useCallback(
    (pt) => {
      if (!demoMode) return;
      setPlayerPos(pt);
      setTrackingConfidence(0.95);
      handleLivePositionUpdate(pt, 0.95);
    },
    [demoMode, handleLivePositionUpdate]
  );

  // Optional Auto-Guided Demo runner so evaluators without a court can watch full 6-direction AR footwork smoothly
  useEffect(() => {
    if (!demoMode || !autoDemoPlayer || !drillActive || !activeTargetKey || targetStatus !== 'ACTIVE') {
      return;
    }
    const target = COURT_TARGETS[activeTargetKey];
    if (!target) return;

    const timer = setTimeout(() => {
      // Smoothly step toward target with slight realistic offset
      const jitterX = (Math.random() - 0.5) * 0.45;
      const jitterY = (Math.random() - 0.5) * 0.45;
      const nextPt = {
        x: Number(Math.max(0.3, Math.min(5.8, target.x + jitterX)).toFixed(2)),
        y: Number(Math.max(0.3, Math.min(6.4, target.y + jitterY)).toFixed(2)),
      };
      // Record an intermediate center-base recovery point for realistic heatmap path
      drillRef.current.track.push({
        x: 3.05,
        y: 3.45,
        timestampMs: Math.round(performance.now() - 200),
        confidence: 0.95,
      });
      setPlayerPos(nextPt);
      setTrackingConfidence(0.95);
      handleLivePositionUpdate(nextPt, 0.95);
    }, 850 + Math.random() * 550);

    return () => clearTimeout(timer);
  }, [activeTargetKey, autoDemoPlayer, demoMode, drillActive, handleLivePositionUpdate, targetStatus]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            XR Footwork Trainer
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Six-direction court footwork with Three.js / WebXR virtual footprints, arrows, and Java accuracy scoring.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DataSourceBadge dataSource={dataSource} />
          <TrackingConfidenceBadge confidence={demoMode ? 0.95 : trackingConfidence} />
        </div>
      </div>

      {settings.showSafetyNotice && <SafetyBanner compact />}

      {/* Controls Bar */}
      <div className="sport-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Toggle */}
          <div className="inline-flex rounded-xl border border-slate-700 bg-obsidian-950 p-1">
            <button
              type="button"
              onClick={() => {
                setDemoMode(false);
                if (!cameraActive) startCamera();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                !demoMode
                  ? 'bg-neon-500 text-obsidian-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Live Camera XR
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setDemoMode(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                demoMode
                  ? 'bg-amber-400 text-obsidian-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Demo Mode
            </button>
          </div>

          {/* Difficulty Selector */}
          <select
            value={difficulty}
            disabled={drillActive}
            onChange={(e) => setDifficulty(e.target.value)}
            className="rounded-xl border border-slate-700 bg-obsidian-850 px-3 py-2 text-xs font-semibold text-slate-100 focus:border-neon-500 focus:outline-none"
          >
            <option value="BEGINNER">Beginner (0.85m tol · 3.8s)</option>
            <option value="INTERMEDIATE">Intermediate (0.65m tol · 2.7s)</option>
            <option value="ADVANCED">Advanced (0.45m tol · 1.9s)</option>
          </select>

          <button
            type="button"
            onClick={() => setCalibrationOpen(true)}
            className="btn-secondary text-xs py-2"
          >
            <Crosshair className="h-3.5 w-3.5 text-neon-400" />
            Calibrate Court
          </button>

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

          {demoMode && (
            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-obsidian-850 px-3 py-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoDemoPlayer}
                onChange={(e) => setAutoDemoPlayer(e.target.checked)}
                className="accent-neon-500"
              />
              <Bot className="h-3.5 w-3.5 text-amber-400" />
              Auto-Move Demo Athlete
            </label>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!drillActive ? (
            <button type="button" onClick={startDrill} disabled={submitting} className="btn-neon">
              <Play className="h-4 w-4" />
              Start 6-Direction Drill
            </button>
          ) : (
            <button type="button" onClick={finishDrillAndAnalyze} className="btn-danger">
              <Square className="h-4 w-4" />
              Finish & Score
            </button>
          )}
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {cameraError}
        </div>
      )}

      {/* Main Grid: AR Viewport + Live Telemetry */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 space-y-3">
          {/* Live Instruction HUD Banner */}
          <div
            className={`rounded-xl border px-4 py-3 flex items-center justify-between transition-all ${
              targetStatus === 'HIT'
                ? 'border-neon-500 bg-neon-500/15 text-neon-300 shadow-neon'
                : targetStatus === 'MISS'
                ? 'border-rose-500 bg-rose-500/15 text-rose-200'
                : 'border-slate-700 bg-obsidian-900 text-white'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Volume2 className="h-4 w-4 text-neon-400 shrink-0" />
              <span className="font-display text-sm sm:text-base font-bold tracking-wide">
                {liveCueBanner}
              </span>
            </div>
            <span className="text-xs font-mono text-slate-400">
              {stepIndex}/{preset.stepsPerDrill}
            </span>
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

          {/* Quick 6-Direction Tap Buttons (for mobile Demo testing or manual trigger verification) */}
          {demoMode && (
            <div className="sport-card p-3">
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-2">
                Quick Demo Movement Pad (Click 3D court above or tap a corner to step there)
              </p>
              <div className="grid grid-cols-3 gap-2">
                {SIX_DIRECTIONS.map((dir) => {
                  const t = COURT_TARGETS[dir];
                  const isActive = activeTargetKey === dir;
                  return (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => handleDemoCourtClick({ x: t.x, y: t.y })}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                        isActive
                          ? 'border-neon-500 bg-neon-500/20 text-neon-300 shadow-neon'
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

        {/* Side Telemetry & Java Report Panel */}
        <div className="space-y-4">
          <div className="sport-card p-4 space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
              Live XR Telemetry
            </h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="metric-pill">
                <p className="text-slate-400">Player Pos (m)</p>
                <p className="font-mono text-sm font-bold text-sky-400 mt-0.5">
                  {playerPos.x.toFixed(2)}m, {playerPos.y.toFixed(2)}m
                </p>
              </div>
              <div className="metric-pill">
                <p className="text-slate-400">XR Engine</p>
                <p className="text-xs font-semibold text-neon-400 mt-0.5">
                  {webXrInfo.supported ? 'WebXR + Three.js' : 'Three.js Overlay'}
                </p>
              </div>
              <div className="metric-pill">
                <p className="text-slate-400">Live Hits</p>
                <p className="font-mono text-sm font-bold text-neon-400 mt-0.5">
                  {recordedSteps.filter((s) => s.reached).length} / {recordedSteps.length}
                </p>
              </div>
              <div className="metric-pill">
                <p className="text-slate-400">Pose Engine</p>
                <p className="text-xs font-semibold text-slate-200 mt-0.5">
                  {demoMode ? 'Simulated Input' : poseStatus}
                </p>
              </div>
            </div>

            {/* Live step feed */}
            <div className="max-h-44 overflow-y-auto space-y-1.5 pt-1">
              {recordedSteps.length === 0 ? (
                <p className="text-xs text-slate-500 italic">
                  Completed steps will stream here and submit to Java FootworkAnalyzer when finished.
                </p>
              ) : (
                [...recordedSteps].reverse().map((s, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-obsidian-950/70 px-2.5 py-1.5 text-xs"
                  >
                    <span className="flex items-center gap-1.5 font-medium text-slate-200">
                      {s.reached ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-neon-500" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-rose-400" />
                      )}
                      {COURT_TARGETS[s.direction]?.label || s.direction}
                    </span>
                    <span className="font-mono text-slate-400">{s.timeToReachMs} ms</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Java Backend Analysis Result Card */}
          {apiError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
              Java API Error: {apiError}
            </div>
          )}

          {javaReport && (
            <div className="sport-card border-neon-500/50 p-4 space-y-3 shadow-neon">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-neon-400 uppercase tracking-wider">
                  Java Footwork Report
                </h2>
                <span className="text-[11px] font-mono text-slate-400">
                  Session #{javaReport.savedSessionId}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="metric-pill px-2">
                  <p className="text-[10px] text-slate-400">Accuracy</p>
                  <p className="text-lg font-bold text-neon-400">{javaReport.accuracyPct}%</p>
                </div>
                <div className="metric-pill px-2">
                  <p className="text-[10px] text-slate-400">Composite</p>
                  <p className="text-lg font-bold text-white">{javaReport.compositeScore}</p>
                </div>
                <div className="metric-pill px-2">
                  <p className="text-[10px] text-slate-400">Avg Time</p>
                  <p className="text-sm font-bold text-sky-400 mt-1">
                    {Math.round(javaReport.avgTimeToReachMs)}ms
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                {javaReport.feedback?.map((tip, i) => (
                  <p key={i} className="text-xs text-slate-300 flex items-start gap-1.5">
                    <ArrowRight className="h-3.5 w-3.5 text-neon-500 shrink-0 mt-0.5" />
                    <span>{tip}</span>
                  </p>
                ))}
              </div>

              <Link to="/coverage" className="btn-secondary w-full text-xs">
                <MapIcon className="h-3.5 w-3.5 text-neon-400" />
                Inspect Movement Heatmap
              </Link>
            </div>
          )}
        </div>
      </div>

      <CalibrationModal
        isOpen={calibrationOpen}
        onClose={() => setCalibrationOpen(false)}
        corners={calibrationCorners}
        onSave={updateCalibration}
        videoRef={videoRef}
      />
    </div>
  );
}
