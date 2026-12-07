package com.badminton.coach.controller;

import com.badminton.coach.dto.CoverageDtos.CourtCoverageRequest;
import com.badminton.coach.dto.CoverageDtos.CourtCoverageResult;
import com.badminton.coach.dto.DashboardDtos.PerformanceDashboardReport;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisRequest;
import com.badminton.coach.dto.FootworkDtos.FootworkAnalysisResult;
import com.badminton.coach.dto.PlayerDtos.CreatePlayerRequest;
import com.badminton.coach.dto.PlayerDtos.UpdatePlayerRequest;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisRequest;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisResult;
import com.badminton.coach.dto.ReactionDtos.ReactionAnalysisRequest;
import com.badminton.coach.dto.ReactionDtos.ReactionAnalysisResult;
import com.badminton.coach.dto.VideoDtos.VideoAnalysisRequest;
import com.badminton.coach.dto.VideoDtos.VideoAnalysisResult;
import com.badminton.coach.model.Player;
import com.badminton.coach.model.TrainingSession;
import com.badminton.coach.service.PerformanceService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class TrainingController {

    private final PerformanceService coachService;

    public TrainingController(PerformanceService coachService) {
        this.coachService = coachService;
    }

    @GetMapping("/health")
    public Map<String, Object> healthCheck() {
        return Map.of(
                "status", "UP",
                "service", "XR + AI Badminton Smart Coach",
                "runtime", System.getProperty("java.version"),
                "analyzers", coachService.getRegisteredAnalyzers(),
                "timestamp", Instant.now().toString()
        );
    }

    // Player endpoints

    @GetMapping("/players")
    public List<Player> fetchPlayers() {
        return coachService.listPlayers();
    }

    @GetMapping("/players/{playerId}")
    public Player fetchPlayer(@PathVariable("playerId") Long playerId) {
        return coachService.getPlayer(playerId);
    }

    @PostMapping("/players")
    @ResponseStatus(HttpStatus.CREATED)
    public Player registerPlayer(@Valid @RequestBody CreatePlayerRequest payload) {
        return coachService.createPlayer(payload);
    }

    @PutMapping("/players/{playerId}")
    public Player modifyPlayer(@PathVariable("playerId") Long playerId,
                               @Valid @RequestBody UpdatePlayerRequest payload) {
        return coachService.updatePlayer(playerId, payload);
    }

    @DeleteMapping("/players/{playerId}")
    public Map<String, Object> removePlayer(@PathVariable("playerId") Long playerId) {
        coachService.deletePlayer(playerId);
        return Map.of("deleted", true, "playerId", playerId);
    }

    // Performance analysis endpoints

    @PostMapping("/training/footwork/analyze")
    public FootworkAnalysisResult evaluateFootwork(@Valid @RequestBody FootworkAnalysisRequest payload) {
        return coachService.analyzeFootwork(payload);
    }

    @PostMapping("/training/posture/analyze")
    public PostureAnalysisResult evaluatePosture(@Valid @RequestBody PostureAnalysisRequest payload) {
        return coachService.analyzePosture(payload);
    }

    @PostMapping("/training/reaction/analyze")
    public ReactionAnalysisResult evaluateReaction(@Valid @RequestBody ReactionAnalysisRequest payload) {
        return coachService.analyzeReaction(payload);
    }

    @PostMapping("/training/coverage/analyze")
    public CourtCoverageResult evaluateCoverage(@Valid @RequestBody CourtCoverageRequest payload) {
        return coachService.analyzeCourtCoverage(payload);
    }

    @PostMapping("/training/video/analyze")
    public VideoAnalysisResult evaluateVideo(@Valid @RequestBody VideoAnalysisRequest payload) {
        return coachService.analyzeVideo(payload);
    }

    // Session history & dashboard endpoints

    @GetMapping("/sessions")
    public List<TrainingSession> fetchSessions(
            @RequestParam(name = "playerId", required = false) Long playerId,
            @RequestParam(name = "trainingType", required = false) String trainingType,
            @RequestParam(name = "dataSource", required = false) String dataSource
    ) {
        return coachService.listSessions(playerId, trainingType, dataSource);
    }

    @GetMapping("/sessions/{sessionId}")
    public TrainingSession fetchSession(@PathVariable("sessionId") Long sessionId) {
        return coachService.getSession(sessionId);
    }

    @DeleteMapping("/sessions/{sessionId}")
    public Map<String, Object> removeSession(@PathVariable("sessionId") Long sessionId) {
        coachService.deleteSession(sessionId);
        return Map.of("deleted", true, "sessionId", sessionId);
    }

    @GetMapping("/dashboard")
    public PerformanceDashboardReport fetchDashboard(
            @RequestParam(name = "playerId", required = false) Long playerId,
            @RequestParam(name = "dataSource", required = false) String dataSource
    ) {
        return coachService.buildDashboardReport(playerId, dataSource);
    }
}
