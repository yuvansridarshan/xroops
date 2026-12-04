package com.badminton.coach.model;

import com.badminton.coach.exception.ValidationException;

import java.time.Instant;

/**
 * Represents a completed badminton training session across any training module.
 */
public class TrainingSession extends BaseEntity {

    private Long playerId;
    private String playerName;
    private TrainingType trainingType;
    private DifficultyLevel difficulty;
    private DataSourceType dataSource;
    private int durationSeconds;

    // Performance metrics (nullable when not applicable to a specific drill type)
    private Double footworkAccuracy;
    private Double postureScore;
    private Double avgReactionTimeMs;
    private Double fastestReactionTimeMs;
    private Double slowestReactionTimeMs;
    private Double courtCoveragePct;

    private String summaryFeedback;
    private String detailsJson;

    public TrainingSession() {
        super();
        this.difficulty = DifficultyLevel.INTERMEDIATE;
        this.dataSource = DataSourceType.CAMERA;
    }

    public TrainingSession(
            Long id,
            Long playerId,
            String playerName,
            TrainingType trainingType,
            DifficultyLevel difficulty,
            DataSourceType dataSource,
            int durationSeconds,
            Double footworkAccuracy,
            Double postureScore,
            Double avgReactionTimeMs,
            Double fastestReactionTimeMs,
            Double slowestReactionTimeMs,
            Double courtCoveragePct,
            String summaryFeedback,
            String detailsJson,
            Instant createdAt
    ) {
        super(id, createdAt);
        setPlayerId(playerId);
        this.playerName = playerName;
        setTrainingType(trainingType);
        setDifficulty(difficulty);
        setDataSource(dataSource);
        setDurationSeconds(durationSeconds);
        this.footworkAccuracy = footworkAccuracy;
        this.postureScore = postureScore;
        this.avgReactionTimeMs = avgReactionTimeMs;
        this.fastestReactionTimeMs = fastestReactionTimeMs;
        this.slowestReactionTimeMs = slowestReactionTimeMs;
        this.courtCoveragePct = courtCoveragePct;
        this.summaryFeedback = summaryFeedback;
        this.detailsJson = detailsJson;
    }

    public Long getPlayerId() {
        return playerId;
    }

    public void setPlayerId(Long playerId) {
        if (playerId == null || playerId <= 0) {
            throw new ValidationException("Valid playerId is required.");
        }
        this.playerId = playerId;
    }

    public String getPlayerName() {
        return playerName;
    }

    public void setPlayerName(String playerName) {
        this.playerName = playerName;
    }

    public TrainingType getTrainingType() {
        return trainingType;
    }

    public void setTrainingType(TrainingType trainingType) {
        if (trainingType == null) {
            throw new ValidationException("Training type is required.");
        }
        this.trainingType = trainingType;
    }

    public DifficultyLevel getDifficulty() {
        return difficulty;
    }

    public void setDifficulty(DifficultyLevel difficulty) {
        this.difficulty = difficulty != null ? difficulty : DifficultyLevel.INTERMEDIATE;
    }

    public DataSourceType getDataSource() {
        return dataSource;
    }

    public void setDataSource(DataSourceType dataSource) {
        this.dataSource = dataSource != null ? dataSource : DataSourceType.CAMERA;
    }

    public int getDurationSeconds() {
        return durationSeconds;
    }

    public void setDurationSeconds(int durationSeconds) {
        if (durationSeconds < 0 || durationSeconds > 86400) {
            throw new ValidationException("Duration must be between 0 and 86400 seconds.");
        }
        this.durationSeconds = durationSeconds;
    }

    public Double getFootworkAccuracy() {
        return footworkAccuracy;
    }

    public void setFootworkAccuracy(Double footworkAccuracy) {
        this.footworkAccuracy = footworkAccuracy;
    }

    public Double getPostureScore() {
        return postureScore;
    }

    public void setPostureScore(Double postureScore) {
        this.postureScore = postureScore;
    }

    public Double getAvgReactionTimeMs() {
        return avgReactionTimeMs;
    }

    public void setAvgReactionTimeMs(Double avgReactionTimeMs) {
        this.avgReactionTimeMs = avgReactionTimeMs;
    }

    public Double getFastestReactionTimeMs() {
        return fastestReactionTimeMs;
    }

    public void setFastestReactionTimeMs(Double fastestReactionTimeMs) {
        this.fastestReactionTimeMs = fastestReactionTimeMs;
    }

    public Double getSlowestReactionTimeMs() {
        return slowestReactionTimeMs;
    }

    public void setSlowestReactionTimeMs(Double slowestReactionTimeMs) {
        this.slowestReactionTimeMs = slowestReactionTimeMs;
    }

    public Double getCourtCoveragePct() {
        return courtCoveragePct;
    }

    public void setCourtCoveragePct(Double courtCoveragePct) {
        this.courtCoveragePct = courtCoveragePct;
    }

    public String getSummaryFeedback() {
        return summaryFeedback;
    }

    public void setSummaryFeedback(String summaryFeedback) {
        this.summaryFeedback = summaryFeedback;
    }

    public String getDetailsJson() {
        return detailsJson;
    }

    public void setDetailsJson(String detailsJson) {
        this.detailsJson = detailsJson;
    }

    @Override
    public String getEntitySummary() {
        return String.format("Session[%d]: %s (%s, %s, %ds)",
                getId(), trainingType, difficulty, dataSource, durationSeconds);
    }
}
