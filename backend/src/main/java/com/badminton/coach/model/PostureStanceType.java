package com.badminton.coach.model;

import com.badminton.coach.exception.ValidationException;

public enum PostureStanceType {
    SMASH,
    SERVE,
    LUNGE,
    DEFENSIVE_STANCE;

    public static PostureStanceType fromString(String value) {
        if (value == null || value.isBlank()) {
            throw new ValidationException("Stance type is required.");
        }
        String normalized = value.trim().toUpperCase().replace('-', '_').replace(' ', '_');
        if ("DEFENSIVE".equals(normalized) || "DEFENSE".equals(normalized)) {
            return DEFENSIVE_STANCE;
        }
        try {
            return PostureStanceType.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new ValidationException(
                    "Invalid stance type: " + value + ". Expected SMASH, SERVE, LUNGE, or DEFENSIVE_STANCE.");
        }
    }
}
