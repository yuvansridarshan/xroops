package com.badminton.coach;

import com.badminton.coach.analyzer.CourtCoverageAnalyzer;
import com.badminton.coach.dto.CoverageDtos.CourtCoverageRequest;
import com.badminton.coach.dto.CoverageDtos.CourtCoverageResult;
import com.badminton.coach.dto.CoverageDtos.CourtPoint;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class CourtCoverageAnalyzerTest {

    private CourtCoverageAnalyzer analyzer;

    @BeforeEach
    void setUp() {
        analyzer = new CourtCoverageAnalyzer();
    }

    @Test
    void identifiesFrequentlyCoveredAndWeakZonesAndCalculatesCoverage() {
        List<CourtPoint> points = List.of(
                new CourtPoint(3.0, 3.3, 1000, 0.9),
                new CourtPoint(3.1, 3.2, 1200, 0.9),
                new CourtPoint(1.0, 1.2, 1400, 0.9),
                new CourtPoint(1.2, 1.4, 1600, 0.9),
                new CourtPoint(5.1, 1.3, 1800, 0.9),
                new CourtPoint(3.0, 3.4, 2000, 0.9),
                new CourtPoint(0.9, 3.5, 2200, 0.9),
                new CourtPoint(5.2, 3.4, 2400, 0.9),
                new CourtPoint(1.1, 5.8, 2600, 0.9),
                new CourtPoint(3.0, 3.3, 2800, 0.2) // low confidence -> discarded
        );

        CourtCoverageRequest req = new CourtCoverageRequest(
                1L, "INTERMEDIATE", "CAMERA", 60, points, false
        );

        CourtCoverageResult res = analyzer.analyze(req);

        assertEquals(9, res.validPointsCount());
        assertEquals(1, res.discardedLowConfidenceCount());
        assertEquals(42, res.heatmapCells().size());
        assertTrue(res.courtCoveragePct() > 30.0);
        assertTrue(res.totalDistanceMeters() > 8.0);
        assertTrue(res.weakAreas().contains("Rear-Right Forehand"));
        assertFalse(res.suggestions().isEmpty());
    }
}
