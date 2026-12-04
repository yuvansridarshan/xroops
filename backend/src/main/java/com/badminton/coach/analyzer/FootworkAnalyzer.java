package com.badminton.coach.analyzer;

import com.badminton.coach.dto.FootworkDtos.DirectionStat;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisRequest;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisResult;
import com.badminton.coach.dto.FootworkDtos.FootworkStepInput;
import com.badminton.coach.exception.ValidationException;
import com.badminton.coach.model.DataSourceType;
import com.badminton.coach.model.DifficultyLevel;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Analyzes six-direction badminton footwork drills in real-world court coordinates.
 */
@Component
public class FootworkAnalyzer extends PerformanceAnalyzer<FootworkAnalysisRequest, FootworkAnalysisResult> {

    @Override
    public String getAnalyzerName() {
        return "FootworkAnalyzer";
    }

    @Override
    protected void validateInput(FootworkAnalysisRequest input) {
        if (input == null) {
            throw new ValidationException("Footwork analysis request cannot be null.");
        }
        if (input.steps() == null || input.steps().isEmpty()) {
            throw new ValidationException("At least one footwork step is required for analysis.");
        }
        if (input.durationSeconds() < 0) {
            throw new ValidationException("Training duration cannot be negative.");
        }
    }

    @Override
    protected FootworkAnalysisResult executeAnalysis(FootworkAnalysisRequest input) {
        DifficultyLevel difficulty = DifficultyLevel.fromString(input.difficulty());
        DataSourceType dataSource = DataSourceType.fromString(input.dataSource());
        double tolerance = difficulty.getTargetToleranceMeters();
        long maxWindowMs = difficulty.getMaxResponseWindowMs();

        int validAttempts = 0;
        int successfulHits = 0;
        int lowConfidenceSkipped = 0;

        List<Double> reachTimes = new ArrayList<>();
        List<Double> distanceErrors = new ArrayList<>();
        List<Double> spatialScores = new ArrayList<>();

        Map<String, List<StepOutcome>> byDirection = new LinkedHashMap<>();

        for (FootworkStepInput step : input.steps()) {
            if (step == null) {
                continue;
            }
            if (step.trackingConfidence() < MIN_TRACKING_CONFIDENCE) {
                lowConfidenceSkipped++;
                continue;
            }

            validAttempts++;
            String direction = normalizeDirection(step.direction());

            double errorMeters;
            if (step.actualX() != null && step.actualY() != null) {
                errorMeters = euclideanDistance(step.targetX(), step.targetY(), step.actualX(), step.actualY());
            } else {
                errorMeters = step.reached() ? tolerance * 0.5 : tolerance * 1.8;
            }

            boolean hitByDistance = (step.actualX() != null && step.actualY() != null)
                    ? (errorMeters <= tolerance * 1.15)
                    : step.reached();
            boolean hit = step.reached() && hitByDistance;
            if (hit) {
                successfulHits++;
            }

            double clampedTime = Math.max(0, step.timeToReachMs());
            reachTimes.add(clampedTime);
            distanceErrors.add(errorMeters);

            // Spatial precision: 100 at 0m error, tapering smoothly to 0 at 2.5 * tolerance
            double precision = clamp(100.0 * (1.0 - (errorMeters / (tolerance * 2.5))), 0.0, 100.0);
            spatialScores.add(precision);

            byDirection.computeIfAbsent(direction, k -> new ArrayList<>())
                    .add(new StepOutcome(hit, clampedTime, errorMeters));
        }

        if (validAttempts == 0) {
            return new FootworkAnalysisResult(
                    0.0, 0.0, 0.0, 0, 0, lowConfidenceSkipped,
                    0.0, 0.0, difficulty.name(), dataSource.name(),
                    Map.of(), null,
                    List.of("Tracking confidence was too low to evaluate steps. Improve lighting and ensure full body visibility."),
                    null
            );
        }

        double accuracyPct = round2((successfulHits * 100.0) / validAttempts);
        double spatialPrecisionScore = round2(computeMean(spatialScores));
        double avgTimeMs = round2(computeMean(reachTimes));
        double avgErrorMeters = round2(computeMean(distanceErrors));

        // Speed score: 100 when avgTime <= 0.55 * maxWindowMs, tapering down as time increases
        double speedScore = clamp(
                100.0 * (1.0 - Math.max(0.0, avgTimeMs - maxWindowMs * 0.45) / (maxWindowMs * 1.15)),
                0.0, 100.0
        );
        double compositeScore = round2(clamp(
                accuracyPct * 0.55 + spatialPrecisionScore * 0.25 + speedScore * 0.20,
                0.0, 100.0
        ));

        Map<String, DirectionStat> directionBreakdown = new LinkedHashMap<>();
        for (Map.Entry<String, List<StepOutcome>> entry : byDirection.entrySet()) {
            List<StepOutcome> outcomes = entry.getValue();
            int dirAttempts = outcomes.size();
            int dirHits = (int) outcomes.stream().filter(StepOutcome::hit).count();
            double dirAcc = round2((dirHits * 100.0) / dirAttempts);
            double dirAvgTime = round2(outcomes.stream().mapToDouble(StepOutcome::timeMs).average().orElse(0.0));
            double dirAvgErr = round2(outcomes.stream().mapToDouble(StepOutcome::errorMeters).average().orElse(0.0));

            directionBreakdown.put(entry.getKey(), new DirectionStat(
                    entry.getKey(), dirAttempts, dirHits, dirAcc, dirAvgTime, dirAvgErr
            ));
        }

        FootworkAnalysisResult prelim = new FootworkAnalysisResult(
                accuracyPct,
                spatialPrecisionScore,
                compositeScore,
                validAttempts,
                successfulHits,
                lowConfidenceSkipped,
                avgTimeMs,
                avgErrorMeters,
                difficulty.name(),
                dataSource.name(),
                directionBreakdown,
                null,
                List.of(),
                null
        );

        List<String> feedback = generateCoachingFeedback(prelim);
        return new FootworkAnalysisResult(
                prelim.accuracyPct(),
                prelim.spatialPrecisionScore(),
                prelim.compositeScore(),
                prelim.totalAttempts(),
                prelim.successfulHits(),
                prelim.lowConfidenceSkipped(),
                prelim.avgTimeToReachMs(),
                prelim.avgDistanceErrorMeters(),
                prelim.difficulty(),
                prelim.dataSource(),
                prelim.directionBreakdown(),
                prelim.courtCoveragePct(),
                feedback,
                null
        );
    }

