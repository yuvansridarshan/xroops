import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Upload,
  Video,
  Play,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Target,
  Activity,
  Clock,
  FlaskConical,
  Wrench,
  Dumbbell,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { coachApi } from '../api/client';
import { getImagePoseLandmarker } from '../utils/mediaPipePose';
import {
  POSE_CONNECTIONS,
  LANDMARK_INDEX,
  extractPostureAngles,
  extractGroundAnchor,
  classifyBadmintonAction,
} from '../utils/poseAngles';
import { DataSourceBadge } from '../components/TrackingBadge';

function formatTimestamp(sec = 0) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

function buildDemoVideoFrames() {
  const frames = [];
  const samplePattern = [
    { t: 0.8, action: 'DEFENSIVE_STANCE', x: 0.50, y: 0.58, angles: { elbowAngle: 102, shoulderElevation: 48, kneeAngle: 168, torsoLeanAngle: 5, hipAngle: 166, nonRacketArmAngle: 58, stanceWidthRatio: 0.82, averageLandmarkConfidence: 0.92 } },
    { t: 2.0, action: 'SMASH', x: 0.58, y: 0.68, angles: { elbowAngle: 86, shoulderElevation: 92, kneeAngle: 158, torsoLeanAngle: 39, hipAngle: 155, nonRacketArmAngle: 34, stanceWidthRatio: 1.15, averageLandmarkConfidence: 0.93 } },
    { t: 3.4, action: 'DEFENSIVE_STANCE', x: 0.51, y: 0.56, angles: { elbowAngle: 108, shoulderElevation: 52, kneeAngle: 165, torsoLeanAngle: 7, hipAngle: 164, nonRacketArmAngle: 64, stanceWidthRatio: 0.85, averageLandmarkConfidence: 0.91 } },
    { t: 4.8, action: 'LUNGE', x: 0.34, y: 0.36, angles: { elbowAngle: 146, shoulderElevation: 82, kneeAngle: 148, torsoLeanAngle: 41, hipAngle: 152, nonRacketArmAngle: 30, stanceWidthRatio: 1.45, averageLandmarkConfidence: 0.92 } },
    { t: 6.2, action: 'DEFENSIVE_STANCE', x: 0.49, y: 0.57, angles: { elbowAngle: 104, shoulderElevation: 46, kneeAngle: 132, torsoLeanAngle: 20, hipAngle: 136, nonRacketArmAngle: 62, stanceWidthRatio: 1.42, averageLandmarkConfidence: 0.94 } },
    { t: 7.6, action: 'SMASH', x: 0.64, y: 0.70, angles: { elbowAngle: 91, shoulderElevation: 95, kneeAngle: 144, torsoLeanAngle: 36, hipAngle: 150, nonRacketArmAngle: 38, stanceWidthRatio: 1.25, averageLandmarkConfidence: 0.92 } },
    { t: 9.0, action: 'LUNGE', x: 0.66, y: 0.38, angles: { elbowAngle: 150, shoulderElevation: 86, kneeAngle: 106, torsoLeanAngle: 19, hipAngle: 112, nonRacketArmAngle: 88, stanceWidthRatio: 1.62, averageLandmarkConfidence: 0.95 } },
    { t: 10.4, action: 'SMASH', x: 0.46, y: 0.66, angles: { elbowAngle: 88, shoulderElevation: 145, kneeAngle: 140, torsoLeanAngle: 22, hipAngle: 148, nonRacketArmAngle: 98, stanceWidthRatio: 1.28, averageLandmarkConfidence: 0.93 } },
    { t: 11.8, action: 'DEFENSIVE_STANCE', x: 0.50, y: 0.58, angles: { elbowAngle: 106, shoulderElevation: 50, kneeAngle: 130, torsoLeanAngle: 22, hipAngle: 134, nonRacketArmAngle: 66, stanceWidthRatio: 1.48, averageLandmarkConfidence: 0.94 } },
  ];
  samplePattern.forEach((p) => {
    frames.push({
      timestampSec: p.t,
      detectedAction: p.action,
      angles: p.angles,
      normalizedX: p.x,
      normalizedY: p.y,
      wristSpeed: p.action === 'SMASH' ? 0.16 : 0.05,
      confidence: p.angles.averageLandmarkConfidence,
    });
  });
  return frames;
}

