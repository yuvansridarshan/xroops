package com.badminton.coach.model;

import com.badminton.coach.exception.ValidationException;

public enum TrainingType {
    FOOTWORK,
    POSTURE,
    REACTION,
    COURT_COVERAGE,
    VIDEO_ANALYSIS;

    public static TrainingType fromString(String value) {
        if (value == null || value.isBlank()) {
            throw new ValidationException("Training type is required.");
        }
        try {
            return TrainingType.valueOf(value.trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            throw new ValidationException(
                    "Invalid training type: " + value + ". Expected FOOTWORK, POSTURE, REACTION, or COURT_COVERAGE.");
        }
    }
}
