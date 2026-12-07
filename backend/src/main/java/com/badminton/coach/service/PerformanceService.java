package com.badminton.coach.service;

import com.badminton.coach.analyzer.CourtCoverageAnalyzer;
import com.badminton.coach.analyzer.FootworkAnalyzer;
import com.badminton.coach.analyzer.PerformanceAnalyzer;
import com.badminton.coach.analyzer.PostureAnalyzer;
import com.badminton.coach.analyzer.ReactionTimeAnalyzer;
import com.badminton.coach.analyzer.VideoMatchAnalyzer;
import com.badminton.coach.database.DatabaseManager;
import com.badminton.coach.dto.CoverageDtos.CourtCoverageRequest;
import com.badminton.coach.dto.CoverageDtos.CourtCoverageResult;
import com.badminton.coach.dto.DashboardDtos.PerformanceDashboardReport;
import com.badminton.coach.dto.DashboardDtos.TrendPoint;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisRequest;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisResult;
import com.badminton.coach.dto.PlayerDtos.CreatePlayerRequest;
import com.badminton.coach.dto.PlayerDtos.UpdatePlayerRequest;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisRequest;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisResult;
import com.badminton.coach.dto.ReactionDtos.ReactionAnalysisRequest;
import com.badminton.coach.dto.ReactionDtos.ReactionAnalysisResult;
import com.badminton.coach.dto.VideoDtos.VideoAnalysisRequest;
import com.badminton.coach.dto.VideoDtos.VideoAnalysisResult;
import com.badminton.coach.exception.ResourceNotFoundException;
import com.badminton.coach.exception.ValidationException;
import com.badminton.coach.model.DataSourceType;
import com.badminton.coach.model.DifficultyLevel;
import com.badminton.coach.model.Player;
import com.badminton.coach.model.TrainingSession;
import com.badminton.coach.model.TrainingType;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Coordinates player management, polymorphic performance analyzers, SQLite persistence,
 * and aggregated dashboard reporting.
 */
@Service
public class PerformanceService {

    private static final DateTimeFormatter LABEL_FMT =
            DateTimeFormatter.ofPattern("MM-dd HH:mm").withZone(ZoneId.systemDefault());

    private final DatabaseManager databaseManager;
    private final FootworkAnalyzer footworkAnalyzer;
    private final PostureAnalyzer postureAnalyzer;
    private final ReactionTimeAnalyzer reactionTimeAnalyzer;
    private final CourtCoverageAnalyzer courtCoverageAnalyzer;
    private final VideoMatchAnalyzer videoMatchAnalyzer;
    private final ObjectMapper objectMapper;

    public PerformanceService(
            DatabaseManager databaseManager,
            FootworkAnalyzer footworkAnalyzer,
            PostureAnalyzer postureAnalyzer,
            ReactionTimeAnalyzer reactionTimeAnalyzer,
            CourtCoverageAnalyzer courtCoverageAnalyzer,
            VideoMatchAnalyzer videoMatchAnalyzer,
            ObjectMapper objectMapper
    ) {
        this.databaseManager = databaseManager;
        this.footworkAnalyzer = footworkAnalyzer;
        this.postureAnalyzer = postureAnalyzer;
        this.reactionTimeAnalyzer = reactionTimeAnalyzer;
        this.courtCoverageAnalyzer = courtCoverageAnalyzer;
        this.videoMatchAnalyzer = videoMatchAnalyzer;
        this.objectMapper = objectMapper;
    }

    public List<String> getRegisteredAnalyzers() {
        List<PerformanceAnalyzer<?, ?>> analyzers = List.of(
                footworkAnalyzer, postureAnalyzer, reactionTimeAnalyzer, courtCoverageAnalyzer, videoMatchAnalyzer
        );
        return analyzers.stream().map(PerformanceAnalyzer::getAnalyzerName).toList();
    }

    // ==================== PLAYER MANAGEMENT ====================

    public List<Player> listPlayers() {
        return databaseManager.findAllPlayers();
    }

    public Player getPlayer(Long id) {
        return databaseManager.findPlayerById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Player not found with id: " + id));
    }

