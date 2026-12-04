package com.badminton.coach.model;

public enum DifficultyLevel {
    BEGINNER(0.85, 3800, 1.0),
    INTERMEDIATE(0.65, 2700, 1.15),
    ADVANCED(0.45, 1900, 1.3);

    private final double targetToleranceMeters;
    private final long maxResponseWindowMs;
    private final double scoreMultiplier;

    DifficultyLevel(double targetToleranceMeters, long maxResponseWindowMs, double scoreMultiplier) {
        this.targetToleranceMeters = targetToleranceMeters;
        this.maxResponseWindowMs = maxResponseWindowMs;
        this.scoreMultiplier = scoreMultiplier;
    }

    public double getTargetToleranceMeters() {
        return targetToleranceMeters;
    }

    public long getMaxResponseWindowMs() {
        return maxResponseWindowMs;
    }

    public double getScoreMultiplier() {
        return scoreMultiplier;
    }

    public static DifficultyLevel fromString(String value) {
        if (value == null || value.isBlank()) {
            return INTERMEDIATE;
        }
        try {
            return DifficultyLevel.valueOf(value.trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            throw new com.badminton.coach.exception.ValidationException(
                    "Invalid difficulty level: " + value + ". Expected BEGINNER, INTERMEDIATE, or ADVANCED.");
        }
    }
}
