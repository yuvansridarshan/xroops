package com.badminton.coach.model;

import com.badminton.coach.exception.ValidationException;

import java.time.Instant;

/**
 * Represents a badminton player profile stored in SQLite via JDBC.
 */
public class Player extends BaseEntity {

    private String name;
    private String skillLevel;
    private String dominantHand;
    private Double heightCm;
    private String preferredDifficulty;

    public Player() {
        super();
        this.skillLevel = "INTERMEDIATE";
        this.dominantHand = "RIGHT";
        this.heightCm = 175.0;
        this.preferredDifficulty = DifficultyLevel.INTERMEDIATE.name();
    }

    public Player(Long id, String name, String skillLevel, String dominantHand,
                  Double heightCm, String preferredDifficulty, Instant createdAt) {
        super(id, createdAt);
        setName(name);
        setSkillLevel(skillLevel);
        setDominantHand(dominantHand);
        setHeightCm(heightCm);
        setPreferredDifficulty(preferredDifficulty);
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        if (name == null || name.trim().isEmpty()) {
            throw new ValidationException("Player name cannot be empty.");
        }
        String trimmed = name.trim();
        if (trimmed.length() > 80) {
            throw new ValidationException("Player name must be 80 characters or fewer.");
        }
        this.name = trimmed;
    }

    public String getSkillLevel() {
        return skillLevel;
    }

    public void setSkillLevel(String skillLevel) {
        String normalized = (skillLevel == null || skillLevel.isBlank())
                ? "INTERMEDIATE"
                : skillLevel.trim().toUpperCase();
        if (!normalized.equals("BEGINNER") && !normalized.equals("INTERMEDIATE") && !normalized.equals("ADVANCED")) {
            throw new ValidationException("Skill level must be BEGINNER, INTERMEDIATE, or ADVANCED.");
        }
        this.skillLevel = normalized;
    }

    public String getDominantHand() {
        return dominantHand;
    }

    public void setDominantHand(String dominantHand) {
        String normalized = (dominantHand == null || dominantHand.isBlank())
                ? "RIGHT"
                : dominantHand.trim().toUpperCase();
        if (!normalized.equals("RIGHT") && !normalized.equals("LEFT")) {
            throw new ValidationException("Dominant hand must be RIGHT or LEFT.");
        }
        this.dominantHand = normalized;
    }

    public Double getHeightCm() {
        return heightCm;
    }

    public void setHeightCm(Double heightCm) {
        if (heightCm == null) {
            this.heightCm = 175.0;
            return;
        }
        if (heightCm < 100.0 || heightCm > 240.0) {
            throw new ValidationException("Height must be between 100 and 240 cm.");
        }
        this.heightCm = heightCm;
    }

    public String getPreferredDifficulty() {
        return preferredDifficulty;
    }

    public void setPreferredDifficulty(String preferredDifficulty) {
        this.preferredDifficulty = DifficultyLevel.fromString(preferredDifficulty).name();
    }

    @Override
    public String getEntitySummary() {
        return String.format("Player[%d]: %s (%s, %s-handed)", getId(), name, skillLevel, dominantHand);
    }
}
