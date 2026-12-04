package com.badminton.coach.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.Map;

public final class CoverageDtos {

    private CoverageDtos() {
    }

    /**
     * Real-world player position on a BWF badminton half-court:
     * x in [0.0, 6.1] meters (left sideline to right sideline)
     * y in [0.0, 6.7] meters (net = 0.0 to rear baseline = 6.7)
     */
    public record CourtPoint(
            double x,
            double y,
            long timestampMs,
            double confidence
    ) {
    }

    public record CourtCoverageRequest(
            Long playerId,
            String difficulty,
            String dataSource,
            int durationSeconds,
            @NotNull(message = "Movement points are required")
            @NotEmpty(message = "At least one movement point is required")
            List<CourtPoint> points,
            boolean saveSession
    ) {
    }

    public record ZoneCoverageMetric(
            String zoneId,
            String zoneLabel,
            int visitCount,
            double sharePct,
            String status // "FREQUENT", "BALANCED", "WEAK"
    ) {
    }

    public record HeatmapCell(
            int col,
            int row,
            double centerX,
            double centerY,
            int count,
            double intensity // 0.0 - 1.0
    ) {
    }

    public record CourtCoverageResult(
            double courtCoveragePct,
            double gridCoveragePct,
            double zoneBalancePct,
            double totalDistanceMeters,
            int validPointsCount,
            int discardedLowConfidenceCount,
            int gridCols,
            int gridRows,
            List<HeatmapCell> heatmapCells,
            Map<String, ZoneCoverageMetric> zoneBreakdown,
            List<String> frequentlyCoveredAreas,
            List<String> weakAreas,
            List<String> suggestions,
            String dataSource,
            Long savedSessionId
    ) {
    }
}
