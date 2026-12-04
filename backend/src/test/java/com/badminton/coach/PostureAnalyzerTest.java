package com.badminton.coach;

import com.badminton.coach.analyzer.PostureAnalyzer;
import com.badminton.coach.dto.PostureDtos.JointAnglesInput;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisRequest;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class PostureAnalyzerTest {

    private PostureAnalyzer analyzer;

    @BeforeEach
    void setUp() {
        analyzer = new PostureAnalyzer();
    }

    @Test
    void scoresIdealSmashPostureAtOneHundred() {
        JointAnglesInput idealSmash = new JointAnglesInput(
                148.0, 150.0, 142.0, 18.0, 155.0, 105.0, 1.2, 0.91
        );
        PostureAnalysisRequest req = new PostureAnalysisRequest(
                1L, "SMASH", "RIGHT", "INTERMEDIATE", "CAMERA", 30, idealSmash, null, false
        );

        PostureAnalysisResult res = analyzer.analyze(req);

        assertTrue(res.validMeasurement());
        assertEquals("GOOD", res.trackingQuality());
        assertEquals(100.0, res.postureScore());
        assertTrue(res.jointEvaluations().values().stream().allMatch(j -> "CORRECT".equals(j.status())));
    }

    @Test
    void flagsIncorrectLungeAndProvidesCorrections() {
        JointAnglesInput poorLunge = new JointAnglesInput(
                85.0, 60.0, 162.0, 48.0, 165.0, 20.0, 0.9, 0.86
        );
        PostureAnalysisRequest req = new PostureAnalysisRequest(
                1L, "LUNGE", "RIGHT", "BEGINNER", "CAMERA", 25, poorLunge, null, false
        );

        PostureAnalysisResult res = analyzer.analyze(req);

        assertTrue(res.validMeasurement());
        assertTrue(res.postureScore() < 65.0);
        assertEquals("INCORRECT", res.jointEvaluations().get("kneeAngle").status());
        assertEquals("INCORRECT", res.jointEvaluations().get("torsoLeanAngle").status());
        assertFalse(res.corrections().isEmpty());
    }

    @Test
    void rejectsLowConfidenceFramesWithoutFabricatingScore() {
        JointAnglesInput lowConf = new JointAnglesInput(
                140.0, 140.0, 140.0, 15.0, 140.0, 90.0, 1.2, 0.25
        );
        PostureAnalysisRequest req = new PostureAnalysisRequest(
                1L, "DEFENSIVE_STANCE", "RIGHT", "INTERMEDIATE", "CAMERA", 10, lowConf, null, false
        );

        PostureAnalysisResult res = analyzer.analyze(req);

        assertFalse(res.validMeasurement());
        assertEquals("INSUFFICIENT", res.trackingQuality());
        assertEquals(0.0, res.postureScore());
    }

    @Test
    void averagesMultipleFrameSamplesForServeStance() {
        List<JointAnglesInput> samples = List.of(
                new JointAnglesInput(110.0, 40.0, 160.0, 12.0, 165.0, 60.0, 1.1, 0.88),
                new JointAnglesInput(118.0, 44.0, 156.0, 14.0, 162.0, 62.0, 1.2, 0.90)
        );
        PostureAnalysisRequest req = new PostureAnalysisRequest(
                1L, "SERVE", "LEFT", "ADVANCED", "CAMERA", 40, null, samples, false
        );

        PostureAnalysisResult res = analyzer.analyze(req);

        assertTrue(res.validMeasurement());
        assertEquals(2, res.totalFramesAnalyzed());
        assertEquals(100.0, res.postureScore());
    }
}
