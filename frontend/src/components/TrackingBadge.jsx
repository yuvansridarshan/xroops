import React from 'react';
import { Camera, FlaskConical, ShieldAlert, CheckCircle2, AlertTriangle } from 'lucide-react';

export function DataSourceBadge({ dataSource }) {
  const isSimulated = dataSource === 'SIMULATED';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tracking-wide ${
        isSimulated
          ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
          : 'border border-neon-500/40 bg-neon-500/15 text-neon-400'
      }`}
    >
      {isSimulated ? <FlaskConical className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
      {isSimulated ? 'DEMO / SIMULATED' : 'LIVE CAMERA'}
    </span>
  );
}

export function TrackingConfidenceBadge({ confidence, quality }) {
  const pct = Math.round((confidence || 0) * 100);
  const good = pct >= 65 && quality !== 'INSUFFICIENT';
  const low = pct < 45 || quality === 'INSUFFICIENT';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        good
          ? 'border border-neon-500/40 bg-neon-500/15 text-neon-400'
          : low
          ? 'border border-rose-500/40 bg-rose-500/15 text-rose-300'
          : 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
      }`}
    >
      {good ? (
        <CheckCircle2 className="h-3.5 w-3.5" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5" />
      )}
      Tracking: {pct}%{quality ? ` (${quality})` : ''}
    </span>
  );
}

export function SafetyBanner({ compact = false }) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-200 ${
        compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-xs sm:text-sm'
      }`}
    >
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
      <div>
        <span className="font-semibold text-amber-300">Court Safety: </span>
        Place your smartphone on a tripod or stable stand at least <strong>2.5–3.5 m behind the baseline</strong> so you never step into or swing near the device.
      </div>
    </div>
  );
}