export default function VideoAnalysisPage() {
  const { activePlayer, settings } = useApp();

  const [videoFile, setVideoFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoDuration, setVideoDuration] = useState(0);
  const [focusMode, setFocusMode] = useState('AUTO'); // AUTO | SMASH | LUNGE | DEFENSIVE_STANCE | SERVE

  const [analyzing, setAnalyzing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [scanStatus, setScanStatus] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [report, setReport] = useState(null);
  const [extractedTimeline, setExtractedTimeline] = useState([]);
  const [activeTimestamp, setActiveTimestamp] = useState(null);

  const videoRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const cancelScanRef = useRef(false);

  const dominantHand = activePlayer?.dominantHand || 'RIGHT';

  useEffect(() => {
    return () => {
      cancelScanRef.current = true;
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Draw extracted MediaPipe pose landmarks over the uploaded video canvas
  const drawFrameSkeleton = useCallback((landmarks, highlightRed = false) => {
    const canvas = overlayCanvasRef.current;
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

    const stroke = highlightRed ? '#FF3B5C' : '#39FF14';

    POSE_CONNECTIONS.forEach(([aIdx, bIdx]) => {
      const a = landmarks[aIdx];
      const b = landmarks[bIdx];
      if (!a || !b) return;
      if ((a.visibility ?? 0) < 0.35 || (b.visibility ?? 0) < 0.35) return;
      ctx.beginPath();
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
      ctx.lineWidth = 4;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    });

    [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].forEach((idx) => {
      const pt = landmarks[idx];
      if (!pt || (pt.visibility ?? 0) < 0.35) return;
      ctx.beginPath();
      ctx.arc(pt.x * w, pt.y * h, 6, 0, Math.PI * 2);
      ctx.fillStyle = stroke;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#060A11';
      ctx.stroke();
    });
  }, []);

  // Keep skeleton synced while playing or scrubbing the video after analysis
  const handleVideoTimeUpdate = () => {
    if (analyzing || extractedTimeline.length === 0 || !videoRef.current) return;
    const cur = videoRef.current.currentTime;
    let nearest = null;
    let bestDiff = 0.45;
    for (const item of extractedTimeline) {
      const diff = Math.abs(item.timestampSec - cur);
      if (diff < bestDiff) {
        bestDiff = diff;
        nearest = item;
      }
    }
    if (nearest?.landmarks) {
      drawFrameSkeleton(nearest.landmarks, false);
    } else {
      drawFrameSkeleton(null, false);
    }
  };

  const handleFileSelect = (file) => {
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setErrorMsg('Please select a valid video file (.mp4, .mov, .webm).');
      return;
    }
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const url = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoUrl(url);
    setReport(null);
    setExtractedTimeline([]);
    setErrorMsg('');
    setProgressPct(0);
    setScanStatus(`Loaded "${file.name}". Click "Analyze Playing Video" to run AI coaching.`);
  };

  const seekVideoTo = (video, timeSec) =>
    new Promise((resolve) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked);
      video.currentTime = Math.min(Math.max(0, timeSec), Math.max(0.05, (video.duration || 1) - 0.05));
    });

  /**
   * Scans the uploaded playing video frame-by-frame locally with MediaPipe Pose,
   * extracts real joint angles & court positions, and sends them to Java VideoMatchAnalyzer.
   */
  const analyzeUploadedVideo = async () => {
    const video = videoRef.current;
    if (!video || !videoFile) {
      setErrorMsg('Upload a badminton video first.');
      return;
    }

    cancelScanRef.current = false;
    setAnalyzing(true);
    setErrorMsg('');
    setReport(null);
    setProgressPct(2);
    setScanStatus('Loading MediaPipe Pose AI model in browser...');

    try {
      video.pause();
      if (video.readyState < 2) {
        await new Promise((res) => {
          video.addEventListener('loadeddata', res, { once: true });
        });
      }

      const duration = video.duration && Number.isFinite(video.duration) ? video.duration : 10;
      setVideoDuration(Math.round(duration));

      const landmarker = await getImagePoseLandmarker();

      // Sample ~2 frames/sec up to 70 frames across the entire clip for fast, accurate full-match analysis
      const maxSamples = 70;
      const sampleCount = Math.max(6, Math.min(maxSamples, Math.round(duration * 2)));
      const stepSec = duration / sampleCount;

      const workCanvas = document.createElement('canvas');
      const scale = Math.min(1, 640 / (video.videoWidth || 640));
      workCanvas.width = Math.max(160, Math.round((video.videoWidth || 640) * scale));
      workCanvas.height = Math.max(90, Math.round((video.videoHeight || 360) * scale));
      const workCtx = workCanvas.getContext('2d');

      const framesForBackend = [];
      const timelineCache = [];
      let prevWrist = null;

      for (let i = 0; i < sampleCount; i++) {
        if (cancelScanRef.current) return;
        const ts = Number((i * stepSec + 0.1).toFixed(2));
        await seekVideoTo(video, ts);

        workCtx.drawImage(video, 0, 0, workCanvas.width, workCanvas.height);
        const result = landmarker.detect(workCanvas);
        const landmarks = result?.landmarks?.[0] || null;

        if (landmarks) {
          drawFrameSkeleton(landmarks, false);
          const extracted = extractPostureAngles(
            landmarks,
            dominantHand,
            Math.max(0.38, settings.confidenceThreshold - 0.08)
          );
          const anchor = extractGroundAnchor(landmarks, 0.35);

          const wIdx = dominantHand === 'LEFT' ? LANDMARK_INDEX.LEFT_WRIST : LANDMARK_INDEX.RIGHT_WRIST;
          const wrist = landmarks[wIdx];
          let wristSpeed = 0;
          if (wrist && prevWrist) {
            wristSpeed = Math.hypot(wrist.x - prevWrist.x, wrist.y - prevWrist.y);
          }
          if (wrist) prevWrist = { x: wrist.x, y: wrist.y };

          const action =
            focusMode !== 'AUTO'
              ? focusMode
              : classifyBadmintonAction(landmarks, extracted.angles, dominantHand, wristSpeed);

          framesForBackend.push({
            timestampSec: ts,
            detectedAction: action,
            angles: extracted.angles,
            normalizedX: anchor ? Number(anchor.x.toFixed(3)) : null,
            normalizedY: anchor ? Number(anchor.y.toFixed(3)) : null,
            wristSpeed: Number(wristSpeed.toFixed(3)),
            confidence: extracted.averageConfidence,
          });
          timelineCache.push({ timestampSec: ts, landmarks, action });
        } else {
          drawFrameSkeleton(null, false);
          framesForBackend.push({
            timestampSec: ts,
            detectedAction: focusMode !== 'AUTO' ? focusMode : 'DEFENSIVE_STANCE',
            angles: null,
            normalizedX: null,
            normalizedY: null,
            wristSpeed: 0,
            confidence: 0,
          });
        }

        const pct = Math.round(((i + 1) / sampleCount) * 88);
        setProgressPct(pct);
        setScanStatus(
          `Scanning frame ${i + 1}/${sampleCount} (${formatTimestamp(ts)}) · ${timelineCache.length} poses tracked`
        );
      }

      setExtractedTimeline(timelineCache);
      setProgressPct(94);
      setScanStatus('Sending pose timeline to Java VideoMatchAnalyzer...');

      const analysis = await coachApi.analyzeVideo({
        playerId: activePlayer?.id,
        videoTitle: videoFile.name,
        dominantHand,
        difficulty: activePlayer?.preferredDifficulty || 'INTERMEDIATE',
        dataSource: 'CAMERA',
        videoDurationSeconds: Math.max(1, Math.round(duration)),
        frames: framesForBackend,
        saveSession: true,
      });

      setReport(analysis);
      setProgressPct(100);
      setScanStatus(
        analysis.validFramesCount > 0
          ? `Analysis complete! Overall Match Score: ${analysis.overallScore}/100 (${analysis.mistakes.length} mistake(s) detected).`
          : 'Scan finished, but full-body pose visibility was too low to score.'
      );
      await seekVideoTo(video, 0.2);
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to analyze video. Try an MP4/WebM recording with clear body visibility.');
      setScanStatus('Analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const runDemoVideoAnalysis = async () => {
    setAnalyzing(true);
    setErrorMsg('');
    setScanStatus('Running sample gameplay clip through Java VideoMatchAnalyzer...');
    setProgressPct(65);
    try {
      const demoFrames = buildDemoVideoFrames();
      const analysis = await coachApi.analyzeVideo({
        playerId: activePlayer?.id,
        videoTitle: 'Demo Match Rally Clip (Simulated)',
        dominantHand,
        difficulty: activePlayer?.preferredDifficulty || 'INTERMEDIATE',
        dataSource: 'SIMULATED',
        videoDurationSeconds: 13,
        frames: demoFrames,
        saveSession: true,
      });
      setReport(analysis);
      setProgressPct(100);
      setScanStatus('Demo gameplay analysis ready! Upload your own phone video above for real pose feedback.');
    } catch (err) {
      setErrorMsg(err?.message || 'Could not analyze demo clip.');
    } finally {
      setAnalyzing(false);
    }
  };

  const jumpToMistakeTimestamp = async (ts) => {
    setActiveTimestamp(ts);
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    video.pause();
    await seekVideoTo(video, ts);
    const nearest = extractedTimeline.reduce((best, cur) => {
      if (!best) return cur;
      return Math.abs(cur.timestampSec - ts) < Math.abs(best.timestampSec - ts) ? cur : best;
    }, null);
    if (nearest?.landmarks) {
      drawFrameSkeleton(nearest.landmarks, true);
    }
    video.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const actionItems = report?.actionBreakdown ? Object.values(report.actionBreakdown) : [];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Video className="h-7 w-7 text-neon-500" />
            AI Video Gameplay Coach
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Upload your badminton match or practice video — AI tracks your body frame-by-frame to reveal how you play, every mistake you make, and exact drills to fix them.
          </p>
        </div>
        {report && <DataSourceBadge dataSource={report.dataSource} />}
      </div>

      {/* Upload + Controls Card */}
      <div className="sport-card p-5 space-y-4">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) handleFileSelect(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-700 hover:border-neon-500/70 bg-obsidian-950/70 p-6 text-center transition-all"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={(e) => handleFileSelect(e.target.files?.[0])}
            className="hidden"
          />
          <div className="mx-auto h-12 w-12 rounded-2xl bg-neon-500/15 border border-neon-500/40 flex items-center justify-center mb-3">
            <Upload className="h-6 w-6 text-neon-400" />
          </div>
          <p className="font-display text-base font-bold text-white">
            {videoFile ? videoFile.name : 'Drop your badminton video here or click to browse'}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Supports MP4, MOV, WebM from smartphone or camera · Processed privately in your browser with MediaPipe Pose + Java analytics
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-slate-400 font-semibold">Analysis Focus:</label>
            <select
              value={focusMode}
              disabled={analyzing}
              onChange={(e) => setFocusMode(e.target.value)}
              className="rounded-xl border border-slate-700 bg-obsidian-850 px-3 py-2 text-xs font-semibold text-slate-100 focus:border-neon-500 focus:outline-none"
            >
              <option value="AUTO">Auto-Detect All Strokes (Smash / Lunge / Serve / Defense)</option>
              <option value="SMASH">Focus: Overhead Smash Technique</option>
              <option value="LUNGE">Focus: Net Lunge Mechanics</option>
              <option value="DEFENSIVE_STANCE">Focus: Defensive Ready Stance</option>
              <option value="SERVE">Focus: Service Form</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={analyzing}
              onClick={runDemoVideoAnalysis}
              className="btn-secondary text-xs"
            >
              <FlaskConical className="h-3.5 w-3.5 text-amber-400" />
              Try Sample Demo Report
            </button>
            <button
              type="button"
              disabled={!videoFile || analyzing}
              onClick={analyzeUploadedVideo}
              className="btn-neon text-xs"
            >
              {analyzing ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {analyzing ? `Analyzing (${progressPct}%)...` : 'Analyze Playing Video'}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        {(analyzing || scanStatus) && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">{scanStatus}</span>
              {progressPct > 0 && <span className="font-mono text-neon-400">{progressPct}%</span>}
            </div>
            {analyzing && (
              <div className="h-2 w-full rounded-full bg-obsidian-800 overflow-hidden">
                <div
                  className="h-full bg-neon-500 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Uploaded Video Player with Synchronized Skeleton Overlay */}
      {videoUrl && (
        <div className="sport-card p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
              Video Review Player + Pose Skeleton Overlay
            </h2>
            {activeTimestamp !== null && (
              <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-mono text-rose-300">
                Inspecting Mistake at {formatTimestamp(activeTimestamp)}
              </span>
            )}
          </div>
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-700 bg-black">
            <video
              ref={videoRef}
              src={videoUrl}
              controls
              playsInline
              onTimeUpdate={handleVideoTimeUpdate}
              onLoadedMetadata={(e) => setVideoDuration(Math.round(e.currentTarget.duration || 0))}
              className="h-full w-full object-contain"
            />
            <canvas
              ref={overlayCanvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            />
          </div>
        </div>
      )}

      {/* Full Coaching Report */}
      {report && (
        <div className="space-y-6">
          {/* 1. How You Play Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 sport-card border-neon-500/40 p-5 space-y-3 shadow-neon">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-neon-400">
                  How You Play · AI Match Profile
                </span>
                {report.savedSessionId && (
                  <span className="text-[11px] font-mono text-slate-400">
                    Saved Session #{report.savedSessionId}
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                {report.playingStyle}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">{report.playingStyleSummary}</p>

              <div className="grid grid-cols-3 gap-3 pt-2">
                <div className="metric-pill text-center">
                  <p className="text-[11px] text-slate-400">Posture Form</p>
                  <p className="font-display text-xl font-bold text-neon-400">{report.postureScore}/100</p>
                </div>
                <div className="metric-pill text-center">
                  <p className="text-[11px] text-slate-400">Court Mobility</p>
                  <p className="font-display text-xl font-bold text-sky-400">{report.movementActivityScore}/100</p>
                </div>
                <div className="metric-pill text-center">
                  <p className="text-[11px] text-slate-400">Balance & Recovery</p>
                  <p className="font-display text-xl font-bold text-amber-300">{report.recoveryBalanceScore}/100</p>
                </div>
              </div>
            </div>

            <div className="sport-card p-5 flex flex-col justify-between space-y-3">
              <div className="text-center">
                <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                  Overall Gameplay Score
                </p>
                <p
                  className={`font-display text-5xl font-bold mt-2 ${
                    report.overallScore >= 80
                      ? 'text-neon-400'
                      : report.overallScore >= 60
                      ? 'text-amber-300'
                      : 'text-rose-400'
                  }`}
                >
                  {report.overallScore}
                  <span className="text-lg text-slate-500">/100</span>
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {report.validFramesCount}/{report.totalFramesAnalyzed} valid pose frames ·{' '}
                  {Math.round((report.averageConfidence || 0) * 100)}% avg confidence
                </p>
              </div>

              {actionItems.length > 0 && (
                <div className="space-y-2 border-t border-slate-800 pt-3">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    Detected Stroke / Stance Mix
                  </p>
                  {actionItems.map((item) => (
                    <div key={item.action} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-200">{item.label}</span>
                        <span className="font-mono text-neon-400">
                          {item.sharePct}% · {item.averageScore}/100
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-obsidian-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-neon-500"
                          style={{ width: `${Math.min(100, item.sharePct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 2. Detected Mistakes & How to Correct Them */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-rose-400" />
                Mistakes Detected & How to Correct Them ({report.mistakes?.length || 0})
              </h2>
              {videoUrl && (
                <span className="text-xs text-slate-400">Click any timestamp to jump straight to that moment</span>
              )}
            </div>

            {!report.mistakes?.length ? (
              <div className="sport-card border-neon-500/40 p-6 text-center space-y-2">
                <CheckCircle2 className="h-8 w-8 text-neon-400 mx-auto" />
                <p className="font-bold text-white">No major recurring biomechanical mistakes detected!</p>
                <p className="text-xs text-slate-400">
                  Your tracked joint alignment stayed within target ranges across the analyzed frames.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {report.mistakes.map((m) => {
                  const sevStyle =
                    m.severity === 'HIGH'
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                      : m.severity === 'MEDIUM'
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : 'border-sky-500/40 bg-sky-500/15 text-sky-300';

                  return (
                    <div key={m.id} className="sport-card p-5 space-y-3 flex flex-col justify-between">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              {m.category} · {m.stance}
                            </span>
                            <h3 className="font-display text-base font-bold text-white mt-0.5">
                              {m.title}
                            </h3>
                          </div>
                          <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${sevStyle}`}>
                            {m.severity} PRIORITY
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-lg border border-slate-800 bg-obsidian-950/80 p-2.5">
                            <p className="text-[10px] uppercase text-slate-500">Measured in Video</p>
                            <p className="font-mono font-semibold text-rose-300 mt-0.5">{m.measuredSummary}</p>
                          </div>
                          <div className="rounded-lg border border-slate-800 bg-obsidian-950/80 p-2.5">
                            <p className="text-[10px] uppercase text-slate-500">Target / Ideal</p>
                            <p className="font-mono font-semibold text-neon-400 mt-0.5">{m.idealRange}</p>
                          </div>
                        </div>

                        <div className="space-y-2 text-xs">
                          <p className="text-slate-300">
                            <strong className="text-rose-300">Why it hurts your play: </strong>
                            {m.impactExplanation}
                          </p>
                          <div className="rounded-xl border border-neon-500/35 bg-neon-500/10 p-3 text-slate-100">
                            <p className="font-bold text-neon-400 flex items-center gap-1.5 mb-1">
                              <Wrench className="h-3.5 w-3.5" />
                              How to Correct It
                            </p>
                            <p>{m.correctionInstruction}</p>
                          </div>
                          <p className="text-slate-300 flex items-start gap-1.5">
                            <Dumbbell className="h-3.5 w-3.5 text-sky-400 shrink-0 mt-0.5" />
                            <span>
                              <strong className="text-sky-300">Drill: </strong>
                              {m.recommendedDrill}
                            </span>
                          </p>
                        </div>
                      </div>

                      {/* Clickable Timestamp Jump Chips */}
                      {m.timestampsSec?.length > 0 && (
                        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-400 flex items-center gap-1 mr-1">
                            <Clock className="h-3 w-3" /> Moments:
                          </span>
                          {m.timestampsSec.map((ts, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => jumpToMistakeTimestamp(ts)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-obsidian-850 px-2 py-1 text-[11px] font-mono text-neon-400 hover:border-neon-500 hover:bg-neon-500/15 transition-colors"
                            >
                              <Play className="h-2.5 w-2.5 fill-current" />
                              {formatTimestamp(ts)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Strengths & Personalized Practice Plan */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="sport-card p-5 space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-neon-400 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                What You Did Well (Strengths)
              </h3>
              {report.strengths?.length ? (
                <ul className="space-y-2 text-xs text-slate-200">
                  {report.strengths.map((s, idx) => (
                    <li key={idx} className="rounded-lg border border-neon-500/25 bg-neon-500/5 p-2.5">
                      {s}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-400">
                  Focus on the top priority corrections above, then upload a follow-up clip to unlock strength badges.
                </p>
              )}
            </div>

            <div className="sport-card p-5 space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-sky-400 flex items-center gap-2">
                <Target className="h-4 w-4" />
                Personalized Improvement Plan
              </h3>
              <ul className="space-y-2 text-xs text-slate-200">
                {(report.practicePlan || []).map((step, idx) => (
                  <li key={idx} className="rounded-lg border border-slate-800 bg-obsidian-850/90 p-2.5 flex items-start gap-2">
                    <Activity className="h-3.5 w-3.5 text-neon-400 shrink-0 mt-0.5" />
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
