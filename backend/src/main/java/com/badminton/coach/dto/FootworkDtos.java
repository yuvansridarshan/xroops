package com.badminton.coach.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.Map;

public final class FootworkDtos {

    private FootworkDtos() {
    }

    /**
     * A single footwork target step recorded in real-world court coordinates (meters).
     * BWF half-court: width X in [0, 6.1], length Y in [0, 6.7] (Y=0 is net, Y=6.7 is back baseline).
     */
    public record FootworkStepInput(
            String direction,
            double targetX,
            double targetY,
            Double actualX,
            Double actualY,
            boolean reached,
            long timeToReachMs,
            double trackingConfidence
    ) {
    }

    public record FootworkAnalysisRequest(
            Long playerId,
            String difficulty,
            String dataSource,
            int durationSeconds,
            @NotNull(message = "Steps list is required")
            @NotEmpty(message = "At least one footwork step is required")
            List<FootworkStepInput> steps,
            List<CoverageDtos.CourtPoint> movementTrack,
            boolean saveSession
    ) {
    }

    public record DirectionStat(
            String direction,
            int attempts,
            int hits,
            double accuracyPct,
            double avgTimeMs,
            double avgErrorMeters
    ) {
    }

    public record FootworkAnalysisResult(
            double accuracyPct,
            double spatialPrecisionScore,
            double compositeScore,
            int totalAttempts,
            int successfulHits,
            int lowConfidenceSkipped,
            double avgTimeToReachMs,
            double avgDistanceErrorMeters,
            String difficulty,
            String dataSource,
            Map<String, DirectionStat> directionBreakdown,
            Double courtCoveragePct,
            List<String> feedback,
            Long savedSessionId
    ) {
    }
}
