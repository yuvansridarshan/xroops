import React, { useEffect, useRef } from 'react';
import { COURT_WIDTH_M, COURT_LENGTH_M } from '../utils/courtGeometry';

/**
 * Renders a scaled BWF half-court (6.1m x 6.7m) with thermal movement heatmap
 * and optional player trajectory path.
 */
export default function CourtHeatmapCanvas({
  heatmapCells = [],
  points = [],
  gridCols = 6,
  gridRows = 7,
  showPath = true,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const pad = 28;
    const courtW = W - pad * 2;
    const courtH = H - pad * 2;

    const toPxX = (mx) => pad + (mx / COURT_WIDTH_M) * courtW;
    const toPxY = (my) => pad + (my / COURT_LENGTH_M) * courtH;

    // Background & court surface
    ctx.fillStyle = '#060A11';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#093B2A';
    ctx.fillRect(pad, pad, courtW, courtH);

    // Draw thermal heatmap cells with smooth radial gradients
    heatmapCells.forEach((cell) => {
      if (!cell || cell.intensity <= 0) return;
      const cx = toPxX(cell.centerX);
      const cy = toPxY(cell.centerY);
      const radius = Math.max(courtW / gridCols, courtH / gridRows) * 0.92;
      const alpha = Math.min(0.82, 0.16 + cell.intensity * 0.68);

      let r = 57, g = 255, b = 20;
      if (cell.intensity >= 0.72) {
        r = 255; g = 59; b = 92; // hot crimson
      } else if (cell.intensity >= 0.42) {
        r = 251; g = 191; b = 36; // warm amber
      }

      const grad = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha})`);
      grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${alpha * 0.45})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    });

    // Optional movement trajectory path
    if (showPath && points.length > 1) {
      ctx.beginPath();
      points.forEach((pt, idx) => {
        const px = toPxX(Math.max(0, Math.min(COURT_WIDTH_M, pt.x)));
        const py = toPxY(Math.max(0, Math.min(COURT_LENGTH_M, pt.y)));
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Crisp BWF court markings on top
    ctx.strokeStyle = 'rgba(232, 255, 242, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, courtW, courtH);

    // Singles sidelines
    const insetX = (0.46 / COURT_WIDTH_M) * courtW;
    ctx.beginPath();
    ctx.moveTo(pad + insetX, pad);
    ctx.lineTo(pad + insetX, pad + courtH);
    ctx.moveTo(pad + courtW - insetX, pad);
    ctx.lineTo(pad + courtW - insetX, pad + courtH);

    // Short service line (1.98m)
    const shortServiceY = toPxY(1.98);
    ctx.moveTo(pad, shortServiceY);
    ctx.lineTo(pad + courtW, shortServiceY);

    // Doubles long service line (5.94m)
    const longServiceY = toPxY(COURT_LENGTH_M - 0.76);
    ctx.moveTo(pad, longServiceY);
    ctx.lineTo(pad + courtW, longServiceY);

    // Center line
    const midX = toPxX(COURT_WIDTH_M / 2);
    ctx.moveTo(midX, shortServiceY);
    ctx.lineTo(midX, pad + courtH);
    ctx.stroke();

    // Net bar indicator
    ctx.fillStyle = '#39FF14';
    ctx.fillRect(pad - 4, pad - 4, courtW + 8, 5);
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NET (0.0m)', W / 2, pad - 10);
    ctx.fillText('REAR BASELINE (6.7m)', W / 2, H - 8);
  }, [heatmapCells, points, gridCols, gridRows, showPath]);

  return (
    <div className="flex flex-col items-center">
      <canvas
        ref={canvasRef}
        width={460}
        height={510}
        className="w-full max-w-[440px] rounded-2xl border border-slate-700/80 shadow-2xl"
      />
      <div className="mt-3 flex items-center gap-4 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-neon-500" /> Low-Moderate
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Frequent
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Hot Zone
        </span>
      </div>
    </div>
  );
}
