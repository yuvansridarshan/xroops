package com.badminton.coach.analyzer;

import java.util.Collection;
import java.util.List;

/**
 * Abstract base analyzer demonstrating OOP abstraction, inheritance, and polymorphism.
 * All specialized badminton performance analyzers inherit from this class.
 *
 * @param <I> Input request payload type
 * @param <R> Output analysis result type
 */
public abstract class PerformanceAnalyzer<I, R> {

    public static final double MIN_TRACKING_CONFIDENCE = 0.45;
    public static final double COURT_WIDTH_METERS = 6.1;
    public static final double COURT_HALF_LENGTH_METERS = 6.7;

    public abstract String getAnalyzerName();

    protected abstract void validateInput(I input);

    protected abstract R executeAnalysis(I input);

    public abstract List<String> generateCoachingFeedback(R result);

    /**
     * Template method enforcing validation prior to execution.
     */
    public final R analyze(I input) {
        validateInput(input);
        return executeAnalysis(input);
    }

    protected double round2(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return Math.round(value * 100.0) / 100.0;
    }

    protected double clamp(double value, double min, double max) {
        return Math.max(min, Math.min(max, value));
    }

    protected double euclideanDistance(double x1, double y1, double x2, double y2) {
        double dx = x2 - x1;
        double dy = y2 - y1;
        return Math.sqrt(dx * dx + dy * dy);
    }

    protected double computeMean(Collection<Double> values) {
        if (values == null || values.isEmpty()) {
            return 0.0;
        }
        double sum = 0.0;
        for (double v : values) {
            sum += v;
        }
        return sum / values.size();
    }

    protected double computeStdDev(Collection<Double> values, double mean) {
        if (values == null || values.size() < 2) {
            return 0.0;
        }
        double varianceSum = 0.0;
        for (double v : values) {
            double diff = v - mean;
            varianceSum += diff * diff;
        }
        return Math.sqrt(varianceSum / values.size());
    }
}
