import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Video,
  Footprints,
  ScanEye,
  Zap,
  Map as MapIcon,
  BarChart3,
  ArrowRight,
  Cpu,
  Smartphone,
  Database,
  Glasses,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { coachApi } from '../api/client';
import { SafetyBanner } from '../components/TrackingBadge';

const MODULES = [
  {
    to: '/video-analysis',
    title: 'AI Video Gameplay Coach',
    subtitle: 'Upload your match or practice video — detects how you play, every posture/movement mistake with timestamps, and exact correction drills.',
    badge: 'Main Feature · Video AI',
    icon: Video,
  },
  {
    to: '/xr-footwork',
    title: 'XR Footwork Trainer',
    subtitle: 'Six-direction virtual court targets, 3D footprints, directional arrows & voice cues.',
    badge: 'Three.js + WebXR',
    icon: Footprints,
  },
  {
    to: '/posture',
    title: 'AI Posture Correction',
    subtitle: 'Real-time MediaPipe Pose skeleton overlay for Smash, Serve, Lunge & Defense.',
    badge: 'MediaPipe + Java',
    icon: ScanEye,
  },
  {
    to: '/reaction',
    title: 'Reaction Time Trainer',
    subtitle: 'Separate movement initiation latency, total reach timing & adaptive difficulty.',
    badge: 'Java Analytics',
    icon: Zap,
  },
  {
    to: '/coverage',
    title: 'Court Coverage Analysis',
    subtitle: 'Full half-court movement heatmaps, weak-zone detection & personalized tips.',
    badge: 'Spatial Heatmap',
    icon: MapIcon,
  },
];

export default function HomePage() {
  const { activePlayer, backendStatus, webXrInfo, cameraSecurity } = useApp();
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    if (!activePlayer?.id) return;
    coachApi
      .getDashboard({ playerId: activePlayer.id, dataSource: 'ALL' })
      .then(setSummary)
      .catch(() => {});
  }, [activePlayer?.id]);

  return (
    <div className="space-y-6">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-neon-500/30 bg-gradient-to-br from-obsidian-900 via-obsidian-900 to-emerald-950/40 p-6 sm:p-8 shadow-2xl">
        <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-neon-500/15 blur-3xl" />
        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-neon-500/40 bg-neon-500/10 px-3 py-1 text-xs font-semibold text-neon-400">
            <Cpu className="h-3.5 w-3.5" />
            Java 21 Spring Boot · SQLite JDBC · Three.js / WebXR · MediaPipe Pose
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
            XR + AI Badminton <span className="text-neon-500">Smart Coach</span>
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Turn any smartphone or laptop camera into a pro-level badminton training system.
            Project virtual six-direction footwork cues onto your court, verify smash & lunge biomechanics in real time, and track performance gains in SQLite powered by Java.
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <Link to="/video-analysis" className="btn-neon">
              <Video className="h-4 w-4" />
              Upload Playing Video
            </Link>
            <Link to="/xr-footwork" className="btn-secondary">
              <Footprints className="h-4 w-4 text-neon-400" />
              Start XR Footwork
            </Link>
            <Link to="/posture" className="btn-secondary">
              <ScanEye className="h-4 w-4 text-neon-400" />
              Live Posture
            </Link>
            <Link to="/dashboard" className="btn-secondary">
              <BarChart3 className="h-4 w-4 text-sky-400" />
              View Dashboard
            </Link>
          </div>
        </div>
      </section>

      {/* Quick Athlete KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="sport-card p-4">
          <p className="text-xs text-slate-400">Total Sessions</p>
          <p className="font-display text-2xl font-bold text-white mt-1">
            {summary?.totalSessions ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary?.cameraSessions ?? 0} camera · {summary?.simulatedSessions ?? 0} demo
          </p>
        </div>
        <div className="sport-card p-4">
          <p className="text-xs text-slate-400">Footwork Accuracy</p>
          <p className="font-display text-2xl font-bold text-neon-400 mt-1">
            {summary?.averageFootworkAccuracy != null ? `${summary.averageFootworkAccuracy}%` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Six-direction avg</p>
        </div>
        <div className="sport-card p-4">
          <p className="text-xs text-slate-400">Posture Score</p>
          <p className="font-display text-2xl font-bold text-sky-400 mt-1">
            {summary?.averagePostureScore != null ? `${summary.averagePostureScore}/100` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Biomechanics avg</p>
        </div>
        <div className="sport-card p-4">
          <p className="text-xs text-slate-400">Avg Reaction Speed</p>
          <p className="font-display text-2xl font-bold text-amber-300 mt-1">
            {summary?.averageReactionTimeMs != null
              ? `${Math.round(summary.averageReactionTimeMs)} ms`
              : '—'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary?.bestReactionTimeMs != null
              ? `Best: ${Math.round(summary.bestReactionTimeMs)} ms`
              : 'No trials yet'}
          </p>
        </div>
      </section>

      {/* Core Training Modules Grid */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-white tracking-wide">
          Training Modules
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MODULES.map(({ to, title, subtitle, badge, icon: Icon }) => (
            <Link key={to} to={to} className="sport-card-hover p-5 flex flex-col justify-between gap-4 group">
              <div className="flex items-start justify-between gap-3">
                <div className="h-11 w-11 rounded-xl bg-neon-500/15 border border-neon-500/40 flex items-center justify-center shrink-0">
                  <Icon className="h-5 w-5 text-neon-400" />
                </div>
                <span className="rounded-full border border-slate-700 bg-obsidian-850 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                  {badge}
                </span>
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-white group-hover:text-neon-400 transition-colors">
                  {title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">{subtitle}</p>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-neon-400">
                Open Module
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* System Diagnostics & Safety */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="sport-card p-4 flex items-start gap-3">
          <Database className="h-5 w-5 text-neon-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-white">Java 21 + SQLite JDBC</p>
            <p className="text-slate-400 mt-0.5">
              {backendStatus.online
                ? `Connected (Java ${backendStatus.runtime}). ${backendStatus.analyzers?.length || 4} Java analyzers active.`
                : 'Backend offline — start Spring Boot on port 8080.'}
            </p>
          </div>
        </div>

        <div className="sport-card p-4 flex items-start gap-3">
          <Glasses className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-white">XR / WebXR Capability</p>
            <p className="text-slate-400 mt-0.5">{webXrInfo.reason}</p>
          </div>
        </div>

        <div className="sport-card p-4 flex items-start gap-3">
          <Smartphone className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-white">Camera Security Context</p>
            <p className="text-slate-400 mt-0.5">
              {cameraSecurity.canUseCamera
                ? 'Secure context active — WebRTC camera permissions ready.'
                : 'Insecure origin — open via localhost or HTTPS for camera access.'}
            </p>
          </div>
        </div>
      </section>

      <SafetyBanner />
    </div>
  );
}
