package com.badminton.coach;

import com.badminton.coach.analyzer.*;
import com.badminton.coach.database.DatabaseManager;
import com.badminton.coach.dto.DashboardDtos.PerformanceDashboardReport;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisRequest;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisResult;
import com.badminton.coach.dto.FootworkDtos.FootworkStepInput;
import com.badminton.coach.dto.PostureDtos.JointAnglesInput;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisRequest;
import com.badminton.coach.dto.ReactionDtos.ReactionAnalysisRequest;
import com.badminton.coach.dto.ReactionDtos.ReactionTrialInput;
import com.badminton.coach.service.PerformanceService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class PerformanceServiceTest {

    @Test
    void aggregatesDashboardMetricsAcrossAllTrainingModules(@TempDir Path tempDir) {
        DatabaseManager db = new DatabaseManager(tempDir.resolve("svc_test.db").toString());
        PostureAnalyzer postureAnalyzer = new PostureAnalyzer();
        PerformanceService service = new PerformanceService(
                db,
                new FootworkAnalyzer(),
                postureAnalyzer,
                new ReactionTimeAnalyzer(),
                new CourtCoverageAnalyzer(),
                new VideoMatchAnalyzer(postureAnalyzer),
                new ObjectMapper()
        );

        Long playerId = service.listPlayers().get(0).getId();

        FootworkAnalysisResult fw = service.analyzeFootwork(new FootworkAnalysisRequest(
                playerId, "INTERMEDIATE", "CAMERA", 60,
                List.of(
                        new FootworkStepInput("FRONT_LEFT", 1.1, 1.3, 1.15, 1.35, true, 1200, 0.92),
                        new FootworkStepInput("REAR_RIGHT", 5.1, 5.7, 5.05, 5.65, true, 1400, 0.90)
                ),
                List.of(),
                true
        ));
        assertNotNull(fw.savedSessionId());

        service.analyzePosture(new PostureAnalysisRequest(
                playerId, "SMASH", "RIGHT", "INTERMEDIATE", "CAMERA", 45,
                new JointAnglesInput(145.0, 148.0, 140.0, 18.0, 155.0, 100.0, 1.2, 0.92),
                null,
                true
        ));

        service.analyzeReaction(new ReactionAnalysisRequest(
                playerId, "INTERMEDIATE", "SIMULATED", 40,
                List.of(
                        new ReactionTrialInput("FRONT_RIGHT", 5.0, 1.4, 290.0, 700.0, 990.0, true, true, 0.95)
                ),
                List.of(),
                true
        ));

        PerformanceDashboardReport allReport = service.buildDashboardReport(playerId, "ALL");
        assertEquals(3, allReport.totalSessions());
        assertEquals(2, allReport.cameraSessions());
        assertEquals(1, allReport.simulatedSessions());
        assertEquals(145, allReport.totalTrainingDurationSeconds());
        assertEquals(100.0, allReport.averageFootworkAccuracy());
        assertEquals(100.0, allReport.averagePostureScore());
        assertEquals(290.0, allReport.averageReactionTimeMs());

        PerformanceDashboardReport cameraOnly = service.buildDashboardReport(playerId, "CAMERA");
        assertEquals(2, cameraOnly.totalSessions());
        assertNull(cameraOnly.averageReactionTimeMs());
    }
}
