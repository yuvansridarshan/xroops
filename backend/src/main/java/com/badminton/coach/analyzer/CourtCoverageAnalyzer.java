package com.badminton.coach.analyzer;

import com.badminton.coach.dto.CoverageDtos.CourtCoverageRequest;
import com.badminton.coach.dto.CoverageDtos.CourtCoverageResult;
import com.badminton.coach.dto.CoverageDtos.CourtPoint;
import com.badminton.coach.dto.CoverageDtos.HeatmapCell;
import com.badminton.coach.dto.CoverageDtos.ZoneCoverageMetric;
import com.badminton.coach.exception.ValidationException;
import com.badminton.coach.model.DataSourceType;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Analyzes spatial player movement across a standard BWF half-court (6.1m x 6.7m),
 * producing heatmap grid intensities, zone distribution, coverage percentage, and suggestions.
 */
@Component
public class CourtCoverageAnalyzer extends PerformanceAnalyzer<CourtCoverageRequest, CourtCoverageResult> {

    public static final int GRID_COLS = 6;
    public static final int GRID_ROWS = 7;

    private static final Map<String, String> ZONE_LABELS = Map.of(
            "FRONT_LEFT", "Front-Left Net",
            "FRONT_RIGHT", "Front-Right Net",
            "MID_LEFT", "Mid-Court Left",
            "MID_RIGHT", "Mid-Court Right",
            "CENTER_BASE", "Center Base",
            "REAR_LEFT", "Rear-Left Backhand",
            "REAR_RIGHT", "Rear-Right Forehand"
    );

    @Override
    public String getAnalyzerName() {
        return "CourtCoverageAnalyzer";
    }

    @Override
    protected void validateInput(CourtCoverageRequest input) {
        if (input == null) {
            throw new ValidationException("Court coverage request cannot be null.");
        }
        if (input.points() == null || input.points().isEmpty()) {
            throw new ValidationException("At least one court movement point is required.");
        }
    }

    @Override
    protected CourtCoverageResult executeAnalysis(CourtCoverageRequest input) {
        DataSourceType dataSource = DataSourceType.fromString(input.dataSource());

        int[][] gridCounts = new int[GRID_ROWS][GRID_COLS];
        Map<String, Integer> zoneVisits = new LinkedHashMap<>();
        zoneVisits.put("FRONT_LEFT", 0);
        zoneVisits.put("FRONT_RIGHT", 0);
        zoneVisits.put("MID_LEFT", 0);
        zoneVisits.put("CENTER_BASE", 0);
        zoneVisits.put("MID_RIGHT", 0);
        zoneVisits.put("REAR_LEFT", 0);
        zoneVisits.put("REAR_RIGHT", 0);

        int validCount = 0;
        int discardedCount = 0;
        double totalDistance = 0.0;
        CourtPoint prev = null;

        for (CourtPoint p : input.points()) {
            if (p == null) {
                continue;
            }
            if (p.confidence() < MIN_TRACKING_CONFIDENCE) {
                discardedCount++;
                continue;
            }

            double x = clamp(p.x(), 0.0, COURT_WIDTH_METERS);
            double y = clamp(p.y(), 0.0, COURT_HALF_LENGTH_METERS);
            validCount++;

            if (prev != null) {
                double stepDist = euclideanDistance(prev.x(), prev.y(), x, y);
                // Ignore unrealistic teleport spikes (> 3.0m in single frame sample)
                if (stepDist <= 3.0) {
                    totalDistance += stepDist;
                }
            }
            prev = new CourtPoint(x, y, p.timestampMs(), p.confidence());

            int col = Math.min(GRID_COLS - 1, (int) ((x / COURT_WIDTH_METERS) * GRID_COLS));
            int row = Math.min(GRID_ROWS - 1, (int) ((y / COURT_HALF_LENGTH_METERS) * GRID_ROWS));
            gridCounts[row][col]++;

            String zone = classifyZone(x, y);
            zoneVisits.merge(zone, 1, Integer::sum);
        }

        if (validCount == 0) {
            return new CourtCoverageResult(
                    0.0, 0.0, 0.0, 0.0, 0, discardedCount,
                    GRID_COLS, GRID_ROWS, List.of(), Map.of(),
                    List.of(), List.of(),
                    List.of("No valid high-confidence court positions recorded. Recalibrate the court boundaries and verify lighting."),
                    dataSource.name(),
                    null
            );
        }

        int visitedCells = 0;
        int maxCellCount = 1;
        for (int r = 0; r < GRID_ROWS; r++) {
            for (int c = 0; c < GRID_COLS; c++) {
                if (gridCounts[r][c] > 0) {
                    visitedCells++;
                    if (gridCounts[r][c] > maxCellCount) {
                        maxCellCount = gridCounts[r][c];
                    }
                }
            }
        }

        List<HeatmapCell> heatmapCells = new ArrayList<>(GRID_ROWS * GRID_COLS);
        double cellW = COURT_WIDTH_METERS / GRID_COLS;
        double cellH = COURT_HALF_LENGTH_METERS / GRID_ROWS;

        for (int r = 0; r < GRID_ROWS; r++) {
            for (int c = 0; c < GRID_COLS; c++) {
                int count = gridCounts[r][c];
                double intensity = round2((double) count / maxCellCount);
                heatmapCells.add(new HeatmapCell(
                        c, r,
                        round2((c + 0.5) * cellW),
                        round2((r + 0.5) * cellH),
                        count,
                        intensity
                ));
            }
        }

        // Spatial grid coverage (realistic full-rally target is ~70% of 42 cells -> scales smoothly to 100%)
        double rawGridPct = (visitedCells * 100.0) / (GRID_ROWS * GRID_COLS);
        double gridCoveragePct = round2(clamp(rawGridPct, 0.0, 100.0));

        // Zone coverage & Shannon entropy balance across the 7 tactical court zones
        int zonesCovered = 0;
        double entropy = 0.0;
        Map<String, ZoneCoverageMetric> zoneBreakdown = new LinkedHashMap<>();
        List<String> frequentAreas = new ArrayList<>();
        List<String> weakAreas = new ArrayList<>();

        for (Map.Entry<String, Integer> entry : zoneVisits.entrySet()) {
            String zoneId = entry.getKey();
            int visits = entry.getValue();
            double sharePct = round2((visits * 100.0) / validCount);
            if (visits > 0) {
                zonesCovered++;
                double p = (double) visits / validCount;
                entropy -= p * Math.log(p);
            }

            String status;
            if (sharePct >= 22.0) {
                status = "FREQUENT";
                frequentAreas.add(ZONE_LABELS.get(zoneId));
            } else if (sharePct < 7.5) {
                status = "WEAK";
                weakAreas.add(ZONE_LABELS.get(zoneId));
            } else {
                status = "BALANCED";
            }

            zoneBreakdown.put(zoneId, new ZoneCoverageMetric(
                    zoneId,
                    ZONE_LABELS.get(zoneId),
                    visits,
                    sharePct,
                    status
            ));
        }

        double maxEntropy = Math.log(zoneVisits.size());
        double normalizedEntropyPct = maxEntropy > 0 ? (entropy / maxEntropy) * 100.0 : 0.0;
        double zonePresencePct = (zonesCovered * 100.0) / zoneVisits.size();
        double zoneBalancePct = round2(clamp(normalizedEntropyPct * 0.5 + zonePresencePct * 0.5, 0.0, 100.0));

        // Combined Court Coverage Percentage (balances actual spatial cells visited + tactical zone presence & evenness)
        double courtCoveragePct = round2(clamp(
                Math.min(100.0, gridCoveragePct * 1.25) * 0.55 + zoneBalancePct * 0.45,
                0.0, 100.0
        ));

        CourtCoverageResult prelim = new CourtCoverageResult(
                courtCoveragePct,
                gridCoveragePct,
                zoneBalancePct,
                round2(totalDistance),
                validCount,
                discardedCount,
                GRID_COLS,
                GRID_ROWS,
                heatmapCells,
                zoneBreakdown,
                frequentAreas,
                weakAreas,
                List.of(),
                dataSource.name(),
                null
        );

        List<String> suggestions = generateCoachingFeedback(prelim);
        return new CourtCoverageResult(
                prelim.courtCoveragePct(),
                prelim.gridCoveragePct(),
                prelim.zoneBalancePct(),
                prelim.totalDistanceMeters(),
                prelim.validPointsCount(),
                prelim.discardedLowConfidenceCount(),
                prelim.gridCols(),
                prelim.gridRows(),
                prelim.heatmapCells(),
                prelim.zoneBreakdown(),
                prelim.frequentlyCoveredAreas(),
                prelim.weakAreas(),
                suggestions,
                prelim.dataSource(),
                null
        );
    }

