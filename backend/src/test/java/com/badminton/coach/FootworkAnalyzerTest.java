package com.badminton.coach;

import com.badminton.coach.analyzer.FootworkAnalyzer;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisRequest;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisResult;
import com.badminton.coach.dto.FootworkDtos.FootworkStepInput;
import com.badminton.coach.exception.ValidationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class FootworkAnalyzerTest {

    private FootworkAnalyzer analyzer;

    @BeforeEach
    void setUp() {
        analyzer = new FootworkAnalyzer();
    }

    @Test
    void computesHighAccuracyAndBreakdownForGoodSixDirectionSteps() {
        List<FootworkStepInput> steps = List.of(
                new FootworkStepInput("FRONT_LEFT", 1.1, 1.3, 1.15, 1.35, true, 1250, 0.92),
                new FootworkStepInput("FRONT_RIGHT", 5.0, 1.3, 4.90, 1.40, true, 1320, 0.89),
                new FootworkStepInput("MID_LEFT", 0.9, 3.3, 1.0, 3.35, true, 1180, 0.91),
                new FootworkStepInput("MID_RIGHT", 5.2, 3.3, 5.1, 3.4, true, 1210, 0.88),
                new FootworkStepInput("REAR_LEFT", 1.0, 5.8, 1.15, 5.7, true, 1540, 0.85),
                new FootworkStepInput("REAR_RIGHT", 5.1, 5.8, 3.5, 4.0, false, 2900, 0.84)
        );

        FootworkAnalysisRequest req = new FootworkAnalysisRequest(
                1L, "INTERMEDIATE", "CAMERA", 45, steps, List.of(), false
        );

        FootworkAnalysisResult result = analyzer.analyze(req);

        assertEquals(6, result.totalAttempts());
        assertEquals(5, result.successfulHits());
        assertEquals(0, result.lowConfidenceSkipped());
        assertEquals(83.33, result.accuracyPct(), 0.05);
        assertEquals(6, result.directionBreakdown().size());
        assertTrue(result.compositeScore() > 75.0);
        assertFalse(result.feedback().isEmpty());
    }

    @Test
    void filtersOutLowConfidenceTrackingFrames() {
        List<FootworkStepInput> steps = List.of(
                new FootworkStepInput("FRONT_LEFT", 1.0, 1.2, 1.05, 1.25, true, 1100, 0.90),
                new FootworkStepInput("REAR_RIGHT", 5.0, 5.8, 2.0, 2.0, false, 3000, 0.20)
        );

        FootworkAnalysisRequest req = new FootworkAnalysisRequest(
                1L, "BEGINNER", "CAMERA", 20, steps, List.of(), false
        );

        FootworkAnalysisResult result = analyzer.analyze(req);

        assertEquals(1, result.totalAttempts());
        assertEquals(1, result.successfulHits());
        assertEquals(1, result.lowConfidenceSkipped());
        assertEquals(100.0, result.accuracyPct());
    }

    @Test
    void rejectsEmptyStepsList() {
        FootworkAnalysisRequest req = new FootworkAnalysisRequest(
                1L, "ADVANCED", "CAMERA", 15, List.of(), List.of(), false
        );
        assertThrows(ValidationException.class, () -> analyzer.analyze(req));
    }
}
