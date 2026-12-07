import React from 'react';
import { BrowserRouter, HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import Layout from './components/Layout';
import HomePage from './pages/HomePage';
import VideoAnalysisPage from './pages/VideoAnalysisPage';
import ArFootworkPage from './pages/ArFootworkPage';
import PostureAnalysisPage from './pages/PostureAnalysisPage';
import ReactionTrainerPage from './pages/ReactionTrainerPage';
import CourtCoveragePage from './pages/CourtCoveragePage';
import DashboardPage from './pages/DashboardPage';
import HistoryPage from './pages/HistoryPage';
import SettingsPage from './pages/SettingsPage';

const isGitHubPages =
  import.meta.env.VITE_GITHUB_PAGES === 'true' ||
  (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io'));
const Router = isGitHubPages ? HashRouter : BrowserRouter;

export default function App() {
  return (
    <AppProvider>
      <Router>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/video-analysis" element={<VideoAnalysisPage />} />
            <Route path="/xr-footwork" element={<ArFootworkPage />} />
            <Route path="/ar-footwork" element={<Navigate to="/xr-footwork" replace />} />
            <Route path="/posture" element={<PostureAnalysisPage />} />
            <Route path="/reaction" element={<ReactionTrainerPage />} />
            <Route path="/coverage" element={<CourtCoveragePage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </Router>
    </AppProvider>
  );
}
