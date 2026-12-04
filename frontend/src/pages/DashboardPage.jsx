import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Bar } from 'react-chartjs-2';
import {
  Trophy,
  Footprints,
  ScanEye,
  Zap,
  Map as MapIcon,
  Clock,
  RefreshCw,
  ArrowUpRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { coachApi } from '../api/client';
import { DataSourceBadge } from '../components/TrackingBadge';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

function formatDuration(totalSeconds = 0) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
  }
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export default function DashboardPage() {
  const { activePlayer } = useApp();
  const [dataSourceFilter, setDataSourceFilter] = useState('ALL');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await coachApi.getDashboard({
        playerId: activePlayer?.id,
        dataSource: dataSourceFilter,
      });
      setReport(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [activePlayer?.id, dataSourceFilter]);

  const trend = report?.improvementTrend || [];

  const accuracyPostureChart = {
    labels: trend.map((p) => p.dateLabel),
    datasets: [
      {
        label: 'Footwork Accuracy (%)',
        data: trend.map((p) => p.footworkAccuracy),
        borderColor: '#39FF14',
        backgroundColor: 'rgba(57, 255, 20, 0.14)',
        tension: 0.35,
        spanGaps: true,
        fill: true,
        pointRadius: 4,
      },
      {
        label: 'Posture Score (/100)',
        data: trend.map((p) => p.postureScore),
        borderColor: '#38BDF8',
        backgroundColor: 'rgba(56, 189, 248, 0.12)',
        tension: 0.35,
        spanGaps: true,
        fill: true,
        pointRadius: 4,
      },
      {
        label: 'Court Coverage (%)',
        data: trend.map((p) => p.courtCoveragePct),
        borderColor: '#FBBF24',
        backgroundColor: 'rgba(251, 191, 36, 0.08)',
        tension: 0.35,
        spanGaps: true,
        pointRadius: 4,
      },
    ],
  };

  const reactionTrend = trend.filter((p) => p.avgReactionTimeMs != null);
  const reactionChart = {
    labels: reactionTrend.map((p) => p.dateLabel),
    datasets: [
      {
        label: 'Avg Reaction Time (ms)',
        data: reactionTrend.map((p) => p.avgReactionTimeMs),
        backgroundColor: 'rgba(57, 255, 20, 0.65)',
        borderColor: '#39FF14',
        borderWidth: 1.5,
        borderRadius: 8,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        labels: { color: '#CBD5E1', font: { size: 11 } },
      },
    },
    scales: {
      x: {
        ticks: { color: '#94A3B8', font: { size: 10 } },
        grid: { color: 'rgba(30, 45, 69, 0.5)' },
      },
      y: {
        ticks: { color: '#94A3B8', font: { size: 10 } },
        grid: { color: 'rgba(30, 45, 69, 0.5)' },
        beginAtZero: true,
      },
    },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Performance Dashboard
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Aggregated SQLite training analytics computed by Java PerformanceService for{' '}
            <strong className="text-neon-400">{report?.playerName || activePlayer?.name}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-700 bg-obsidian-950 p-1 text-xs">
            {['ALL', 'CAMERA', 'SIMULATED'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setDataSourceFilter(f)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-all ${
                  dataSourceFilter === f
                    ? 'bg-neon-500 text-obsidian-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {f === 'ALL' ? 'All Data' : f === 'CAMERA' ? 'Real Camera' : 'Demo Only'}
              </button>
            ))}
          </div>

          <button type="button" onClick={loadDashboard} className="btn-secondary text-xs py-2">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* 6 Core KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiCard
          icon={Trophy}
          label="Total Sessions"
          value={report?.totalSessions ?? 0}
          sub={`${report?.cameraSessions ?? 0} real · ${report?.simulatedSessions ?? 0} demo`}
          accent="text-white"
        />
        <KpiCard
          icon={Footprints}
          label="Footwork Accuracy"
          value={report?.averageFootworkAccuracy != null ? `${report.averageFootworkAccuracy}%` : '—'}
          sub="6-direction avg"
          accent="text-neon-400"
        />
        <KpiCard
          icon={ScanEye}
          label="Posture Score"
          value={report?.averagePostureScore != null ? `${report.averagePostureScore}` : '—'}
          sub="Out of 100"
          accent="text-sky-400"
        />
        <KpiCard
          icon={Zap}
          label="Avg Reaction"
          value={
            report?.averageReactionTimeMs != null
              ? `${Math.round(report.averageReactionTimeMs)}ms`
              : '—'
          }
          sub={
            report?.bestReactionTimeMs != null
              ? `Fastest: ${Math.round(report.bestReactionTimeMs)}ms`
              : 'No reaction runs'
          }
          accent="text-amber-300"
        />
        <KpiCard
          icon={MapIcon}
          label="Court Coverage"
          value={report?.averageCourtCoveragePct != null ? `${report.averageCourtCoveragePct}%` : '—'}
          sub="Half-court reach"
          accent="text-emerald-400"
        />
        <KpiCard
          icon={Clock}
          label="Training Time"
          value={formatDuration(report?.totalTrainingDurationSeconds || 0)}
          sub="Total logged"
          accent="text-purple-300"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="sport-card p-5 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
            Accuracy, Posture & Coverage Progression
          </h2>
          <div className="h-64">
            {trend.length > 0 ? (
              <Line data={accuracyPostureChart} options={{ ...chartOptions, scales: { ...chartOptions.scales, y: { ...chartOptions.scales.y, max: 100 } } }} />
            ) : (
              <EmptyChartState />
            )}
          </div>
        </div>

        <div className="sport-card p-5 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
            Reaction Time Improvement (Lower is Faster)
          </h2>
          <div className="h-64">
            {reactionTrend.length > 0 ? (
              <Bar data={reactionChart} options={chartOptions} />
            ) : (
              <EmptyChartState message="Complete a Reaction Time drill to visualize reaction progression." />
            )}
          </div>
        </div>
      </div>

      {/* Coaching Highlights + Recent History */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="sport-card p-5 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-neon-400">
            Java Coaching Insights
          </h2>
          <ul className="space-y-2 text-xs text-slate-300">
            {(report?.coachingHighlights || []).map((h, i) => (
              <li key={i} className="rounded-lg border border-slate-800 bg-obsidian-850/80 p-2.5">
                {h}
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-2 sport-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
              Recent Training Sessions
            </h2>
            <Link to="/history" className="text-xs font-semibold text-neon-400 inline-flex items-center gap-1 hover:underline">
              Full History <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {!report?.recentSessions?.length ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No sessions recorded yet. Try an XR Footwork, AI Posture, or Reaction drill!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                  <tr>
                    <th className="pb-2 pr-3">Module</th>
                    <th className="pb-2 pr-3">Source</th>
                    <th className="pb-2 pr-3">Key Metric</th>
                    <th className="pb-2 pr-3">Duration</th>
                    <th className="pb-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {report.recentSessions.map((s) => (
                    <tr key={s.id} className="hover:bg-obsidian-850/60">
                      <td className="py-2.5 pr-3 font-semibold text-white">
                        {s.trainingType.replace('_', ' ')}
                        <span className="ml-1.5 text-[10px] text-slate-400">({s.difficulty})</span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <DataSourceBadge dataSource={s.dataSource} />
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-neon-400 font-semibold">
                        {s.footworkAccuracy != null && `${s.footworkAccuracy}% Acc`}
                        {s.postureScore != null && `${s.postureScore}/100 Posture`}
                        {s.avgReactionTimeMs != null && `${Math.round(s.avgReactionTimeMs)}ms React`}
                        {s.trainingType === 'COURT_COVERAGE' &&
                          s.courtCoveragePct != null &&
                          `${s.courtCoveragePct}% Cov`}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">{formatDuration(s.durationSeconds)}</td>
                      <td className="py-2.5 text-slate-400">
                        {new Date(s.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="sport-card p-4 flex flex-col justify-between">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
          {label}
        </span>
        <Icon className="h-4 w-4 text-slate-500" />
      </div>
      <p className={`font-display text-2xl font-bold mt-2 ${accent}`}>{value}</p>
      <p className="text-[11px] text-slate-500 mt-0.5">{sub}</p>
    </div>
  );
}

function EmptyChartState({ message = 'Complete training drills to populate real progression graphs.' }) {
  return (
    <div className="h-full flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-obsidian-950/60 px-4 text-center">
      <p className="text-xs text-slate-400">{message}</p>
    </div>
  );
}