    public Player createPlayer(CreatePlayerRequest req) {
        Player p = new Player();
        p.setName(req.name());
        p.setSkillLevel(req.skillLevel());
        p.setDominantHand(req.dominantHand());
        p.setHeightCm(req.heightCm());
        p.setPreferredDifficulty(req.preferredDifficulty());
        return databaseManager.createPlayer(p);
    }

    public Player updatePlayer(Long id, UpdatePlayerRequest req) {
        Player existing = getPlayer(id);
        existing.setName(req.name());
        existing.setSkillLevel(req.skillLevel());
        existing.setDominantHand(req.dominantHand());
        existing.setHeightCm(req.heightCm());
        existing.setPreferredDifficulty(req.preferredDifficulty());
        databaseManager.updatePlayer(existing);
        return existing;
    }

    public void deletePlayer(Long id) {
        List<Player> all = databaseManager.findAllPlayers();
        if (all.size() <= 1) {
            throw new ValidationException("Cannot delete the last remaining player profile.");
        }
        if (!databaseManager.deletePlayer(id)) {
            throw new ResourceNotFoundException("Player not found with id: " + id);
        }
    }

    // ==================== MODULE ANALYSES ====================

    public FootworkAnalysisResult analyzeFootwork(FootworkAnalysisRequest request) {
        FootworkAnalysisResult result = footworkAnalyzer.analyze(request);

        Double coveragePct = null;
        if (request.movementTrack() != null && !request.movementTrack().isEmpty()) {
            CourtCoverageResult cov = courtCoverageAnalyzer.analyze(new CourtCoverageRequest(
                    request.playerId(), request.difficulty(), request.dataSource(),
                    request.durationSeconds(), request.movementTrack(), false
            ));
            if (cov.validPointsCount() > 0) {
                coveragePct = cov.courtCoveragePct();
            }
        }

        Long savedId = null;
        if (request.saveSession()) {
            Long playerId = resolvePlayerId(request.playerId());
            TrainingSession session = new TrainingSession();
            session.setPlayerId(playerId);
            session.setTrainingType(TrainingType.FOOTWORK);
            session.setDifficulty(DifficultyLevel.fromString(result.difficulty()));
            session.setDataSource(DataSourceType.fromString(result.dataSource()));
            session.setDurationSeconds(Math.max(0, request.durationSeconds()));
            session.setFootworkAccuracy(result.accuracyPct());
            session.setCourtCoveragePct(coveragePct);
            session.setSummaryFeedback(String.join(" ", result.feedback()));
            session.setDetailsJson(toJson(result));
            savedId = databaseManager.saveSession(session).getId();
        }

        return new FootworkAnalysisResult(
                result.accuracyPct(),
                result.spatialPrecisionScore(),
                result.compositeScore(),
                result.totalAttempts(),
                result.successfulHits(),
                result.lowConfidenceSkipped(),
                result.avgTimeToReachMs(),
                result.avgDistanceErrorMeters(),
                result.difficulty(),
                result.dataSource(),
                result.directionBreakdown(),
                coveragePct,
                result.feedback(),
                savedId
        );
    }

    public PostureAnalysisResult analyzePosture(PostureAnalysisRequest request) {
        PostureAnalysisResult result = postureAnalyzer.analyze(request);

        Long savedId = null;
        if (request.saveSession() && result.validMeasurement()) {
            Long playerId = resolvePlayerId(request.playerId());
            TrainingSession session = new TrainingSession();
            session.setPlayerId(playerId);
            session.setTrainingType(TrainingType.POSTURE);
            session.setDifficulty(DifficultyLevel.fromString(request.difficulty()));
            session.setDataSource(DataSourceType.fromString(result.dataSource()));
            session.setDurationSeconds(Math.max(0, request.durationSeconds()));
            session.setPostureScore(result.postureScore());
            session.setSummaryFeedback(String.join(" ", result.corrections()));
            session.setDetailsJson(toJson(result));
            savedId = databaseManager.saveSession(session).getId();
        }

        return new PostureAnalysisResult(
                result.stanceType(),
                result.postureScore(),
                result.trackingQuality(),
                result.averageConfidence(),
                result.validMeasurement(),
                result.evaluatedJointCount(),
                result.totalFramesAnalyzed(),
                result.dataSource(),
                result.jointEvaluations(),
                result.corrections(),
                result.strengths(),
                savedId
        );
    }

