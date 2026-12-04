package com.badminton.coach.dto;

import jakarta.validation.constraints.NotBlank;

import java.util.List;
import java.util.Map;

public final class PostureDtos {

    private PostureDtos() {
    }

    /**
     * Real joint angles (in degrees) computed from MediaPipe Pose landmarks on the client.
     * Null values indicate an occluded or low-confidence joint.
     */
    public record JointAnglesInput(
            Double elbowAngle,
            Double shoulderElevation,
            Double kneeAngle,
            Double torsoLeanAngle,
            Double hipAngle,
            Double nonRacketArmAngle,
            Double stanceWidthRatio,
            double averageLandmarkConfidence
    ) {
    }

    public record PostureAnalysisRequest(
            Long playerId,
            @NotBlank(message = "stanceType is required")
            String stanceType,
            String dominantHand,
            String difficulty,
            String dataSource,
            int durationSeconds,
            JointAnglesInput angles,
            List<JointAnglesInput> frameSamples,
            boolean saveSession
    ) {
    }

    public record JointEvaluation(
            String jointName,
            String label,
            Double measuredValue,
            double idealMin,
            double idealMax,
            String unit,
            String status, // "CORRECT", "INCORRECT", "LOW_CONFIDENCE"
            double score,
            String instruction
    ) {
    }

    public record PostureAnalysisResult(
            String stanceType,
            double postureScore,
            String trackingQuality, // "GOOD", "PARTIAL", "INSUFFICIENT"
            double averageConfidence,
            boolean validMeasurement,
            int evaluatedJointCount,
            int totalFramesAnalyzed,
            String dataSource,
            Map<String, JointEvaluation> jointEvaluations,
            List<String> corrections,
            List<String> strengths,
            Long savedSessionId
    ) {
    }
}
