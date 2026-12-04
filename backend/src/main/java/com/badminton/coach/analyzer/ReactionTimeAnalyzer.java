package com.badminton.coach.analyzer;

import com.badminton.coach.dto.ReactionDtos.ReactionAnalysisRequest;
import com.badminton.coach.dto.ReactionDtos.ReactionAnalysisResult;
import com.badminton.coach.dto.ReactionDtos.ReactionTrialInput;
import com.badminton.coach.exception.ValidationException;
import com.badminton.coach.model.DataSourceType;
import com.badminton.coach.model.DifficultyLevel;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Computes reaction time statistics (separating movement initiation reaction time
 * from total target reach time) and adaptive difficulty progression.
 */
@Component
public class ReactionTimeAnalyzer extends PerformanceAnalyzer<ReactionAnalysisRequest, ReactionAnalysisResult> {

    @Override
    public String getAnalyzerName() {
        return "ReactionTimeAnalyzer";
    }

    @Override
    protected void validateInput(ReactionAnalysisRequest input) {
        if (input == null) {
            throw new ValidationException("Reaction analysis request cannot be null.");
        }
        if (input.trials() == null || input.trials().isEmpty()) {
            throw new ValidationException("At least one reaction trial is required.");
        }
        if (input.durationSeconds() < 0) {
            throw new ValidationException("Duration cannot be negative.");
        }
    }

    @Override
    protected ReactionAnalysisResult executeAnalysis(ReactionAnalysisRequest input) {
        DifficultyLevel currentDifficulty = DifficultyLevel.fromString(input.difficulty());
        DataSourceType dataSource = DataSourceType.fromString(input.dataSource());

        int totalTrials = 0;
        int completedTrials = 0;

        List<Double> reactionTimes = new ArrayList<>();
        List<Double> reachTimes = new ArrayList<>();

        for (ReactionTrialInput trial : input.trials()) {
            if (trial == null || trial.trackingConfidence() < MIN_TRACKING_CONFIDENCE) {
                continue;
            }
            totalTrials++;

            if (trial.movementInitiationDetected()
                    && trial.reactionTimeMs() != null
                    && trial.reactionTimeMs() >= 80.0
                    && trial.reactionTimeMs() <= 5000.0) {
                reactionTimes.add(trial.reactionTimeMs());
            }

            if (trial.reached() && trial.totalReachTimeMs() > 0) {
                completedTrials++;
                reachTimes.add(trial.totalReachTimeMs());
            }
        }

        if (totalTrials == 0) {
            return new ReactionAnalysisResult(
                    0, 0, 0, 0.0,
                    null, null, null, null,
                    0.0, 0.0, 0.0,
                    currentDifficulty.name(),
                    currentDifficulty.name(),
                    0.0,
                    dataSource.name(),
                    null,
                    List.of("No valid high-confidence reaction trials detected. Ensure player stays within the calibrated court view."),
                    null
            );
        }

        double hitRatePct = round2((completedTrials * 100.0) / totalTrials);

        Double avgReaction = null;
        Double fastestReaction = null;
        Double slowestReaction = null;
        Double consistencyReaction = null;

        if (!reactionTimes.isEmpty()) {
            double mean = computeMean(reactionTimes);
            avgReaction = round2(mean);
            fastestReaction = round2(reactionTimes.stream().mapToDouble(Double::doubleValue).min().orElse(0.0));
            slowestReaction = round2(reactionTimes.stream().mapToDouble(Double::doubleValue).max().orElse(0.0));
            consistencyReaction = round2(computeStdDev(reactionTimes, mean));
        }

        double avgReach = reachTimes.isEmpty() ? 0.0 : round2(computeMean(reachTimes));
        double fastestReach = reachTimes.isEmpty() ? 0.0 : round2(reachTimes.stream().mapToDouble(Double::doubleValue).min().orElse(0.0));
        double slowestReach = reachTimes.isEmpty() ? 0.0 : round2(reachTimes.stream().mapToDouble(Double::doubleValue).max().orElse(0.0));

        // Score calculation combining hit rate, initiation reaction speed (if detected), and total reach speed
        double reachScore = avgReach > 0
                ? clamp(100.0 - ((avgReach - 750.0) / 22.0), 10.0, 100.0)
                : 0.0;
        double reactionSpeedScore = (avgReaction != null)
                ? clamp(100.0 - ((avgReaction - 200.0) / 5.5), 10.0, 100.0)
                : reachScore;

        double performanceScore = round2(clamp(
                hitRatePct * 0.40 + reactionSpeedScore * 0.35 + reachScore * 0.25,
                0.0, 100.0
        ));

        DifficultyLevel recommendedNext = determineNextDifficulty(currentDifficulty, hitRatePct, avgReaction, avgReach);

        ReactionAnalysisResult prelim = new ReactionAnalysisResult(
                totalTrials,
                completedTrials,
                reactionTimes.size(),
                hitRatePct,
                avgReaction,
                fastestReaction,
                slowestReaction,
                consistencyReaction,
                avgReach,
                fastestReach,
                slowestReach,
                currentDifficulty.name(),
                recommendedNext.name(),
                performanceScore,
                dataSource.name(),
                null,
                List.of(),
                null
        );

        List<String> feedback = generateCoachingFeedback(prelim);
        return new ReactionAnalysisResult(
                prelim.totalTrials(),
                prelim.completedTrials(),
                prelim.initiationDetectedCount(),
                prelim.hitRatePct(),
                prelim.averageReactionTimeMs(),
                prelim.fastestReactionTimeMs(),
                prelim.slowestReactionTimeMs(),
                prelim.reactionConsistencyMs(),
                prelim.averageTotalReachTimeMs(),
                prelim.fastestTotalReachTimeMs(),
                prelim.slowestTotalReachTimeMs(),
                prelim.currentDifficulty(),
                prelim.recommendedNextDifficulty(),
                prelim.performanceScore(),
                prelim.dataSource(),
                prelim.courtCoveragePct(),
                feedback,
                null
        );
    }

