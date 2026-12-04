import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  FlaskConical,
  Map as MapIcon,
  Save,
  Play,
  Square,
  Sparkles,
  AlertTriangle,
  Flame,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { coachApi } from '../api/client';
import { buildCourtMappers } from '../utils/courtGeometry';
import { getPoseLandmarker } from '../utils/mediaPipePose';
import { extractGroundAnchor } from '../utils/poseAngles';
import CourtHeatmapCanvas from '../components/CourtHeatmapCanvas';
import { DataSourceBadge, SafetyBanner } from '../components/TrackingBadge';

/**
 * Generates deterministic demonstration rally tracks (clearly tagged SIMULATED).
 */
function buildDemoRallyTrack(pattern = 'frontHeavy') {
  const waypoints =
    pattern === 'balanced'
      ? [
          [3.05, 3.45], [1.1, 1.3], [3.05, 3.4], [5.0, 1.4], [3.05, 3.5],
          [0.95, 3.4], [3.05, 3.45], [5.2, 3.5], [3.05, 3.5], [1.1, 5.8],
          [3.05, 3.5], [5.0, 5.8], [3.05, 3.45], [1.2, 1.5], [5.1, 5.6],
          [3.05, 3.45], [1.1, 5.6], [4.9, 1.4], [3.05, 3.45],
        ]
      : [
          [3.05, 3.45], [1.2, 1.4], [2.8, 2.2], [4.8, 1.5], [3.1, 3.1],
          [1.4, 1.6], [3.0, 2.9], [4.9, 1.4], [3.1, 3.4], [1.2, 3.3],
          [3.0, 3.2], [4.8, 3.2], [3.0, 2.8], [1.3, 1.5], [3.1, 3.3],
          [2.9, 3.5], [4.7, 1.6], [3.05, 3.4],
        ];

  const points = [];
  let t = 1000;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [x1, y1] = waypoints[i];
    const [x2, y2] = waypoints[i + 1];
    const subSteps = 6;
    for (let s = 0; s < subSteps; s++) {
      const ratio = s / subSteps;
      points.push({
        x: Number((x1 + (x2 - x1) * ratio).toFixed(2)),
        y: Number((y1 + (y2 - y1) * ratio).toFixed(2)),
        timestampMs: t,
        confidence: 0.94,
      });
      t += 160;
    }
  }
  return points;
}

