package com.badminton.coach;

import com.badminton.coach.analyzer.PostureAnalyzer;
import com.badminton.coach.analyzer.VideoMatchAnalyzer;
import com.badminton.coach.dto.PostureDtos.JointAnglesInput;
import com.badminton.coach.dto.VideoDtos.VideoAnalysisRequest;
import com.badminton.coach.dto.VideoDtos.VideoAnalysisResult;
import com.badminton.coach.dto.VideoDtos.VideoFrameSample;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class VideoMatchAnalyzerTest {

    private VideoMatchAnalyzer analyzer;

    @BeforeEach
    void setUp() {
        analyzer = new VideoMatchAnalyzer(new PostureAnalyzer());
    }

    @Test
    void detectsPlayingStyleAndTimestampedMistakesWithCorrections() {
        JointAnglesInput crampedSmash = new JointAnglesInput(
                84.0, 88.0, 172.0, 42.0, 165.0, 32.0, 1.1, 0.90
        );
        JointAnglesInput uprightDefense = new JointAnglesInput(
                105.0, 50.0, 170.0, 6.0, 170.0, 60.0, 0.72, 0.89
        );
        JointAnglesInput cleanLunge = new JointAnglesInput(
                148.0, 85.0, 104.0, 18.0, 112.0, 88.0, 1.65, 0.92
        );

        List<VideoFrameSample> frames = List.of(
                new VideoFrameSample(1.0, "SMASH", crampedSmash, 0.48, 0.62, 0.14, 0.90),
                new VideoFrameSample(2.6, "SMASH", crampedSmash, 0.52, 0.60, 0.16, 0.91),
                new VideoFrameSample(4.2, "SMASH", crampedSmash, 0.45, 0.64, 0.15, 0.88),
                new VideoFrameSample(6.0, "DEFENSIVE_STANCE", uprightDefense, 0.50, 0.55, 0.04, 0.89),
                new VideoFrameSample(8.0, "LUNGE", cleanLunge, 0.35, 0.42, 0.09, 0.92),
                new VideoFrameSample(9.5, "SMASH", crampedSmash, 0.60, 0.63, 0.12, 0.22) // low conf skipped
        );

        VideoAnalysisRequest req = new VideoAnalysisRequest(
                1L, "Evening Rally Clip.mp4", "RIGHT", "INTERMEDIATE", "CAMERA", 12, frames, false
        );

        VideoAnalysisResult res = analyzer.analyze(req);

        assertEquals(6, res.totalFramesAnalyzed());
        assertEquals(5, res.validFramesCount());
        assertEquals(1, res.lowConfidenceFramesCount());
        assertEquals("Aggressive Overhead Attacker", res.playingStyle());
        assertFalse(res.mistakes().isEmpty());
        assertTrue(res.mistakes().stream().anyMatch(m -> m.title().contains("Smash") || m.title().contains("Shoulder")));
        assertTrue(res.mistakes().stream().anyMatch(m -> !m.timestampsSec().isEmpty()));
        assertFalse(res.practicePlan().isEmpty());
    }

    @Test
    void handlesAllLowConfidenceFramesGracefullyWithoutFakeScore() {
        JointAnglesInput badFrame = new JointAnglesInput(
                120.0, 120.0, 130.0, 15.0, 140.0, 80.0, 1.2, 0.18
        );
        VideoAnalysisRequest req = new VideoAnalysisRequest(
                1L, "Dark Video.mp4", "RIGHT", "BEGINNER", "CAMERA", 8,
                List.of(new VideoFrameSample(1.0, "SMASH", badFrame, 0.5, 0.5, 0.0, 0.18)),
                false
        );

        VideoAnalysisResult res = analyzer.analyze(req);

        assertEquals(0, res.validFramesCount());
        assertEquals(0.0, res.overallScore());
        assertEquals("Insufficient Pose Visibility", res.playingStyle());
    }
}
