package com.badminton.coach.dto;

import com.badminton.coach.dto.PostureDtos.JointAnglesInput;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.Map;

public final class VideoDtos {

    private VideoDtos() {
    }

    /**
     * A single pose frame extracted from an uploaded badminton playing video.
     */
    public record VideoFrameSample(
            double timestampSec,
            String detectedAction, // SMASH, SERVE, LUNGE, DEFENSIVE_STANCE
            JointAnglesInput angles,
            Double normalizedX,
            Double normalizedY,
            Double wristSpeed,
            double confidence
    ) {
    }

    public record VideoAnalysisRequest(
            Long playerId,
            String videoTitle,
            String dominantHand,
            String difficulty,
            String dataSource,
            int videoDurationSeconds,
            @NotNull(message = "Extracted video frames are required")
            @NotEmpty(message = "At least one extracted pose frame is required")
            List<VideoFrameSample> frames,
            boolean saveSession
    ) {
    }

    public record VideoMistake(
            String id,
            String title,
            String category,
            String severity, // HIGH, MEDIUM, LOW
            String stance,
            int occurrenceCount,
            List<Double> timestampsSec,
            String measuredSummary,
            String idealRange,
            String impactExplanation,
            String correctionInstruction,
            String recommendedDrill
    ) {
    }

    public record ActionBreakdownItem(
            String action,
            String label,
            int frameCount,
            double sharePct,
            double averageScore
    ) {
    }

    public record VideoAnalysisResult(
            String videoTitle,
            double overallScore,
            String playingStyle,
            String playingStyleSummary,
            int totalFramesAnalyzed,
            int validFramesCount,
            int lowConfidenceFramesCount,
            double averageConfidence,
            double postureScore,
            double movementActivityScore,
            double recoveryBalanceScore,
            Map<String, ActionBreakdownItem> actionBreakdown,
            List<VideoMistake> mistakes,
            List<String> strengths,
            List<String> practicePlan,
            String dataSource,
            Long savedSessionId
    ) {
    }
}