export default function CourtCoveragePage() {
  const {
    activePlayer,
    calibrationCorners,
    settings,
    cameraSecurity,
    latestMovementTrack,
  } = useApp();

  const [demoMode, setDemoMode] = useState(true);
  const [showPath, setShowPath] = useState(true);
  const [points, setPoints] = useState(() =>
    latestMovementTrack.length > 0 ? latestMovementTrack : buildDemoRallyTrack('frontHeavy')
  );
  const [dataSource, setDataSource] = useState(
    latestMovementTrack.length > 0 ? 'SIMULATED' : 'SIMULATED'
  );
  const [coverageResult, setCoverageResult] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [saveBanner, setSaveBanner] = useState('');
  const [apiError, setApiError] = useState('');

  // Live Camera recorder refs
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const livePointsRef = useRef([]);
  const recordStartRef = useRef(0);
  const [recordingLive, setRecordingLive] = useState(false);
  const [livePointCount, setLivePointCount] = useState(0);
  const [cameraError, setCameraError] = useState('');

  const mappers = useMemo(() => buildCourtMappers(calibrationCorners), [calibrationCorners]);

  const runJavaCoverageAnalysis = useCallback(
    async (pts, source, saveSession = false, durationSec = 45) => {
      if (!pts || pts.length === 0) return;
      setAnalyzing(true);
      setApiError('');
      if (!saveSession) setSaveBanner('');
      try {
        const res = await coachApi.analyzeCoverage({
          playerId: activePlayer?.id,
          difficulty: activePlayer?.preferredDifficulty || 'INTERMEDIATE',
          dataSource: source,
          durationSeconds: durationSec,
          points: pts,
          saveSession,
        });
        setCoverageResult(res);
        if (saveSession && res.savedSessionId) {
          setSaveBanner(
            `Saved Court Coverage Session #${res.savedSessionId} (${res.courtCoveragePct}% coverage, ${res.dataSource})`
          );
        }
      } catch (err) {
        setApiError(err.message);
      } finally {
        setAnalyzing(false);
      }
    },
    [activePlayer?.id, activePlayer?.preferredDifficulty]
  );

  useEffect(() => {
    runJavaCoverageAnalysis(points, dataSource, false);
  }, []); // initial analyze on mount

  const stopLiveRecording = useCallback(
    (analyzeAfter = true) => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) videoRef.current.srcObject = null;
      setRecordingLive(false);

      if (analyzeAfter && livePointsRef.current.length > 0) {
        const captured = [...livePointsRef.current];
        const dur = Math.max(5, Math.round((performance.now() - recordStartRef.current) / 1000));
        setPoints(captured);
        setDataSource('CAMERA');
        runJavaCoverageAnalysis(captured, 'CAMERA', true, dur);
      }
    },
    [runJavaCoverageAnalysis]
  );

  useEffect(() => () => stopLiveRecording(false), [stopLiveRecording]);

  const startLiveRecording = async () => {
    setCameraError('');
    setSaveBanner('');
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
      setDemoMode(false);
      setRecordingLive(true);
      livePointsRef.current = [];
      setLivePointCount(0);
      recordStartRef.current = performance.now();

      const landmarker = await getPoseLandmarker();
      let lastTime = -1;
      let lastSample = 0;

      const loop = () => {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || !streamRef.current) return;
        if (video.currentTime !== lastTime) {
          lastTime = video.currentTime;
          try {
            const now = performance.now();
            if (now - lastSample >= 150) {
              const res = landmarker.detectForVideo(video, now);
              const lms = res?.landmarks?.[0];
              if (lms) {
                const anchor = extractGroundAnchor(lms, settings.confidenceThreshold * 0.85);
                if (anchor) {
                  lastSample = now;
                  const pt = mappers.screenToCourt(anchor.x, anchor.y);
                  livePointsRef.current.push({
                    x: Number(pt.x.toFixed(2)),
                    y: Number(pt.y.toFixed(2)),
                    timestampMs: Math.round(now),
                    confidence: Number(anchor.confidence.toFixed(2)),
                  });
                  setLivePointCount(livePointsRef.current.length);
                }
              }
            }
          } catch {
            // skip transient frame
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setCameraError(err?.message || 'Camera permission denied.');
    }
  };

  const loadDemoPattern = (pattern) => {
    stopLiveRecording(false);
    setDemoMode(true);
    const pts = buildDemoRallyTrack(pattern);
    setPoints(pts);
    setDataSource('SIMULATED');
    runJavaCoverageAnalysis(pts, 'SIMULATED', false);
  };

  const zoneList = coverageResult?.zoneBreakdown
    ? Object.values(coverageResult.zoneBreakdown)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Court Coverage Analysis
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Track player movement across the 6.1m × 6.7m half-court, visualize heatmaps, and compute weak areas in Java.
          </p>
        </div>
        <DataSourceBadge dataSource={dataSource} />
      </div>

      {settings.showSafetyNotice && <SafetyBanner compact />}

      {/* Controls */}
      <div className="sport-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!recordingLive ? (
            <button type="button" onClick={startLiveRecording} className="btn-neon text-xs">
              <Camera className="h-4 w-4" />
              Record Live Court Tracking
            </button>
          ) : (
            <button type="button" onClick={() => stopLiveRecording(true)} className="btn-danger text-xs">
              <Square className="h-4 w-4" />
              Stop & Analyze ({livePointCount} pts)
            </button>
          )}

          <button
            type="button"
            onClick={() => loadDemoPattern('frontHeavy')}
            className="btn-secondary text-xs"
          >
            <FlaskConical className="h-3.5 w-3.5 text-amber-400" />
            Demo: Front-Heavy Rally
          </button>

          <button
            type="button"
            onClick={() => loadDemoPattern('balanced')}
            className="btn-secondary text-xs"
          >
            <Sparkles className="h-3.5 w-3.5 text-neon-400" />
            Demo: Balanced 6-Corner Rally
          </button>

          {latestMovementTrack.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPoints(latestMovementTrack);
                runJavaCoverageAnalysis(latestMovementTrack, dataSource, false);
              }}
              className="btn-secondary text-xs"
            >
              <Play className="h-3.5 w-3.5 text-sky-400" />
              Load Latest Drill Track ({latestMovementTrack.length} pts)
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showPath}
              onChange={(e) => setShowPath(e.target.checked)}
              className="accent-neon-500"
            />
            Show Path
          </label>
          <button
            type="button"
            disabled={analyzing || points.length === 0}
            onClick={() => runJavaCoverageAnalysis(points, dataSource, true, 55)}
            className="btn-secondary text-xs"
          >
            <Save className="h-3.5 w-3.5 text-neon-400" />
            Save Analysis to SQLite
          </button>
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {cameraError}
        </div>
      )}
      {saveBanner && (
        <div className="rounded-xl border border-neon-500/40 bg-neon-500/10 px-4 py-3 text-xs text-neon-300">
          {saveBanner}
        </div>
      )}
      {apiError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          Java Backend Error: {apiError}
        </div>
      )}

      {recordingLive && (
        <div className="sport-card p-3">
          <p className="text-xs text-neon-400 font-semibold mb-2">
            Live Camera Tracking Active — Recording court coordinates ({livePointCount} samples)...
          </p>
          <video ref={videoRef} playsInline muted autoPlay className="w-full max-h-64 rounded-xl object-cover" />
        </div>
      )}

      {/* Heatmap + Zone Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="sport-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <MapIcon className="h-4 w-4 text-neon-500" />
              Badminton Court Movement Heatmap
            </h2>
            <span className="text-xs font-mono text-slate-400">
              {coverageResult?.validPointsCount || points.length} valid pts
            </span>
          </div>

          <CourtHeatmapCanvas
            heatmapCells={coverageResult?.heatmapCells || []}
            points={points}
            gridCols={coverageResult?.gridCols || 6}
            gridRows={coverageResult?.gridRows || 7}
            showPath={showPath}
          />
        </div>

        <div className="space-y-4">
          {/* Key Coverage KPIs computed by Java */}
          <div className="grid grid-cols-3 gap-3">
            <div className="sport-card p-4 text-center">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Coverage</p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-neon-400 mt-1">
                {coverageResult ? `${coverageResult.courtCoveragePct}%` : '—'}
              </p>
            </div>
            <div className="sport-card p-4 text-center">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Zone Balance</p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-sky-400 mt-1">
                {coverageResult ? `${coverageResult.zoneBalancePct}%` : '—'}
              </p>
            </div>
            <div className="sport-card p-4 text-center">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Distance</p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
                {coverageResult ? `${coverageResult.totalDistanceMeters}m` : '—'}
              </p>
            </div>
          </div>

          {/* Frequent vs Weak Areas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sport-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Flame className="h-3.5 w-3.5" />
                Frequently Covered
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {coverageResult?.frequentlyCoveredAreas?.length > 0 ? (
                  coverageResult.frequentlyCoveredAreas.map((area) => (
                    <span
                      key={area}
                      className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-200"
                    >
                      {area}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400">Evenly distributed across court</span>
                )}
              </div>
            </div>

            <div className="sport-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" />
                Weak / Under-Covered
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {coverageResult?.weakAreas?.length > 0 ? (
                  coverageResult.weakAreas.map((area) => (
                    <span
                      key={area}
                      className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-200"
                    >
                      {area}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-neon-400">No neglected zones detected!</span>
                )}
              </div>
            </div>
          </div>

          {/* 7-Zone Distribution Bars */}
          <div className="sport-card p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Zone-by-Zone Distribution (Java CourtCoverageAnalyzer)
            </h3>
            {zoneList.map((z) => (
              <div key={z.zoneId} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-200 font-medium">{z.zoneLabel}</span>
                  <span
                    className={`font-mono font-semibold ${
                      z.status === 'WEAK'
                        ? 'text-rose-400'
                        : z.status === 'FREQUENT'
                        ? 'text-amber-300'
                        : 'text-neon-400'
                    }`}
                  >
                    {z.sharePct}% ({z.status})
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-obsidian-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      z.status === 'WEAK'
                        ? 'bg-rose-500'
                        : z.status === 'FREQUENT'
                        ? 'bg-amber-400'
                        : 'bg-neon-500'
                    }`}
                    style={{ width: `${Math.min(100, z.sharePct * 2.5)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Personalized Improvement Suggestions */}
          {coverageResult?.suggestions?.length > 0 && (
            <div className="sport-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neon-400">
                Personalized Coaching Suggestions
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-200">
                {coverageResult.suggestions.map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-neon-500 shrink-0" />
                    <span>{tip}</span>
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
