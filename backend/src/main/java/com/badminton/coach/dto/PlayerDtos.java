package com.badminton.coach.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class PlayerDtos {

    private PlayerDtos() {
    }

    public record CreatePlayerRequest(
            @NotBlank(message = "Player name is required")
            @Size(max = 80, message = "Player name must be at most 80 characters")
            String name,
            String skillLevel,
            String dominantHand,
            @DecimalMin(value = "100.0", message = "Height must be >= 100 cm")
            @DecimalMax(value = "240.0", message = "Height must be <= 240 cm")
            Double heightCm,
            String preferredDifficulty
    ) {
    }

    public record UpdatePlayerRequest(
            @NotBlank(message = "Player name is required")
            @Size(max = 80, message = "Player name must be at most 80 characters")
            String name,
            String skillLevel,
            String dominantHand,
            @DecimalMin(value = "100.0", message = "Height must be >= 100 cm")
            @DecimalMax(value = "240.0", message = "Height must be <= 240 cm")
            Double heightCm,
            String preferredDifficulty
    ) {
    }
}
