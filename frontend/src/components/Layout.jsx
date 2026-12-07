import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Home,
  Video,
  Footprints,
  ScanEye,
  Zap,
  Map as MapIcon,
  BarChart3,
  History,
  Settings,
  User,
  Radio,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const NAV_ITEMS = [
  { to: '/', label: 'Home', shortLabel: 'Home', icon: Home },
  { to: '/video-analysis', label: 'Video Coach', shortLabel: 'Video AI', icon: Video },
  { to: '/xr-footwork', label: 'XR Footwork', shortLabel: 'XR Drill', icon: Footprints },
  { to: '/posture', label: 'AI Posture', shortLabel: 'Posture', icon: ScanEye },
  { to: '/reaction', label: 'Reaction', shortLabel: 'Reaction', icon: Zap },
  { to: '/coverage', label: 'Court Coverage', shortLabel: 'Heatmap', icon: MapIcon },
  { to: '/dashboard', label: 'Dashboard', shortLabel: 'Stats', icon: BarChart3 },
  { to: '/history', label: 'History', shortLabel: 'History', icon: History },
  { to: '/settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export default function Layout({ children }) {
  const { players, activePlayer, setActivePlayerId, backendStatus } = useApp();

  return (
    <div className="min-h-screen bg-obsidian-950 text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 bg-obsidian-900/95 backdrop-blur-xl z-30">
        <div className="px-5 py-5 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-neon-500/15 border border-neon-500/50 flex items-center justify-center shadow-neon">
              <Footprints className="h-5 w-5 text-neon-500" />
            </div>
            <div>
              <p className="font-display text-base font-bold tracking-wider text-white leading-tight">
                SMASH<span className="text-neon-500">XR</span>
              </p>
              <p className="text-[11px] text-slate-400">XR + AI Badminton Coach</p>
            </div>
          </div>
        </div>

        {/* Active Player Selector */}
        <div className="px-4 py-3 border-b border-slate-800/70">
          <label className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1.5 mb-1.5">
            <User className="h-3.5 w-3.5 text-neon-500" />
            Active Athlete
          </label>
          <select
            value={activePlayer?.id || ''}
            onChange={(e) => setActivePlayerId(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-700 bg-obsidian-850 px-2.5 py-2 text-xs font-medium text-slate-100 focus:border-neon-500 focus:outline-none"
          >
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.skillLevel})
              </option>
            ))}
          </select>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-neon-500/15 text-neon-400 border border-neon-500/40 shadow-neon'
                    : 'text-slate-400 hover:bg-obsidian-800 hover:text-slate-100 border border-transparent'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Backend status footer */}
        <div className="p-4 border-t border-slate-800/80 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-slate-400">
              <Radio
                className={`h-3.5 w-3.5 ${
                  backendStatus.online ? 'text-neon-500 animate-pulse' : 'text-rose-400'
                }`}
              />
              Java Backend
            </span>
            <span
              className={`font-semibold ${
                backendStatus.online ? 'text-neon-400' : 'text-rose-400'
              }`}
            >
              {backendStatus.online
                ? backendStatus.mode === 'static'
                  ? 'Static Preview'
                  : `Java ${backendStatus.runtime || '21'}`
                : 'Offline'}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-obsidian-900/95 backdrop-blur-md px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-neon-500/15 border border-neon-500/40 flex items-center justify-center">
            <Footprints className="h-4 w-4 text-neon-500" />
          </div>
          <div>
            <p className="font-display text-sm font-bold tracking-wider text-white">
              SMASH<span className="text-neon-500">XR</span>
            </p>
            <p className="text-[10px] text-slate-400">
              {backendStatus.online
                ? backendStatus.mode === 'static'
                  ? 'GitHub Pages Static Mode'
                  : 'Java API Connected'
                : 'Backend Offline'}
            </p>
          </div>
        </div>

        <select
          aria-label="Active Player"
          value={activePlayer?.id || ''}
          onChange={(e) => setActivePlayerId(Number(e.target.value))}
          className="max-w-[150px] rounded-lg border border-slate-700 bg-obsidian-850 px-2 py-1.5 text-xs text-slate-100 focus:border-neon-500 focus:outline-none"
        >
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-8">
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">{children}</div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-obsidian-900/95 backdrop-blur-xl px-1 py-1.5">
        <div className="grid grid-cols-5 gap-1">
          {[NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[3], NAV_ITEMS[6]].map(
            ({ to, shortLabel, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium transition-colors ${
                    isActive ? 'text-neon-400 bg-neon-500/10' : 'text-slate-400'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                <span>{shortLabel}</span>
              </NavLink>
            )
          )}
        </div>
      </nav>
    </div>
  );
}
