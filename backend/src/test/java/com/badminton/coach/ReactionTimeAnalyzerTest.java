package com.badminton.coach;

import com.badminton.coach.analyzer.ReactionTimeAnalyzer;
import com.badminton.coach.dto.ReactionDtos.ReactionAnalysisRequest;
import com.badminton.coach.dto.ReactionDtos.ReactionAnalysisResult;
import com.badminton.coach.dto.ReactionDtos.ReactionTrialInput;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ReactionTimeAnalyzerTest {

    private ReactionTimeAnalyzer analyzer;

    @BeforeEach
    void setUp() {
        analyzer = new ReactionTimeAnalyzer();
    }

    @Test
    void computesSeparateInitiationReactionAndTotalReachStatsAndPromotesDifficulty() {
        List<ReactionTrialInput> trials = List.of(
                new ReactionTrialInput("FRONT_LEFT", 1.1, 1.4, 240.0, 760.0, 1000.0, true, true, 0.92),
                new ReactionTrialInput("REAR_RIGHT", 5.1, 5.7, 310.0, 890.0, 1200.0, true, true, 0.90),
                new ReactionTrialInput("MID_LEFT", 1.0, 3.3, 275.0, 725.0, 1000.0, true, true, 0.94),
                new ReactionTrialInput("FRONT_RIGHT", 5.0, 1.3, 295.0, 755.0, 1050.0, true, true, 0.89)
        );

        ReactionAnalysisRequest req = new ReactionAnalysisRequest(
                1L, "BEGINNER", "CAMERA", 35, trials, List.of(), false
        );

        ReactionAnalysisResult res = analyzer.analyze(req);

        assertEquals(4, res.totalTrials());
        assertEquals(4, res.completedTrials());
        assertEquals(4, res.initiationDetectedCount());
        assertEquals(100.0, res.hitRatePct());
        assertEquals(280.0, res.averageReactionTimeMs(), 0.1);
        assertEquals(240.0, res.fastestReactionTimeMs(), 0.1);
        assertEquals(310.0, res.slowestReactionTimeMs(), 0.1);
        assertEquals(1062.5, res.averageTotalReachTimeMs(), 0.1);
        assertEquals("INTERMEDIATE", res.recommendedNextDifficulty());
    }

    @Test
    void handlesTrialsWithoutDetectableMovementInitiation() {
        List<ReactionTrialInput> trials = List.of(
                new ReactionTrialInput("FRONT_LEFT", 1.2, 1.4, null, null, 1450.0, true, false, 0.85),
                new ReactionTrialInput("REAR_LEFT", 1.2, 5.6, null, null, 1850.0, true, false, 0.82)
        );

        ReactionAnalysisRequest req = new ReactionAnalysisRequest(
                1L, "INTERMEDIATE", "CAMERA", 25, trials, List.of(), false
        );

        ReactionAnalysisResult res = analyzer.analyze(req);

        assertNull(res.averageReactionTimeMs());
        assertEquals(0, res.initiationDetectedCount());
        assertEquals(1650.0, res.averageTotalReachTimeMs(), 0.1);
        assertEquals(1450.0, res.fastestTotalReachTimeMs(), 0.1);
        assertEquals(1850.0, res.slowestTotalReachTimeMs(), 0.1);
    }
}