    public ReactionAnalysisResult analyzeReaction(ReactionAnalysisRequest request) {
        ReactionAnalysisResult result = reactionTimeAnalyzer.analyze(request);

        Double coveragePct = null;
        if (request.movementTrack() != null && !request.movementTrack().isEmpty()) {
            CourtCoverageResult cov = courtCoverageAnalyzer.analyze(new CourtCoverageRequest(
                    request.playerId(), request.difficulty(), request.dataSource(),
                    request.durationSeconds(), request.movementTrack(), false
            ));
            if (cov.validPointsCount() > 0) {
                coveragePct = cov.courtCoveragePct();
            }
        }

        Long savedId = null;
        if (request.saveSession() && result.totalTrials() > 0) {
            Long playerId = resolvePlayerId(request.playerId());
            TrainingSession session = new TrainingSession();
            session.setPlayerId(playerId);
            session.setTrainingType(TrainingType.REACTION);
            session.setDifficulty(DifficultyLevel.fromString(result.currentDifficulty()));
            session.setDataSource(DataSourceType.fromString(result.dataSource()));
            session.setDurationSeconds(Math.max(0, request.durationSeconds()));
            // Store separately measured reaction time when available, otherwise total reach time
            Double primaryReaction = result.averageReactionTimeMs() != null
                    ? result.averageReactionTimeMs()
                    : result.averageTotalReachTimeMs();
            Double fastestReaction = result.fastestReactionTimeMs() != null
                    ? result.fastestReactionTimeMs()
                    : result.fastestTotalReachTimeMs();
            Double slowestReaction = result.slowestReactionTimeMs() != null
                    ? result.slowestReactionTimeMs()
                    : result.slowestTotalReachTimeMs();

            session.setAvgReactionTimeMs(primaryReaction);
            session.setFastestReactionTimeMs(fastestReaction);
            session.setSlowestReactionTimeMs(slowestReaction);
            session.setCourtCoveragePct(coveragePct);
            session.setSummaryFeedback(String.join(" ", result.feedback()));
            session.setDetailsJson(toJson(result));
            savedId = databaseManager.saveSession(session).getId();
        }

        return new ReactionAnalysisResult(
                result.totalTrials(),
                result.completedTrials(),
                result.initiationDetectedCount(),
                result.hitRatePct(),
                result.averageReactionTimeMs(),
                result.fastestReactionTimeMs(),
                result.slowestReactionTimeMs(),
                result.reactionConsistencyMs(),
                result.averageTotalReachTimeMs(),
                result.fastestTotalReachTimeMs(),
                result.slowestTotalReachTimeMs(),
                result.currentDifficulty(),
                result.recommendedNextDifficulty(),
                result.performanceScore(),
                result.dataSource(),
                coveragePct,
                result.feedback(),
                savedId
        );
    }

    public CourtCoverageResult analyzeCourtCoverage(CourtCoverageRequest request) {
        CourtCoverageResult result = courtCoverageAnalyzer.analyze(request);

        Long savedId = null;
        if (request.saveSession() && result.validPointsCount() > 0) {
            Long playerId = resolvePlayerId(request.playerId());
            TrainingSession session = new TrainingSession();
            session.setPlayerId(playerId);
            session.setTrainingType(TrainingType.COURT_COVERAGE);
            session.setDifficulty(DifficultyLevel.fromString(request.difficulty()));
            session.setDataSource(DataSourceType.fromString(result.dataSource()));
            session.setDurationSeconds(Math.max(0, request.durationSeconds()));
            session.setCourtCoveragePct(result.courtCoveragePct());
            session.setSummaryFeedback(String.join(" ", result.suggestions()));
            session.setDetailsJson(toJson(result));
            savedId = databaseManager.saveSession(session).getId();
        }

        return new CourtCoverageResult(
                result.courtCoveragePct(),
                result.gridCoveragePct(),
                result.zoneBalancePct(),
                result.totalDistanceMeters(),
                result.validPointsCount(),
                result.discardedLowConfidenceCount(),
                result.gridCols(),
                result.gridRows(),
                result.heatmapCells(),
                result.zoneBreakdown(),
                result.frequentlyCoveredAreas(),
                result.weakAreas(),
                result.suggestions(),
                result.dataSource(),
                savedId
        );
    }