    public String classifyZone(double x, double y) {
        double halfW = COURT_WIDTH_METERS / 2.0; // 3.05m
        // Front court: net to 2.25m
        if (y < 2.25) {
            return x < halfW ? "FRONT_LEFT" : "FRONT_RIGHT";
        }
        // Rear court: 4.55m to 6.7m
        if (y >= 4.55) {
            return x < halfW ? "REAR_LEFT" : "REAR_RIGHT";
        }
        // Mid court: check center base box [1.85m .. 4.25m]
        if (x >= 1.85 && x <= 4.25) {
            return "CENTER_BASE";
        }
        return x < halfW ? "MID_LEFT" : "MID_RIGHT";
    }

    @Override
    public List<String> generateCoachingFeedback(CourtCoverageResult result) {
        List<String> tips = new ArrayList<>();

        if (result.courtCoveragePct() >= 82.0) {
            tips.add("Strong full-court coverage (" + result.courtCoveragePct() + "%). Your movement spans all tactical corners cleanly.");
        } else if (result.courtCoveragePct() >= 58.0) {
            tips.add("Moderate court coverage (" + result.courtCoveragePct() + "%). Work on extending deeper into the corners before recovering.");
        } else {
            tips.add("Limited court coverage (" + result.courtCoveragePct() + "%). Run full six-corner shadow drills to expand your court reach.");
        }

        if (!result.weakAreas().isEmpty()) {
            String weakList = String.join(", ", result.weakAreas().subList(0, Math.min(3, result.weakAreas().size())));
            tips.add("Under-covered zones: " + weakList + ". Add targeted multi-shuttle or XR footwork drills into these zones.");
        }

        ZoneCoverageMetric center = result.zoneBreakdown().get("CENTER_BASE");
        if (center != null && center.sharePct() < 10.0) {
            tips.add("Low center-base recovery (" + center.sharePct() + "%). Always recover through center base after corner shots.");
        } else if (center != null && center.sharePct() > 45.0) {
            tips.add("Heavy clustering in center base (" + center.sharePct() + "%). Commit more decisively into front-net and rear-corner lunges.");
        }

        if (result.totalDistanceMeters() > 0) {
            tips.add("Total tracked court distance: " + result.totalDistanceMeters() + " meters.");
        }

        return tips;
    }
}
