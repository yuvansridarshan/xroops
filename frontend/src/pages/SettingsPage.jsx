import React, { useState } from 'react';
import {
  UserPlus,
  Trash2,
  Save,
  Volume2,
  Camera,
  RotateCcw,
  Smartphone,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { coachApi } from '../api/client';

export default function SettingsPage() {
  const {
    players,
    activePlayer,
    setActivePlayerId,
    refreshBackendAndPlayers,
    settings,
    updateSettings,
    resetCalibration,
  } = useApp();

  const [newPlayer, setNewPlayer] = useState({
    name: '',
    skillLevel: 'INTERMEDIATE',
    dominantHand: 'RIGHT',
    heightCm: 175,
    preferredDifficulty: 'INTERMEDIATE',
  });
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleCreatePlayer = async (e) => {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');
    try {
      const created = await coachApi.createPlayer({
        ...newPlayer,
        heightCm: Number(newPlayer.heightCm),
      });
      await refreshBackendAndPlayers();
      setActivePlayerId(created.id);
      setNewPlayer({
        name: '',
        skillLevel: 'INTERMEDIATE',
        dominantHand: 'RIGHT',
        heightCm: 175,
        preferredDifficulty: 'INTERMEDIATE',
      });
      setStatusMsg(`Created athlete profile "${created.name}" in SQLite!`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleDeletePlayer = async (id, name) => {
    setStatusMsg('');
    setErrorMsg('');
    try {
      await coachApi.deletePlayer(id);
      await refreshBackendAndPlayers();
      setStatusMsg(`Deleted player "${name}".`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Settings & Athletes</h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Manage player profiles in SQLite, configure camera/audio coaching preferences, and smartphone LAN setup.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-neon-500/40 bg-neon-500/10 px-4 py-3 text-xs text-neon-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Player Management (SQLite via Java API) */}
        <div className="sport-card p-5 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-neon-400 flex items-center gap-2">
            <UserPlus className="h-4 w-4" />
            Athlete Profiles (SQLite Database)
          </h2>

          <div className="space-y-2">
            {players.map((p) => (
              <div
                key={p.id}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                  activePlayer?.id === p.id
                    ? 'border-neon-500/50 bg-neon-500/10'
                    : 'border-slate-800 bg-obsidian-850'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActivePlayerId(p.id)}
                  className="text-left flex-1"
                >
                  <p className="font-bold text-white">{p.name}</p>
                  <p className="text-slate-400">
                    {p.skillLevel} · {p.dominantHand}-handed · {p.heightCm} cm · Default {p.preferredDifficulty}
                  </p>
                </button>
                {players.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeletePlayer(p.id, p.name)}
                    className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                    title="Delete player"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleCreatePlayer} className="space-y-3 border-t border-slate-800 pt-4 text-xs">
            <p className="font-semibold text-slate-300">Add New Athlete Profile</p>
            <input
              type="text"
              required
              placeholder="Player Name (e.g. Rohan)"
              value={newPlayer.name}
              onChange={(e) => setNewPlayer((p) => ({ ...p, name: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-obsidian-950 px-3 py-2 text-slate-100 focus:border-neon-500 focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={newPlayer.skillLevel}
                onChange={(e) => setNewPlayer((p) => ({ ...p, skillLevel: e.target.value }))}
                className="rounded-xl border border-slate-700 bg-obsidian-950 px-3 py-2 text-slate-100"
              >
                <option value="BEGINNER">Skill: Beginner</option>
                <option value="INTERMEDIATE">Skill: Intermediate</option>
                <option value="ADVANCED">Skill: Advanced</option>
              </select>
              <select
                value={newPlayer.dominantHand}
                onChange={(e) => setNewPlayer((p) => ({ ...p, dominantHand: e.target.value }))}
                className="rounded-xl border border-slate-700 bg-obsidian-950 px-3 py-2 text-slate-100"
              >
                <option value="RIGHT">Right-Handed</option>
                <option value="LEFT">Left-Handed</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                min="100"
                max="240"
                value={newPlayer.heightCm}
                onChange={(e) => setNewPlayer((p) => ({ ...p, heightCm: e.target.value }))}
                placeholder="Height (cm)"
                className="rounded-xl border border-slate-700 bg-obsidian-950 px-3 py-2 text-slate-100"
              />
              <select
                value={newPlayer.preferredDifficulty}
                onChange={(e) => setNewPlayer((p) => ({ ...p, preferredDifficulty: e.target.value }))}
                className="rounded-xl border border-slate-700 bg-obsidian-950 px-3 py-2 text-slate-100"
              >
                <option value="BEGINNER">Drill: Beginner</option>
                <option value="INTERMEDIATE">Drill: Intermediate</option>
                <option value="ADVANCED">Drill: Advanced</option>
              </select>
            </div>
            <button type="submit" className="btn-neon w-full text-xs">
              <Save className="h-4 w-4" />
              Create Player Profile
            </button>
          </form>
        </div>

        {/* Camera, Audio & Calibration Preferences */}
        <div className="space-y-5">
          <div className="sport-card p-5 space-y-4 text-xs">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-neon-500" />
              Coaching & Tracking Preferences
            </h2>

            <label className="flex items-center justify-between py-1">
              <span className="text-slate-200">Enable Audio Beep Feedback</span>
              <input
                type="checkbox"
                checked={settings.audioEnabled}
                onChange={(e) => updateSettings({ audioEnabled: e.target.checked })}
                className="h-4 w-4 accent-neon-500"
              />
            </label>

            <label className="flex items-center justify-between py-1">
              <span className="text-slate-200">Enable Spoken Voice Cues (TTS)</span>
              <input
                type="checkbox"
                checked={settings.voiceCuesEnabled}
                onChange={(e) => updateSettings({ voiceCuesEnabled: e.target.checked })}
                className="h-4 w-4 accent-neon-500"
              />
            </label>

            <label className="flex items-center justify-between py-1">
              <span className="text-slate-200">Show Court Safety Placement Banner</span>
              <input
                type="checkbox"
                checked={settings.showSafetyNotice}
                onChange={(e) => updateSettings({ showSafetyNotice: e.target.checked })}
                className="h-4 w-4 accent-neon-500"
              />
            </label>

            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between">
                <span className="text-slate-200">MediaPipe Landmark Confidence Threshold</span>
                <span className="font-mono text-neon-400">
                  {Math.round(settings.confidenceThreshold * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.35"
                max="0.80"
                step="0.05"
                value={settings.confidenceThreshold}
                onChange={(e) =>
                  updateSettings({ confidenceThreshold: Number(e.target.value) })
                }
                className="w-full accent-neon-500"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-slate-200 flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5 text-neon-400" />
                Preferred Smartphone Camera
              </span>
              <select
                value={settings.facingMode}
                onChange={(e) => updateSettings({ facingMode: e.target.value })}
                className="rounded-lg border border-slate-700 bg-obsidian-950 px-2.5 py-1.5 text-slate-100"
              >
                <option value="environment">Rear Camera (Court View)</option>
                <option value="user">Front Camera (Self View)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                resetCalibration();
                setStatusMsg('Court calibration corners reset to default perspective.');
              }}
              className="btn-secondary w-full text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Saved Court Calibration
            </button>
          </div>

          <div className="sport-card p-5 space-y-2 text-xs">
            <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
              <Smartphone className="h-4 w-4" />
              Accessing on Android Smartphone
            </h2>
            <p className="text-slate-300 leading-relaxed">
              Mobile browsers require <strong>HTTPS</strong> to grant camera and WebXR permissions over Wi-Fi.
              Run the frontend with HTTPS enabled (<code>$env:VITE_HTTPS="true"; npm run dev</code>) and open{' '}
              <code>https://&lt;YOUR-PC-IP&gt;:5173</code> on your phone on the same Wi-Fi network. Accept the local self-signed dev certificate, place the phone 2.5–3.5m behind the baseline, and calibrate the 4 court corners.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