    public VideoAnalysisResult analyzeVideo(VideoAnalysisRequest request) {
        VideoAnalysisResult result = videoMatchAnalyzer.analyze(request);

        Long savedId = null;
        if (request.saveSession() && result.validFramesCount() > 0) {
            Long playerId = resolvePlayerId(request.playerId());
            TrainingSession session = new TrainingSession();
            session.setPlayerId(playerId);
            session.setTrainingType(TrainingType.VIDEO_ANALYSIS);
            session.setDifficulty(DifficultyLevel.fromString(request.difficulty()));
            session.setDataSource(DataSourceType.fromString(result.dataSource()));
            session.setDurationSeconds(Math.max(1, request.videoDurationSeconds()));
            session.setPostureScore(result.postureScore());
            session.setCourtCoveragePct(result.recoveryBalanceScore());
            session.setSummaryFeedback(String.join(" ", videoMatchAnalyzer.generateCoachingFeedback(result)));
            session.setDetailsJson(toJson(result));
            savedId = databaseManager.saveSession(session).getId();
        }

        return new VideoAnalysisResult(
                result.videoTitle(),
                result.overallScore(),
                result.playingStyle(),
                result.playingStyleSummary(),
                result.totalFramesAnalyzed(),
                result.validFramesCount(),
                result.lowConfidenceFramesCount(),
                result.averageConfidence(),
                result.postureScore(),
                result.movementActivityScore(),
                result.recoveryBalanceScore(),
                result.actionBreakdown(),
                result.mistakes(),
                result.strengths(),
                result.practicePlan(),
                result.dataSource(),
                savedId
        );
    }

    // ==================== SESSIONS & DASHBOARD REPORTING ====================

    public List<TrainingSession> listSessions(Long playerId, String trainingType, String dataSource) {
        return databaseManager.findSessions(playerId, trainingType, dataSource);
    }

    public TrainingSession getSession(Long id) {
        return databaseManager.findSessionById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Training session not found with id: " + id));
    }

    public void deleteSession(Long id) {
        if (!databaseManager.deleteSession(id)) {
            throw new ResourceNotFoundException("Training session not found with id: " + id);
        }
    }

