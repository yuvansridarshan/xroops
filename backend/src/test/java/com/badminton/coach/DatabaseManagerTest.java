package com.badminton.coach;

import com.badminton.coach.database.DatabaseManager;
import com.badminton.coach.model.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class DatabaseManagerTest {

    @Test
    void persistsPlayersAndSessionsInSqliteViaJdbc(@TempDir Path tempDir) {
        String dbFile = tempDir.resolve("test_coach.db").toString();
        DatabaseManager db = new DatabaseManager(dbFile);

        List<Player> initial = db.findAllPlayers();
        assertEquals(1, initial.size(), "Should seed one default player automatically");

        Player created = new Player();
        created.setName("Ananya");
        created.setSkillLevel("ADVANCED");
        created.setDominantHand("LEFT");
        created.setHeightCm(168.0);
        created.setPreferredDifficulty("ADVANCED");

        Player savedPlayer = db.createPlayer(created);
        assertNotNull(savedPlayer.getId());

        TrainingSession session = new TrainingSession();
        session.setPlayerId(savedPlayer.getId());
        session.setTrainingType(TrainingType.FOOTWORK);
        session.setDifficulty(DifficultyLevel.ADVANCED);
        session.setDataSource(DataSourceType.CAMERA);
        session.setDurationSeconds(90);
        session.setFootworkAccuracy(91.5);
        session.setCourtCoveragePct(78.2);
        session.setSummaryFeedback("Strong six-direction coverage.");
        session.setDetailsJson("{\"hits\":11}");

        TrainingSession savedSession = db.saveSession(session);
        assertNotNull(savedSession.getId());

        List<TrainingSession> cameraSessions = db.findSessions(savedPlayer.getId(), "FOOTWORK", "CAMERA");
        assertEquals(1, cameraSessions.size());
        assertEquals("Ananya", cameraSessions.get(0).getPlayerName());
        assertEquals(91.5, cameraSessions.get(0).getFootworkAccuracy());

        List<TrainingSession> simSessions = db.findSessions(savedPlayer.getId(), "FOOTWORK", "SIMULATED");
        assertTrue(simSessions.isEmpty());

        assertTrue(db.deleteSession(savedSession.getId()));
        assertTrue(db.findSessionById(savedSession.getId()).isEmpty());
    }
}
