import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  FlaskConical,
  Save,
  CheckCircle2,
  AlertCircle,
  Activity,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { coachApi } from '../api/client';
import { getPoseLandmarker } from '../utils/mediaPipePose';
import {
  POSE_CONNECTIONS,
  extractPostureAngles,
  DEMO_POSTURE_PROFILES,
} from '../utils/poseAngles';
import { audioCoach } from '../utils/audioCoach';
import {
  DataSourceBadge,
  TrackingConfidenceBadge,
  SafetyBanner,
} from '../components/TrackingBadge';

const STANCES = [
  { id: 'SMASH', label: 'Overhead Smash', desc: 'High elbow & shoulder extension, coiled knees, counterbalance arm' },
  { id: 'SERVE', label: 'Low / Flick Serve', desc: 'Compact serving elbow, legal shoulder height, stable base' },
  { id: 'LUNGE', label: 'Net Lunge', desc: 'Safe 85–122° front knee flexion, upright torso, extended reach' },
  { id: 'DEFENSIVE_STANCE', label: 'Defensive Stance', desc: 'Athletic low knee bend, forward weight bias, racket guard ready' },
];

export default function PostureAnalysisPage() {
  const { activePlayer, settings, cameraSecurity } = useApp();

  const [stanceType, setStanceType] = useState('SMASH');
  const [demoMode, setDemoMode] = useState(true);
  const [demoPresetQuality, setDemoPresetQuality] = useState('needsWork');
  const [demoAngles, setDemoAngles] = useState(() => ({ ...DEMO_POSTURE_PROFILES.SMASH.needsWork }));

  // Camera + MediaPipe refs
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastBackendCallRef = useRef(0);
  const recordedSamplesRef = useRef([]);
  const sessionStartRef = useRef(Date.now());
  const latestJavaResultRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [poseStatus, setPoseStatus] = useState('Idle');
  const [liveConfidence, setLiveConfidence] = useState(0);
  const [javaResult, setJavaResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [apiError, setApiError] = useState('');

  const dataSource = demoMode ? 'SIMULATED' : 'CAMERA';
  const dominantHand = activePlayer?.dominantHand || 'RIGHT';

  // Sync demo angles when stance or quality preset changes
  useEffect(() => {
    if (demoMode) {
      const next = DEMO_POSTURE_PROFILES[stanceType]?.[demoPresetQuality] || DEMO_POSTURE_PROFILES.SMASH.good;
      setDemoAngles({ ...next });
    }
  }, [stanceType, demoPresetQuality, demoMode]);

  // Evaluate demo angles through real Java PostureAnalyzer whenever demo sliders/stance change
  useEffect(() => {
    if (!demoMode) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setApiError('');
        const res = await coachApi.analyzePosture({
          playerId: activePlayer?.id,
          stanceType,
          dominantHand,
          difficulty: activePlayer?.preferredDifficulty || 'INTERMEDIATE',
          dataSource: 'SIMULATED',
          durationSeconds: 0,
          angles: demoAngles,
          saveSession: false,
        });
        if (!cancelled) {
          setJavaResult(res);
          latestJavaResultRef.current = res;
          setLiveConfidence(demoAngles.averageLandmarkConfidence);
        }
      } catch (err) {
        if (!cancelled) setApiError(err.message);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activePlayer?.id, activePlayer?.preferredDifficulty, demoAngles, demoMode, dominantHand, stanceType]);

  // Draw live MediaPipe skeleton with Green (CORRECT) / Red (INCORRECT) joint highlighting
  const drawSkeleton = useCallback((landmarks, javaEval) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const w = video.videoWidth || 640;
    const h = video.videoHeight || 360;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    if (!landmarks || landmarks.length < 29) return;

    const evals = javaEval?.jointEvaluations || {};
    const statusForIndex = (idx) => {
      const isRight = dominantHand !== 'LEFT';
      const rElbow = isRight ? 14 : 13;
      const rShoulder = isRight ? 12 : 11;
      const nrShoulder = isRight ? 11 : 12;
      const nrElbow = isRight ? 13 : 14;

      if (idx === rElbow) return evals.elbowAngle?.status;
      if (idx === rShoulder) return evals.shoulderElevation?.status;
      if (idx === 25 || idx === 26) return evals.kneeAngle?.status;
      if (idx === 23 || idx === 24) return evals.hipAngle?.status || evals.torsoLeanAngle?.status;
      if (idx === nrShoulder || idx === nrElbow) return evals.nonRacketArmAngle?.status;
      return null;
    };

    const colorForStatus = (st) => {
      if (st === 'CORRECT') return '#39FF14';
      if (st === 'INCORRECT') return '#FF3B5C';
      return '#38BDF8';
    };

    // Draw bones
    POSE_CONNECTIONS.forEach(([aIdx, bIdx]) => {
      const a = landmarks[aIdx];
      const b = landmarks[bIdx];
      if (!a || !b) return;
      if ((a.visibility ?? 0) < 0.35 || (b.visibility ?? 0) < 0.35) return;

      const stA = statusForIndex(aIdx);
      const stB = statusForIndex(bIdx);
      let strokeColor = '#38BDF8';
      if (stA === 'INCORRECT' || stB === 'INCORRECT') strokeColor = '#FF3B5C';
      else if (stA === 'CORRECT' || stB === 'CORRECT') strokeColor = '#39FF14';

      ctx.beginPath();
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
      ctx.lineWidth = 4;
      ctx.strokeStyle = strokeColor;
      ctx.stroke();
    });

    // Draw key joints
    [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].forEach((idx) => {
      const pt = landmarks[idx];
      if (!pt || (pt.visibility ?? 0) < 0.35) return;
      const color = colorForStatus(statusForIndex(idx));
      ctx.beginPath();
      ctx.arc(pt.x * w, pt.y * h, 7, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#060A11';
      ctx.stroke();
    });
  }, [dominantHand]);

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

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = async () => {
    setCameraError('');
    setSaveMessage('');
    if (!cameraSecurity.canUseCamera) {
      setCameraError('Camera access requires HTTPS or localhost.');
      return;
    }

    try {
      setPoseStatus('Starting camera...');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: settings.facingMode || 'user' },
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
      recordedSamplesRef.current = [];
      sessionStartRef.current = Date.now();
      setPoseStatus('Loading MediaPipe Pose...');

      const landmarker = await getPoseLandmarker();
      setPoseStatus('Live MediaPipe Pose active');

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
              drawSkeleton(landmarks, latestJavaResultRef.current);
              const extracted = extractPostureAngles(
                landmarks,
                dominantHand,
                settings.confidenceThreshold
              );
              setLiveConfidence(extracted.averageConfidence);

              const now = performance.now();
              if (extracted.angles && now - lastBackendCallRef.current >= 650) {
                lastBackendCallRef.current = now;
                if (extracted.hasEnoughLandmarks) {
                  recordedSamplesRef.current.push(extracted.angles);
                  if (recordedSamplesRef.current.length > 60) {
                    recordedSamplesRef.current.shift();
                  }
                }
                // Send measured angles to Java backend for authoritative posture scoring
                coachApi
                  .analyzePosture({
                    playerId: activePlayer?.id,
                    stanceType,
                    dominantHand,
                    difficulty: activePlayer?.preferredDifficulty || 'INTERMEDIATE',
                    dataSource: 'CAMERA',
                    durationSeconds: 0,
                    angles: extracted.angles,
                    saveSession: false,
                  })
                  .then((evalRes) => {
                    latestJavaResultRef.current = evalRes;
                    setJavaResult(evalRes);
                  })
                  .catch((err) => setApiError(err.message));
              }
            } else {
              drawSkeleton(null, null);
              setLiveConfidence(0);
            }
          } catch {
            // Skip transient frame errors
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setCameraError(err?.message || 'Unable to access camera.');
      setPoseStatus('Camera error');
    }
  };

  // Save multi-frame camera session or simulated demo snapshot to SQLite via Java backend
  const handleSaveSession = async () => {
    setSaving(true);
    setSaveMessage('');
    setApiError('');

    try {
      const durationSec = Math.max(
        5,
        Math.round((Date.now() - sessionStartRef.current) / 1000)
      );
      const payload = demoMode
        ? {
            playerId: activePlayer?.id,
            stanceType,
            dominantHand,
            difficulty: activePlayer?.preferredDifficulty || 'INTERMEDIATE',
            dataSource: 'SIMULATED',
            durationSeconds: Math.min(durationSec, 120),
            angles: demoAngles,
            saveSession: true,
          }
        : {
            playerId: activePlayer?.id,
            stanceType,
            dominantHand,
            difficulty: activePlayer?.preferredDifficulty || 'INTERMEDIATE',
            dataSource: 'CAMERA',
            durationSeconds: durationSec,
            frameSamples:
              recordedSamplesRef.current.length > 0 ? recordedSamplesRef.current : undefined,
            angles:
              recordedSamplesRef.current.length === 0
                ? { averageLandmarkConfidence: liveConfidence }
                : undefined,
            saveSession: true,
          };

      const saved = await coachApi.analyzePosture(payload);
      setJavaResult(saved);
      if (saved.savedSessionId) {
        setSaveMessage(
          `Saved Posture Session #${saved.savedSessionId} (${saved.postureScore}/100, ${saved.dataSource})`
        );
        audioCoach.playSuccess();
      } else {
        setSaveMessage(
          'Session was not saved because tracking confidence was insufficient. Ensure full body is visible.'
        );
        audioCoach.playMiss();
      }
    } catch (err) {
      setApiError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const evaluations = javaResult?.jointEvaluations
    ? Object.values(javaResult.jointEvaluations)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            AI Posture Correction
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Local MediaPipe Pose skeletal tracking with green/red joint feedback and Java biomechanical scoring.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DataSourceBadge dataSource={dataSource} />
          <TrackingConfidenceBadge
            confidence={liveConfidence}
            quality={javaResult?.trackingQuality}
          />
        </div>
      </div>

      {settings.showSafetyNotice && <SafetyBanner compact />}

      {/* Stance Selector + Mode Controls */}
      <div className="sport-card p-4 space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {STANCES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setStanceType(s.id);
                recordedSamplesRef.current = [];
                sessionStartRef.current = Date.now();
              }}
              className={`rounded-xl border p-3 text-left transition-all ${
                stanceType === s.id
                  ? 'border-neon-500 bg-neon-500/15 shadow-neon'
                  : 'border-slate-800 bg-obsidian-850 hover:border-slate-600'
              }`}
            >
              <p className="font-display text-sm font-bold text-white">{s.label}</p>
              <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{s.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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
                Live MediaPipe Camera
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
                Interactive Demo
              </button>
            </div>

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
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDemoPresetQuality('good')}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                    demoPresetQuality === 'good'
                      ? 'border-neon-500 bg-neon-500/20 text-neon-300'
                      : 'border-slate-700 bg-obsidian-850 text-slate-300'
                  }`}
                >
                  Good Form Preset
                </button>
                <button
                  type="button"
                  onClick={() => setDemoPresetQuality('needsWork')}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                    demoPresetQuality === 'needsWork'
                      ? 'border-rose-500 bg-rose-500/20 text-rose-300'
                      : 'border-slate-700 bg-obsidian-850 text-slate-300'
                  }`}
                >
                  Common Fault Preset
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveSession}
            disabled={saving}
            className="btn-neon text-xs"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving to SQLite...' : 'Save Posture Session'}
          </button>
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {cameraError}
        </div>
      )}
      {saveMessage && (
        <div className="rounded-xl border border-neon-500/40 bg-neon-500/10 px-4 py-3 text-xs text-neon-300">
          {saveMessage}
        </div>
      )}
      {apiError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          Java Backend Error: {apiError}
        </div>
      )}

      {/* Main Split: Skeleton Viewer + Java Biomechanics Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Left: Live Camera + Skeleton Overlay OR Interactive Demo Skeleton */}
        <div className="xl:col-span-2 space-y-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-obsidian-950 shadow-2xl">
            {!demoMode ? (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 h-full w-full object-cover pointer-events-none"
                />
                <div className="absolute top-3 left-3 rounded-lg bg-obsidian-950/80 border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                  {poseStatus} · {dominantHand}-handed
                </div>
              </>
            ) : (
              <DemoSkeletonVisualizer
                angles={demoAngles}
                evaluations={javaResult?.jointEvaluations || {}}
                stanceType={stanceType}
              />
            )}

            {/* Live Score Overlay Badge */}
            {javaResult && (
              <div className="absolute top-3 right-3 rounded-xl border border-slate-700 bg-obsidian-950/85 backdrop-blur-md px-3.5 py-2 text-right">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Java Posture Score</p>
                <p
                  className={`font-display text-2xl font-bold ${
                    !javaResult.validMeasurement
                      ? 'text-slate-400'
                      : javaResult.postureScore >= 80
                      ? 'text-neon-400'
                      : javaResult.postureScore >= 60
                      ? 'text-amber-300'
                      : 'text-rose-400'
                  }`}
                >
                  {javaResult.validMeasurement ? `${javaResult.postureScore}/100` : 'N/A'}
                </p>
              </div>
            )}

            {/* Legend */}
            <div className="absolute bottom-3 left-3 flex items-center gap-3 rounded-lg bg-obsidian-950/85 border border-slate-800 px-3 py-1.5 text-[11px]">
              <span className="flex items-center gap-1.5 text-neon-400">
                <span className="h-2.5 w-2.5 rounded-full bg-neon-500" /> Correct Angle
              </span>
              <span className="flex items-center gap-1.5 text-rose-400">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Needs Correction
              </span>
            </div>
          </div>

          {/* Interactive Joint Angle Controls in Demo Mode */}
          {demoMode && (
            <div className="sport-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Demo Mode Joint Angle Simulator (Scored Live by Java PostureAnalyzer)
                </p>
                <span className="text-[11px] text-slate-400">Drag sliders to test green/red rules</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {[
                  { key: 'elbowAngle', label: 'Racket Elbow', min: 50, max: 180, step: 1, unit: '°' },
                  { key: 'shoulderElevation', label: 'Racket Shoulder', min: 10, max: 180, step: 1, unit: '°' },
                  { key: 'kneeAngle', label: 'Lead Knee Flexion', min: 65, max: 180, step: 1, unit: '°' },
                  { key: 'torsoLeanAngle', label: 'Torso Lean', min: 0, max: 55, step: 1, unit: '°' },
                  { key: 'hipAngle', label: 'Hip Depth', min: 65, max: 180, step: 1, unit: '°' },
                  { key: 'nonRacketArmAngle', label: 'Non-Racket Arm', min: 15, max: 160, step: 1, unit: '°' },
                ].map((ctrl) => (
                  <label key={ctrl.key} className="metric-pill block space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-300 font-medium">{ctrl.label}</span>
                      <span className="font-mono text-neon-400">
                        {demoAngles[ctrl.key] ?? 0}
                        {ctrl.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={demoAngles[ctrl.key] ?? ctrl.min}
                      onChange={(e) =>
                        setDemoAngles((prev) => ({
                          ...prev,
                          [ctrl.key]: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-neon-500"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Joint-by-Joint Java Analysis & Corrections */}
        <div className="space-y-4">
          <div className="sport-card p-4 space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Activity className="h-4 w-4 text-neon-500" />
              Joint Biomechanics
            </h2>

            {evaluations.length === 0 ? (
              <p className="text-xs text-slate-400">
                Position yourself in frame so MediaPipe Pose can measure your joints and send them to Java.
              </p>
            ) : (
              <div className="space-y-2">
                {evaluations.map((j) => {
                  const isOk = j.status === 'CORRECT';
                  const isLow = j.status === 'LOW_CONFIDENCE';
                  return (
                    <div
                      key={j.jointName}
                      className={`rounded-xl border p-3 text-xs ${
                        isOk
                          ? 'border-neon-500/40 bg-neon-500/10'
                          : isLow
                          ? 'border-slate-700 bg-obsidian-850'
                          : 'border-rose-500/45 bg-rose-500/10'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white flex items-center gap-1.5">
                          {isOk ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-neon-400" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
                          )}
                          {j.label}
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            isOk ? 'text-neon-400' : isLow ? 'text-slate-400' : 'text-rose-300'
                          }`}
                        >
                          {j.measuredValue !== null ? `${j.measuredValue}${j.unit}` : 'Occluded'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Target: {j.idealMin}–{j.idealMax}
                        {j.unit} · Joint Score: {Math.round(j.score)}/100
                      </p>
                      <p className="text-[11px] text-slate-200 mt-1">{j.instruction}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Coaching Corrections */}
          {javaResult?.corrections?.length > 0 && (
            <div className="sport-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neon-400">
                Actionable Correction Instructions
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-200">
                {javaResult.corrections.map((c, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-neon-500 shrink-0" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive SVG Skeleton for Demonstration Mode that visually reflects the angles
 * and highlights each joint in neon green (CORRECT) or crimson red (INCORRECT) from Java.
 */
function DemoSkeletonVisualizer({ angles, evaluations, stanceType }) {
  const statusColor = (key) => {
    const st = evaluations?.[key]?.status;
    if (st === 'CORRECT') return '#39FF14';
    if (st === 'INCORRECT') return '#FF3B5C';
    return '#38BDF8';
  };

  // Compute kinematic limb coordinates from simulated angles
  const hipX = 320;
  const hipY = 215;
  const leanRad = ((angles.torsoLeanAngle || 15) * Math.PI) / 180;
  const shoulderX = hipX + Math.sin(leanRad) * 95;
  const shoulderY = hipY - Math.cos(leanRad) * 95;
  const headX = shoulderX + Math.sin(leanRad) * 28;
  const headY = shoulderY - Math.cos(leanRad) * 28;

  // Racket arm (right)
  const shElevRad = ((180 - (angles.shoulderElevation || 90)) * Math.PI) / 180;
  const elbowX = shoulderX + Math.sin(shElevRad) * 62;
  const elbowY = shoulderY + Math.cos(shElevRad) * 62;

  const elbowBendRad = shElevRad - ((180 - (angles.elbowAngle || 130)) * Math.PI) / 180;
  const wristX = elbowX + Math.sin(elbowBendRad) * 56;
  const wristY = elbowY + Math.cos(elbowBendRad) * 56;

  // Non-racket arm (left)
  const nrRad = ((180 - (angles.nonRacketArmAngle || 75)) * Math.PI) / 180;
  const nrElbowX = shoulderX - Math.sin(nrRad) * 58;
  const nrElbowY = shoulderY + Math.cos(nrRad) * 58;
  const nrWristX = nrElbowX - 34;
  const nrWristY = nrElbowY + 18;

  // Lead leg (knee angle drives flexion)
  const kneeBend = Math.max(0, 180 - (angles.kneeAngle || 135));
  const kneeX = hipX + 36 + kneeBend * 0.45;
  const kneeY = hipY + 72 - kneeBend * 0.12;
  const ankleX = kneeX + 18;
  const ankleY = 335;

  // Rear leg
  const rKneeX = hipX - 42;
  const rKneeY = hipY + 70;
  const rAnkleX = hipX - 66;
  const rAnkleY = 335;

  return (
    <div className="relative h-full w-full flex items-center justify-center bg-gradient-to-b from-obsidian-900 to-obsidian-950">
      <svg viewBox="0 0 640 360" className="h-full w-full">
        {/* Floor court grid */}
        <line x1="60" y1="338" x2="580" y2="338" stroke="#1E2D45" strokeWidth="2" />
        <text x="18" y="28" fill="#FBBF24" fontSize="12" fontWeight="700">
          DEMO SKELETON · {stanceType.replace('_', ' ')} (SIMULATED ANGLES)
        </text>

        {/* Torso */}
        <line
          x1={hipX}
          y1={hipY}
          x2={shoulderX}
          y2={shoulderY}
          stroke={statusColor('torsoLeanAngle')}
          strokeWidth="6"
          strokeLinecap="round"
        />

        {/* Racket arm */}
        <line
          x1={shoulderX}
          y1={shoulderY}
          x2={elbowX}
          y2={elbowY}
          stroke={statusColor('shoulderElevation')}
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line
          x1={elbowX}
          y1={elbowY}
          x2={wristX}
          y2={wristY}
          stroke={statusColor('elbowAngle')}
          strokeWidth="6"
          strokeLinecap="round"
        />
        {/* Virtual Racket */}
        <line
          x1={wristX}
          y1={wristY}
          x2={wristX + (wristX - elbowX) * 0.65}
          y2={wristY + (wristY - elbowY) * 0.65}
          stroke="#94A3B8"
          strokeWidth="3"
        />
        <ellipse
          cx={wristX + (wristX - elbowX) * 0.88}
          cy={wristY + (wristY - elbowY) * 0.88}
          rx="14"
          ry="18"
          fill="rgba(57,255,20,0.08)"
          stroke="#CBD5E1"
          strokeWidth="2"
        />

        {/* Non-racket arm */}
        <line
          x1={shoulderX}
          y1={shoulderY}
          x2={nrElbowX}
          y2={nrElbowY}
          stroke={statusColor('nonRacketArmAngle')}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <line
          x1={nrElbowX}
          y1={nrElbowY}
          x2={nrWristX}
          y2={nrWristY}
          stroke={statusColor('nonRacketArmAngle')}
          strokeWidth="5"
          strokeLinecap="round"
        />

        {/* Legs */}
        <line
          x1={hipX}
          y1={hipY}
          x2={kneeX}
          y2={kneeY}
          stroke={statusColor('kneeAngle')}
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line
          x1={kneeX}
          y1={kneeY}
          x2={ankleX}
          y2={ankleY}
          stroke={statusColor('kneeAngle')}
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line x1={hipX} y1={hipY} x2={rKneeX} y2={rKneeY} stroke="#64748B" strokeWidth="5" strokeLinecap="round" />
        <line x1={rKneeX} y1={rKneeY} x2={rAnkleX} y2={rAnkleY} stroke="#64748B" strokeWidth="5" strokeLinecap="round" />

        {/* Head & Joint Nodes */}
        <circle cx={headX} cy={headY} r="16" fill="#1E293B" stroke="#94A3B8" strokeWidth="3" />
        {[
          { x: shoulderX, y: shoulderY, color: statusColor('shoulderElevation') },
          { x: elbowX, y: elbowY, color: statusColor('elbowAngle') },
          { x: wristX, y: wristY, color: statusColor('elbowAngle') },
          { x: hipX, y: hipY, color: statusColor('hipAngle') },
          { x: kneeX, y: kneeY, color: statusColor('kneeAngle') },
          { x: nrElbowX, y: nrElbowY, color: statusColor('nonRacketArmAngle') },
        ].map((j, i) => (
          <circle key={i} cx={j.x} cy={j.y} r="7" fill={j.color} stroke="#060A11" strokeWidth="2.5" />
        ))}
      </svg>
    </div>
  );
}