    @Override
    public List<String> generateCoachingFeedback(FootworkAnalysisResult result) {
        List<String> tips = new ArrayList<>();

        if (result.accuracyPct() >= 88.0) {
            tips.add("Excellent footwork accuracy (" + result.accuracyPct() + "%). Consider stepping up to the next difficulty tier.");
        } else if (result.accuracyPct() >= 70.0) {
            tips.add("Solid court footwork (" + result.accuracyPct() + "%). Focus on sharper split-step timing before pushing off.");
        } else {
            tips.add("Footwork accuracy is " + result.accuracyPct() + "%. Slow the pace slightly and prioritize balanced recovery to center base.");
        }

        if (result.avgDistanceErrorMeters() > 0.65) {
            tips.add("Average landing offset is " + result.avgDistanceErrorMeters() + "m from target. Extend your final lunge step to reach deep corners cleanly.");
        }

        result.directionBreakdown().values().stream()
                .min(Comparator.comparingDouble(DirectionStat::accuracyPct)
                        .thenComparing(Comparator.comparingDouble(DirectionStat::avgTimeMs).reversed()))
                .ifPresent(weakest -> {
                    if (weakest.accuracyPct() < 85.0) {
                        tips.add("Weakest corner: " + formatDirectionLabel(weakest.direction())
                                + " (" + weakest.accuracyPct() + "% hit rate, avg " + Math.round(weakest.avgTimeMs())
                                + "ms). Practice dedicated shadow repetitions to this corner.");
                    }
                });

        if (result.lowConfidenceSkipped() > 0) {
            tips.add(result.lowConfidenceSkipped() + " step(s) were skipped due to low camera tracking confidence.");
        }

        return tips;
    }

    private String normalizeDirection(String dir) {
        if (dir == null || dir.isBlank()) {
            return "CENTER_BASE";
        }
        return dir.trim().toUpperCase().replace('-', '_').replace(' ', '_');
    }

    private String formatDirectionLabel(String dir) {
        return dir.replace('_', ' ');
    }

    private record StepOutcome(boolean hit, double timeMs, double errorMeters) {
    }
}
