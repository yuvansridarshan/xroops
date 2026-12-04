package com.badminton.coach.model;

import com.badminton.coach.exception.ValidationException;

/**
 * Distinguishes real camera measurements from simulated / demonstration data.
 */
public enum DataSourceType {
    CAMERA,
    SIMULATED;

    public static DataSourceType fromString(String value) {
        if (value == null || value.isBlank()) {
            return CAMERA;
        }
        try {
            return DataSourceType.valueOf(value.trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            throw new ValidationException("Invalid dataSource: " + value + ". Expected CAMERA or SIMULATED.");
        }
    }
}
