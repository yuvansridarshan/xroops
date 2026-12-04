package com.badminton.coach.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;

public final class ReactionDtos {

    private ReactionDtos() {
    }

    /**
     * A single reaction target trial.
     * reactionTimeMs is the separately measured movement initiation latency (nullable if initiation couldn't be detected).
     * totalReachTimeMs is the total time from target appearance to reaching the target zone.
     */
    public record ReactionTrialInput(
            String targetZone,
            double targetX,
            double targetY,
            Double reactionTimeMs,
            Double movementTimeMs,
            double totalReachTimeMs,
            boolean reached,
            boolean movementInitiationDetected,
            double trackingConfidence
    ) {
    }

    public record ReactionAnalysisRequest(
            Long playerId,
            String difficulty,
            String dataSource,
            int durationSeconds,
            @NotNull(message = "Trials list is required")
            @NotEmpty(message = "At least one reaction trial is required")
            List<ReactionTrialInput> trials,
            List<CoverageDtos.CourtPoint> movementTrack,
            boolean saveSession
    ) {
    }

    public record ReactionAnalysisResult(
            int totalTrials,
            int completedTrials,
            int initiationDetectedCount,
            double hitRatePct,
            Double averageReactionTimeMs,
            Double fastestReactionTimeMs,
            Double slowestReactionTimeMs,
            Double reactionConsistencyMs,
            double averageTotalReachTimeMs,
            double fastestTotalReachTimeMs,
            double slowestTotalReachTimeMs,
            String currentDifficulty,
            String recommendedNextDifficulty,
            double performanceScore,
            String dataSource,
            Double courtCoveragePct,
            List<String> feedback,
            Long savedSessionId
    ) {
    }
}
