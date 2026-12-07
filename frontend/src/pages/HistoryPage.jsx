import React, { useEffect, useState } from 'react';
import {
  Trash2,
  Download,
  Eye,
  X,
  RefreshCw,
  Filter,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { coachApi } from '../api/client';
import { DataSourceBadge } from '../components/TrackingBadge';

export default function HistoryPage() {
  const { activePlayer } = useApp();
  const [sessions, setSessions] = useState([]);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedSession, setSelectedSession] = useState(null);

  const fetchHistory = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await coachApi.getSessions({
        playerId: activePlayer?.id,
        trainingType: typeFilter,
        dataSource: sourceFilter,
      });
      setSessions(data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [activePlayer?.id, typeFilter, sourceFilter]);

  const handleDelete = async (id) => {
    try {
      await coachApi.deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (selectedSession?.id === id) setSelectedSession(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'ID',
      'Date',
      'Player',
      'Type',
      'Difficulty',
      'DataSource',
      'DurationSec',
      'FootworkAccuracy',
      'PostureScore',
      'AvgReactionMs',
      'CourtCoveragePct',
      'Feedback',
    ];
    const rows = sessions.map((s) => [
      s.id,
      s.createdAt,
      s.playerName,
      s.trainingType,
      s.difficulty,
      s.dataSource,
      s.durationSeconds,
      s.footworkAccuracy ?? '',
      s.postureScore ?? '',
      s.avgReactionTimeMs ?? '',
      s.courtCoveragePct ?? '',
      `"${(s.summaryFeedback || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `badminton-coach-history-${activePlayer?.name || 'athlete'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  let parsedDetails = null;
  if (selectedSession?.detailsJson) {
    try {
      parsedDetails = JSON.parse(selectedSession.detailsJson);
    } catch {
      parsedDetails = null;
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Training History
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            All training records stored in SQLite via Java JDBC with camera vs. simulated data source tagging.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={sessions.length === 0}
            className="btn-secondary text-xs"
          >
            <Download className="h-3.5 w-3.5 text-neon-400" />
            Export CSV
          </button>
          <button type="button" onClick={fetchHistory} className="btn-secondary text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="sport-card p-4 flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
          <Filter className="h-3.5 w-3.5 text-neon-400" />
          Filter:
        </span>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-700 bg-obsidian-850 px-3 py-1.5 text-xs text-slate-100 focus:border-neon-500 focus:outline-none"
        >
          <option value="ALL">All Training Types</option>
          <option value="VIDEO_ANALYSIS">AI Video Coach</option>
          <option value="FOOTWORK">XR Footwork</option>
          <option value="POSTURE">AI Posture</option>
          <option value="REACTION">Reaction Time</option>
          <option value="COURT_COVERAGE">Court Coverage</option>
        </select>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="rounded-xl border border-slate-700 bg-obsidian-850 px-3 py-1.5 text-xs text-slate-100 focus:border-neon-500 focus:outline-none"
        >
          <option value="ALL">All Data Sources</option>
          <option value="CAMERA">Real Camera Only</option>
          <option value="SIMULATED">Demo / Simulated Only</option>
        </select>

        <span className="ml-auto text-xs text-slate-400">
          Showing <strong className="text-white">{sessions.length}</strong> session(s)
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Sessions Table */}
      <div className="sport-card overflow-hidden">
        {sessions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No training sessions match the selected filter. Complete any training drill to save results to SQLite!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-obsidian-850/90 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Module</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Difficulty</th>
                  <th className="px-4 py-3">Score / Metrics</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-obsidian-850/50 transition-colors">
                    <td className="px-4 py-3 font-mono text-slate-400">#{s.id}</td>
                    <td className="px-4 py-3 font-semibold text-white">
                      {s.trainingType.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-3">
                      <DataSourceBadge dataSource={s.dataSource} />
                    </td>
                    <td className="px-4 py-3 text-slate-300">{s.difficulty}</td>
                    <td className="px-4 py-3 font-mono text-neon-400">
                      {[
                        s.footworkAccuracy != null ? `Acc ${s.footworkAccuracy}%` : null,
                        s.postureScore != null ? `Posture ${s.postureScore}/100` : null,
                        s.avgReactionTimeMs != null ? `React ${Math.round(s.avgReactionTimeMs)}ms` : null,
                        s.courtCoveragePct != null ? `Cov ${s.courtCoveragePct}%` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{s.durationSeconds}s</td>
                    <td className="px-4 py-3 text-slate-400">
                      {new Date(s.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedSession(s)}
                          className="rounded-lg border border-slate-700 bg-obsidian-800 p-1.5 text-slate-300 hover:border-neon-500 hover:text-neon-400"
                          title="Inspect Report"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s.id)}
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                          title="Delete Session"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Session Inspection Modal */}
      {selectedSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="sport-card w-full max-w-2xl max-h-[85vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">
                  Session #{selectedSession.id} — {selectedSession.trainingType.replace('_', ' ')}
                </h3>
                <p className="text-xs text-slate-400">
                  {selectedSession.playerName} · {new Date(selectedSession.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSession(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-obsidian-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <DataSourceBadge dataSource={selectedSession.dataSource} />
              <span className="rounded-full border border-slate-700 bg-obsidian-850 px-2.5 py-1 text-xs text-slate-300">
                Difficulty: {selectedSession.difficulty}
              </span>
              <span className="rounded-full border border-slate-700 bg-obsidian-850 px-2.5 py-1 text-xs text-slate-300">
                Duration: {selectedSession.durationSeconds}s
              </span>
            </div>

            <div className="rounded-xl border border-slate-800 bg-obsidian-950 p-3 text-xs text-slate-200">
              <p className="text-[11px] uppercase font-bold text-neon-400 mb-1">Coaching Feedback</p>
              <p>{selectedSession.summaryFeedback || 'No feedback recorded.'}</p>
            </div>

            {parsedDetails && (
              <div className="rounded-xl border border-slate-800 bg-obsidian-950 p-3">
                <p className="text-[11px] uppercase font-bold text-slate-400 mb-2">
                  Detailed Java Analysis Payload
                </p>
                <pre className="text-[11px] text-slate-300 overflow-x-auto max-h-60">
                  {JSON.stringify(parsedDetails, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