    private DifficultyLevel determineNextDifficulty(
            DifficultyLevel current,
            double hitRatePct,
            Double avgReactionMs,
            double avgReachMs
    ) {
        boolean fastEnoughToAdvance = (avgReactionMs != null ? avgReactionMs <= 390.0 : avgReachMs > 0 && avgReachMs <= 1600.0);
        boolean struggling = hitRatePct < 60.0 || (avgReactionMs != null && avgReactionMs > 720.0);

        if (hitRatePct >= 85.0 && fastEnoughToAdvance) {
            return switch (current) {
                case BEGINNER -> DifficultyLevel.INTERMEDIATE;
                case INTERMEDIATE, ADVANCED -> DifficultyLevel.ADVANCED;
            };
        }
        if (struggling) {
            return switch (current) {
                case ADVANCED -> DifficultyLevel.INTERMEDIATE;
                case INTERMEDIATE, BEGINNER -> DifficultyLevel.BEGINNER;
            };
        }
        return current;
    }

    @Override
    public List<String> generateCoachingFeedback(ReactionAnalysisResult result) {
        List<String> tips = new ArrayList<>();

        if (result.averageReactionTimeMs() != null) {
            if (result.averageReactionTimeMs() <= 300.0) {
                tips.add("Elite first-step reaction (" + Math.round(result.averageReactionTimeMs())
                        + "ms average, " + Math.round(result.fastestReactionTimeMs()) + "ms fastest).");
            } else if (result.averageReactionTimeMs() <= 450.0) {
                tips.add("Strong movement initiation (" + Math.round(result.averageReactionTimeMs())
                        + "ms avg). Keep your heels slightly lifted in a dynamic split-step.");
            } else {
                tips.add("Movement initiation averaged " + Math.round(result.averageReactionTimeMs())
                        + "ms. Practice anticipating the visual cue with knees pre-loaded.");
            }
        } else {
            tips.add("Movement initiation could not be isolated on these trials; total target reach averaged "
                    + Math.round(result.averageTotalReachTimeMs()) + "ms.");
        }

        if (result.reactionConsistencyMs() != null && result.reactionConsistencyMs() > 140.0) {
            tips.add("Reaction spread is ±" + Math.round(result.reactionConsistencyMs())
                    + "ms. Focus on consistent ready-stance resets between cues.");
        }

        if (!result.recommendedNextDifficulty().equals(result.currentDifficulty())) {
            tips.add("Adaptive difficulty recommendation: switch from "
                    + result.currentDifficulty() + " to " + result.recommendedNextDifficulty() + ".");
        }

        return tips;
    }
}
