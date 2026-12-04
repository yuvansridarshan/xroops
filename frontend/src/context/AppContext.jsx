import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { coachApi } from '../api/client';
import { DEFAULT_CALIBRATION_CORNERS } from '../utils/courtGeometry';
import { audioCoach } from '../utils/audioCoach';
import { checkCameraSecurityContext, checkWebXrSupport } from '../utils/mediaPipePose';

const AppContext = createContext(null);

const STORAGE_SETTINGS_KEY = 'badminton_coach_settings_v1';
const STORAGE_CALIBRATION_KEY = 'badminton_coach_calibration_v1';

const DEFAULT_SETTINGS = {
  audioEnabled: true,
  voiceCuesEnabled: true,
  confidenceThreshold: 0.5,
  facingMode: 'environment',
  showSafetyNotice: true,
  defaultDifficulty: 'INTERMEDIATE',
};

export function AppProvider({ children }) {
  const [players, setPlayers] = useState([]);
  const [activePlayerId, setActivePlayerId] = useState(null);
  const [backendStatus, setBackendStatus] = useState({ online: false, runtime: null, analyzers: [] });
  const [loadingPlayers, setLoadingPlayers] = useState(true);
  const [webXrInfo, setWebXrInfo] = useState({ supported: false, reason: 'Checking WebXR...' });
  const [cameraSecurity] = useState(() => checkCameraSecurityContext());

  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SETTINGS_KEY);
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [calibrationCorners, setCalibrationCorners] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CALIBRATION_KEY);
      const parsed = saved ? JSON.parse(saved) : null;
      return Array.isArray(parsed) && parsed.length === 4 ? parsed : DEFAULT_CALIBRATION_CORNERS;
    } catch {
      return DEFAULT_CALIBRATION_CORNERS;
    }
  });

  // Latest live movement track shared with Court Coverage Analysis page
  const [latestMovementTrack, setLatestMovementTrack] = useState([]);

  useEffect(() => {
    audioCoach.setConfig({
      enabled: settings.audioEnabled,
      voiceEnabled: settings.voiceCuesEnabled,
    });
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const updateCalibration = useCallback((corners) => {
    setCalibrationCorners(corners);
    try {
      localStorage.setItem(STORAGE_CALIBRATION_KEY, JSON.stringify(corners));
    } catch {
      // ignore
    }
  }, []);

  const resetCalibration = useCallback(() => {
    updateCalibration(DEFAULT_CALIBRATION_CORNERS);
  }, [updateCalibration]);

  const refreshBackendAndPlayers = useCallback(async () => {
    setLoadingPlayers(true);
    try {
      const [health, list] = await Promise.all([coachApi.health(), coachApi.getPlayers()]);
      setBackendStatus({
        online: true,
        mode: health.mode || 'java',
        runtime: health.runtime,
        analyzers: health.analyzers || [],
      });
      setPlayers(list || []);
      setActivePlayerId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        return list?.[0]?.id ?? null;
      });
    } catch {
      setBackendStatus({ online: false, runtime: null, analyzers: [] });
    } finally {
      setLoadingPlayers(false);
    }
  }, []);

  useEffect(() => {
    refreshBackendAndPlayers();
    checkWebXrSupport().then(setWebXrInfo);
  }, [refreshBackendAndPlayers]);

  const activePlayer = players.find((p) => p.id === activePlayerId) || players[0] || null;

  const updateSettings = useCallback((patch) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  return (
    <AppContext.Provider
      value={{
        players,
        activePlayer,
        activePlayerId: activePlayer?.id ?? null,
        setActivePlayerId,
        refreshBackendAndPlayers,
        backendStatus,
        loadingPlayers,
        webXrInfo,
        cameraSecurity,
        settings,
        updateSettings,
        calibrationCorners,
        updateCalibration,
        resetCalibration,
        latestMovementTrack,
        setLatestMovementTrack,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
