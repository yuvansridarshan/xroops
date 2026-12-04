package com.badminton.coach.dto;

import com.badminton.coach.model.TrainingSession;

import java.util.List;
import java.util.Map;

public final class DashboardDtos {

    private DashboardDtos() {
    }

    public record TrendPoint(
            Long sessionId,
            String dateLabel,
            String trainingType,
            String dataSource,
            Double footworkAccuracy,
            Double postureScore,
            Double avgReactionTimeMs,
            Double courtCoveragePct
    ) {
    }

    public record PerformanceDashboardReport(
            Long playerId,
            String playerName,
            String dataSourceFilter,
            int totalSessions,
            int cameraSessions,
            int simulatedSessions,
            Double averageFootworkAccuracy,
            Double averagePostureScore,
            Double averageReactionTimeMs,
            Double bestReactionTimeMs,
            Double averageCourtCoveragePct,
            int totalTrainingDurationSeconds,
            Map<String, Integer> sessionsByType,
            List<TrendPoint> improvementTrend,
            List<TrainingSession> recentSessions,
            List<String> coachingHighlights
    ) {
    }
}
