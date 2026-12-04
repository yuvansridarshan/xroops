import React, { useRef, useState } from 'react';
import { Crosshair, RotateCcw, Sparkles, Check, X } from 'lucide-react';
import { DEFAULT_CALIBRATION_CORNERS } from '../utils/courtGeometry';

const CORNER_LABELS = [
  '1. Net Left (0m, 0m)',
  '2. Net Right (6.1m, 0m)',
  '3. Rear Right (6.1m, 6.7m)',
  '4. Rear Left (0m, 6.7m)',
];

/**
 * Interactive 4-point manual perspective court calibration modal.
 * Maps camera screen coordinates to real-world BWF half-court dimensions (6.1m x 6.7m).
 */
export default function CalibrationModal({
  isOpen,
  onClose,
  corners,
  onSave,
  videoRef,
}) {
  const [draftCorners, setDraftCorners] = useState(corners || DEFAULT_CALIBRATION_CORNERS);
  const [draggingIdx, setDraggingIdx] = useState(null);
  const [detectHint, setDetectHint] = useState('');
  const containerRef = useRef(null);

  if (!isOpen) return null;

  const updatePointFromEvent = (e, idx) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const nx = Math.max(0.03, Math.min(0.97, (clientX - rect.left) / rect.width));
    const ny = Math.max(0.03, Math.min(0.97, (clientY - rect.top) / rect.height));
    setDraftCorners((prev) =>
      prev.map((pt, i) => (i === idx ? { x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) } : pt))
    );
  };

  /**
   * Assisted court-line heuristic: samples bright court tape pixels from the current video frame
   * to suggest a starting bounding trapezoid for manual refinement.
   */
  const runAutoDetectAssist = () => {
    const video = videoRef?.current;
    if (!video || video.readyState < 2 || !video.videoWidth) {
      setDraftCorners(DEFAULT_CALIBRATION_CORNERS);
      setDetectHint('Camera feed not active — loaded standard rear-baseline perspective preset.');
      return;
    }

    const canvas = document.createElement('canvas');
    const w = 160;
    const h = 90;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    let minTopX = w, maxTopX = 0, topY = Math.floor(h * 0.28);
    let minBotX = w, maxBotX = 0, botY = Math.floor(h * 0.85);
    let brightPixels = 0;

    for (let y = Math.floor(h * 0.18); y < Math.floor(h * 0.92); y++) {
      for (let x = Math.floor(w * 0.05); x < Math.floor(w * 0.95); x++) {
        const idx = (y * w + x) * 4;
        const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (luma > 205) {
          brightPixels++;
          if (y < h * 0.5) {
            if (x < minTopX) minTopX = x;
            if (x > maxTopX) maxTopX = x;
            topY = Math.min(topY, y);
          } else {
            if (x < minBotX) minBotX = x;
            if (x > maxBotX) maxBotX = x;
            botY = Math.max(botY, y);
          }
        }
      }
    }

    if (brightPixels > 30 && maxTopX - minTopX > 25 && maxBotX - minBotX > 35) {
      setDraftCorners([
        { x: Number(Math.max(0.12, minTopX / w).toFixed(3)), y: Number(Math.max(0.16, topY / h).toFixed(3)) },
        { x: Number(Math.min(0.88, maxTopX / w).toFixed(3)), y: Number(Math.max(0.16, topY / h).toFixed(3)) },
        { x: Number(Math.min(0.94, maxBotX / w).toFixed(3)), y: Number(Math.min(0.93, botY / h).toFixed(3)) },
        { x: Number(Math.max(0.06, minBotX / w).toFixed(3)), y: Number(Math.min(0.93, botY / h).toFixed(3)) },
      ]);
      setDetectHint('Detected high-contrast boundary lines! Drag any corner handle to fine-tune.');
    } else {
      setDraftCorners(DEFAULT_CALIBRATION_CORNERS);
      setDetectHint('Court lines were low-contrast; loaded standard rear perspective. Drag the 4 corners onto your court sidelines.');
    }
  };

  const polyPoints = draftCorners.map((p) => `${p.x * 100},${p.y * 100}`).join(' ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="sport-card w-full max-w-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Crosshair className="h-5 w-5 text-neon-500" />
              Badminton Court Calibration (6.1m × 6.7m)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Drag the 4 neon corner handles to align with your real half-court corners (Net Left → Net Right → Rear Right → Rear Left).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-obsidian-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Interactive Calibration Surface */}
        <div
          ref={containerRef}
          onMouseMove={(e) => draggingIdx !== null && updatePointFromEvent(e, draggingIdx)}
          onMouseUp={() => setDraggingIdx(null)}
          onMouseLeave={() => setDraggingIdx(null)}
          onTouchMove={(e) => draggingIdx !== null && updatePointFromEvent(e, draggingIdx)}
          onTouchEnd={() => setDraggingIdx(null)}
          className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-700 bg-obsidian-950 select-none touch-none"
        >
          {/* Reference court grid backdrop */}
          <div
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(57,255,20,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(57,255,20,0.12) 1px, transparent 1px)',
              backgroundSize: '36px 36px',
            }}
          />

          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full pointer-events-none">
            <polygon
              points={polyPoints}
              fill="rgba(57, 255, 20, 0.14)"
              stroke="#39FF14"
              strokeWidth="0.65"
            />
            {/* Center line & service line approximation */}
            <line
              x1={(draftCorners[0].x + draftCorners[1].x) * 50}
              y1={(draftCorners[0].y + draftCorners[1].y) * 50}
              x2={(draftCorners[2].x + draftCorners[3].x) * 50}
              y2={(draftCorners[2].y + draftCorners[3].y) * 50}
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="0.4"
              strokeDasharray="2 1.5"
            />
            <line
              x1={(draftCorners[0].x * 0.65 + draftCorners[3].x * 0.35) * 100}
              y1={(draftCorners[0].y * 0.65 + draftCorners[3].y * 0.35) * 100}
              x2={(draftCorners[1].x * 0.65 + draftCorners[2].x * 0.35) * 100}
              y2={(draftCorners[1].y * 0.65 + draftCorners[2].y * 0.35) * 100}
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="0.4"
            />
          </svg>

          {draftCorners.map((pt, idx) => (
            <button
              key={idx}
              type="button"
              onMouseDown={() => setDraggingIdx(idx)}
              onTouchStart={() => setDraggingIdx(idx)}
              style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 group flex flex-col items-center cursor-grab active:cursor-grabbing"
            >
              <span className="h-6 w-6 rounded-full border-2 border-obsidian-950 bg-neon-500 text-[11px] font-bold text-obsidian-950 flex items-center justify-center shadow-neon-strong">
                {idx + 1}
              </span>
              <span className="mt-1 whitespace-nowrap rounded bg-obsidian-950/90 px-1.5 py-0.5 text-[10px] font-medium text-neon-400 border border-neon-500/30">
                {CORNER_LABELS[idx].split(' (')[0]}
              </span>
            </button>
          ))}
        </div>

        {detectHint && (
          <p className="rounded-lg border border-neon-500/30 bg-neon-500/10 px-3 py-2 text-xs text-neon-300">
            {detectHint}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={runAutoDetectAssist} className="btn-secondary text-xs">
              <Sparkles className="h-3.5 w-3.5 text-neon-400" />
              Auto-Detect Court Lines
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftCorners(DEFAULT_CALIBRATION_CORNERS);
                setDetectHint('Reset to standard rear-baseline trapezoid.');
              }}
              className="btn-secondary text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Default
            </button>
          </div>

          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-secondary text-xs">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draftCorners);
                onClose();
              }}
              className="btn-neon text-xs"
            >
              <Check className="h-4 w-4" />
              Save Calibration
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