    public PerformanceDashboardReport buildDashboardReport(Long playerId, String dataSourceFilter) {
        String filter = (dataSourceFilter == null || dataSourceFilter.isBlank())
                ? "ALL"
                : dataSourceFilter.trim().toUpperCase();

        String playerName = "All Players";
        if (playerId != null) {
            playerName = getPlayer(playerId).getName();
        }

        List<TrainingSession> sessions = databaseManager.findSessions(playerId, null, filter);

        int totalDuration = 0;
        int cameraCount = 0;
        int simulatedCount = 0;

        List<Double> footworkVals = new ArrayList<>();
        List<Double> postureVals = new ArrayList<>();
        List<Double> reactionVals = new ArrayList<>();
        List<Double> coverageVals = new ArrayList<>();
        Double bestReaction = null;

        Map<String, Integer> byType = new LinkedHashMap<>();
        for (TrainingType t : TrainingType.values()) {
            byType.put(t.name(), 0);
        }

        for (TrainingSession s : sessions) {
            totalDuration += s.getDurationSeconds();
            if (s.getDataSource() == DataSourceType.CAMERA) {
                cameraCount++;
            } else {
                simulatedCount++;
            }
            byType.merge(s.getTrainingType().name(), 1, Integer::sum);

            if (s.getFootworkAccuracy() != null) footworkVals.add(s.getFootworkAccuracy());
            if (s.getPostureScore() != null) postureVals.add(s.getPostureScore());
            if (s.getAvgReactionTimeMs() != null) reactionVals.add(s.getAvgReactionTimeMs());
            if (s.getFastestReactionTimeMs() != null) {
                bestReaction = (bestReaction == null)
                        ? s.getFastestReactionTimeMs()
                        : Math.min(bestReaction, s.getFastestReactionTimeMs());
            }
            if (s.getCourtCoveragePct() != null) coverageVals.add(s.getCourtCoveragePct());
        }

        Double avgFootwork = avgOrNull(footworkVals);
        Double avgPosture = avgOrNull(postureVals);
        Double avgReaction = avgOrNull(reactionVals);
        Double avgCoverage = avgOrNull(coverageVals);

        // Chronological order for trend charts (oldest -> newest, up to last 25 sessions)
        List<TrainingSession> chronological = new ArrayList<>(sessions);
        Collections.reverse(chronological);
        int start = Math.max(0, chronological.size() - 25);
        List<TrendPoint> trend = new ArrayList<>();
        for (int i = start; i < chronological.size(); i++) {
            TrainingSession s = chronological.get(i);
            trend.add(new TrendPoint(
                    s.getId(),
                    LABEL_FMT.format(s.getCreatedAt()),
                    s.getTrainingType().name(),
                    s.getDataSource().name(),
                    s.getFootworkAccuracy(),
                    s.getPostureScore(),
                    s.getAvgReactionTimeMs(),
                    s.getCourtCoveragePct()
            ));
        }

        List<String> highlights = buildHighlights(sessions.size(), avgFootwork, avgPosture, avgReaction, avgCoverage, cameraCount, simulatedCount);
        List<TrainingSession> recent = sessions.subList(0, Math.min(10, sessions.size()));

        return new PerformanceDashboardReport(
                playerId,
                playerName,
                filter,
                sessions.size(),
                cameraCount,
                simulatedCount,
                avgFootwork,
                avgPosture,
                avgReaction,
                bestReaction != null ? round2(bestReaction) : null,
                avgCoverage,
                totalDuration,
                byType,
                trend,
                recent,
                highlights
        );
    }

    private List<String> buildHighlights(
            int total,
            Double avgFootwork,
            Double avgPosture,
            Double avgReaction,
            Double avgCoverage,
            int cameraCount,
            int simulatedCount
    ) {
        List<String> notes = new ArrayList<>();
        if (total == 0) {
            notes.add("No training sessions recorded yet. Start an XR Footwork, Posture, Reaction, or Court Coverage drill to populate analytics.");
            return notes;
        }
        if (avgFootwork != null) {
            notes.add("Average six-direction footwork accuracy is " + avgFootwork + "%.");
        }
        if (avgPosture != null) {
            notes.add("Average AI posture biomechanics score is " + avgPosture + "/100.");
        }
        if (avgReaction != null) {
            notes.add("Average reaction speed is " + Math.round(avgReaction) + " ms.");
        }
        if (avgCoverage != null) {
            notes.add("Average court coverage stands at " + avgCoverage + "%.");
        }
        if (simulatedCount > 0 && cameraCount == 0) {
            notes.add("Current records are from Demonstration Mode (SIMULATED). Run live camera drills to record real-court metrics.");
        }
        return notes;
    }

    private Long resolvePlayerId(Long requestedId) {
        if (requestedId != null && requestedId > 0) {
            return getPlayer(requestedId).getId();
        }
        List<Player> players = databaseManager.findAllPlayers();
        if (players.isEmpty()) {
            throw new ResourceNotFoundException("No player profiles exist.");
        }
        return players.get(0).getId();
    }

    private Double avgOrNull(List<Double> values) {
        if (values.isEmpty()) {
            return null;
        }
        double sum = 0.0;
        for (double v : values) sum += v;
        return round2(sum / values.size());
    }

    private double round2(double val) {
        return Math.round(val * 100.0) / 100.0;
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (JsonProcessingException ex) {
            return "{}";
        }
    }
}
