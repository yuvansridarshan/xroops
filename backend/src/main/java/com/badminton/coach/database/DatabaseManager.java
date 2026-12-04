package com.badminton.coach.database;

import com.badminton.coach.model.DataSourceType;
import com.badminton.coach.model.DifficultyLevel;
import com.badminton.coach.model.Player;
import com.badminton.coach.model.TrainingSession;
import com.badminton.coach.model.TrainingType;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Repository;

import java.io.File;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Handles SQLite persistence via direct Java JDBC (Connection, PreparedStatement, ResultSet).
 */
@Repository
public class DatabaseManager {

    private final String jdbcUrl;

    public DatabaseManager(@Value("${coach.database.path:data/badminton_coach.db}") String dbPath) {
        this.jdbcUrl = resolveJdbcUrl(dbPath);
        initializeSchema();
    }

    private String resolveJdbcUrl(String dbPath) {
        if (dbPath == null || dbPath.isBlank() || dbPath.startsWith(":memory:")) {
            return "jdbc:sqlite::memory:";
        }
        if (dbPath.startsWith("jdbc:sqlite:")) {
            return dbPath;
        }
        File dbFile = new File(dbPath);
        File parent = dbFile.getParentFile();
        if (parent != null && !parent.exists()) {
            parent.mkdirs();
        }
        return "jdbc:sqlite:" + dbFile.getAbsolutePath();
    }

    public Connection openConnection() throws SQLException {
        Connection conn = DriverManager.getConnection(jdbcUrl);
        try (Statement stmt = conn.createStatement()) {
            stmt.execute("PRAGMA foreign_keys = ON;");
        }
        return conn;
    }

    public final void initializeSchema() {
        String createPlayers = """
                CREATE TABLE IF NOT EXISTS players (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    skill_level TEXT NOT NULL DEFAULT 'INTERMEDIATE',
                    dominant_hand TEXT NOT NULL DEFAULT 'RIGHT',
                    height_cm REAL NOT NULL DEFAULT 175.0,
                    preferred_difficulty TEXT NOT NULL DEFAULT 'INTERMEDIATE',
                    created_at TEXT NOT NULL
                );
                """;

        String createSessions = """
                CREATE TABLE IF NOT EXISTS training_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    player_id INTEGER NOT NULL,
                    training_type TEXT NOT NULL,
                    difficulty TEXT NOT NULL DEFAULT 'INTERMEDIATE',
                    data_source TEXT NOT NULL DEFAULT 'CAMERA',
                    duration_seconds INTEGER NOT NULL DEFAULT 0,
                    footwork_accuracy REAL,
                    posture_score REAL,
                    avg_reaction_time_ms REAL,
                    fastest_reaction_time_ms REAL,
                    slowest_reaction_time_ms REAL,
                    court_coverage_pct REAL,
                    summary_feedback TEXT,
                    details_json TEXT,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
                );
                """;

        String idxPlayer = "CREATE INDEX IF NOT EXISTS idx_sessions_player ON training_sessions(player_id);";
        String idxCreated = "CREATE INDEX IF NOT EXISTS idx_sessions_created ON training_sessions(created_at);";

        try (Connection conn = openConnection(); Statement stmt = conn.createStatement()) {
            stmt.execute(createPlayers);
            stmt.execute(createSessions);
            stmt.execute(idxPlayer);
            stmt.execute(idxCreated);
            seedDefaultPlayerIfEmpty(conn);
        } catch (SQLException ex) {
            throw new IllegalStateException("Failed to initialize SQLite database schema: " + ex.getMessage(), ex);
        }
    }

    private void seedDefaultPlayerIfEmpty(Connection conn) throws SQLException {
        try (Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery("SELECT COUNT(*) FROM players")) {
            if (rs.next() && rs.getInt(1) == 0) {
                String sql = """
                        INSERT INTO players (name, skill_level, dominant_hand, height_cm, preferred_difficulty, created_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """;
                try (PreparedStatement ps = conn.prepareStatement(sql)) {
                    ps.setString(1, "Default Athlete");
                    ps.setString(2, "INTERMEDIATE");
                    ps.setString(3, "RIGHT");
                    ps.setDouble(4, 175.0);
                    ps.setString(5, "INTERMEDIATE");
                    ps.setString(6, Instant.now().toString());
                    ps.executeUpdate();
                }
            }
        }
    }

    // ==================== PLAYER OPERATIONS ====================

    public Player createPlayer(Player player) {
        String sql = """
                INSERT INTO players (name, skill_level, dominant_hand, height_cm, preferred_difficulty, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """;
        Instant now = Instant.now();
        try (Connection conn = openConnection();
             PreparedStatement ps = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
            ps.setString(1, player.getName());
            ps.setString(2, player.getSkillLevel());
            ps.setString(3, player.getDominantHand());
            ps.setDouble(4, player.getHeightCm());
            ps.setString(5, player.getPreferredDifficulty());
            ps.setString(6, now.toString());
            ps.executeUpdate();

            try (ResultSet keys = ps.getGeneratedKeys()) {
                if (keys.next()) {
                    player.setId(keys.getLong(1));
                }
            }
            player.setCreatedAt(now);
            return player;
        } catch (SQLException ex) {
            throw new RuntimeException("Failed to create player: " + ex.getMessage(), ex);
        }
    }

    public List<Player> findAllPlayers() {
        String sql = "SELECT id, name, skill_level, dominant_hand, height_cm, preferred_difficulty, created_at FROM players ORDER BY id ASC";
        List<Player> list = new ArrayList<>();
        try (Connection conn = openConnection();
             PreparedStatement ps = conn.prepareStatement(sql);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                list.add(mapPlayer(rs));
            }
            return list;
        } catch (SQLException ex) {
            throw new RuntimeException("Failed to fetch players: " + ex.getMessage(), ex);
        }
    }

    public Optional<Player> findPlayerById(Long id) {
        String sql = "SELECT id, name, skill_level, dominant_hand, height_cm, preferred_difficulty, created_at FROM players WHERE id = ?";
        try (Connection conn = openConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setLong(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return Optional.of(mapPlayer(rs));
                }
                return Optional.empty();
            }
        } catch (SQLException ex) {
            throw new RuntimeException("Failed to find player by id: " + ex.getMessage(), ex);
        }
    }

    public boolean updatePlayer(Player player) {
        String sql = """
                UPDATE players
                SET name = ?, skill_level = ?, dominant_hand = ?, height_cm = ?, preferred_difficulty = ?
                WHERE id = ?
                """;
        try (Connection conn = openConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, player.getName());
            ps.setString(2, player.getSkillLevel());
            ps.setString(3, player.getDominantHand());
            ps.setDouble(4, player.getHeightCm());
            ps.setString(5, player.getPreferredDifficulty());
            ps.setLong(6, player.getId());
            return ps.executeUpdate() > 0;
        } catch (SQLException ex) {
            throw new RuntimeException("Failed to update player: " + ex.getMessage(), ex);
        }
    }

    public boolean deletePlayer(Long id) {
        String sql = "DELETE FROM players WHERE id = ?";
        try (Connection conn = openConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setLong(1, id);
            return ps.executeUpdate() > 0;
        } catch (SQLException ex) {
            throw new RuntimeException("Failed to delete player: " + ex.getMessage(), ex);
        }
    }

    // ==================== TRAINING SESSION OPERATIONS ====================

    public TrainingSession saveSession(TrainingSession session) {
        String sql = """
                INSERT INTO training_sessions (
                    player_id, training_type, difficulty, data_source, duration_seconds,
                    footwork_accuracy, posture_score, avg_reaction_time_ms,
                    fastest_reaction_time_ms, slowest_reaction_time_ms,
                    court_coverage_pct, summary_feedback, details_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """;
        Instant now = session.getCreatedAt() != null ? session.getCreatedAt() : Instant.now();
        try (Connection conn = openConnection();
             PreparedStatement ps = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
            ps.setLong(1, session.getPlayerId());
            ps.setString(2, session.getTrainingType().name());
            ps.setString(3, session.getDifficulty().name());
            ps.setString(4, session.getDataSource().name());
            ps.setInt(5, session.getDurationSeconds());
            setNullableDouble(ps, 6, session.getFootworkAccuracy());
            setNullableDouble(ps, 7, session.getPostureScore());
            setNullableDouble(ps, 8, session.getAvgReactionTimeMs());
            setNullableDouble(ps, 9, session.getFastestReactionTimeMs());
            setNullableDouble(ps, 10, session.getSlowestReactionTimeMs());
            setNullableDouble(ps, 11, session.getCourtCoveragePct());
            ps.setString(12, session.getSummaryFeedback());
            ps.setString(13, session.getDetailsJson());
            ps.setString(14, now.toString());
            ps.executeUpdate();

            try (ResultSet keys = ps.getGeneratedKeys()) {
                if (keys.next()) {
                    session.setId(keys.getLong(1));
                }
            }
            session.setCreatedAt(now);
            return session;
        } catch (SQLException ex) {
            throw new RuntimeException("Failed to save training session: " + ex.getMessage(), ex);
        }
    }

    public List<TrainingSession> findSessions(Long playerId, String trainingType, String dataSource) {
        StringBuilder sql = new StringBuilder("""
                SELECT s.*, p.name AS player_name
                FROM training_sessions s
                JOIN players p ON s.player_id = p.id
                WHERE 1 = 1
                """);
        List<Object> params = new ArrayList<>();

        if (playerId != null) {
            sql.append(" AND s.player_id = ?");
            params.add(playerId);
        }
        if (trainingType != null && !trainingType.isBlank() && !"ALL".equalsIgnoreCase(trainingType)) {
            sql.append(" AND s.training_type = ?");
            params.add(TrainingType.fromString(trainingType).name());
        }
        if (dataSource != null && !dataSource.isBlank() && !"ALL".equalsIgnoreCase(dataSource)) {
            sql.append(" AND s.data_source = ?");
            params.add(DataSourceType.fromString(dataSource).name());
        }
        sql.append(" ORDER BY s.created_at DESC, s.id DESC");

        List<TrainingSession> results = new ArrayList<>();
        try (Connection conn = openConnection();
             PreparedStatement ps = conn.prepareStatement(sql.toString())) {
            for (int i = 0; i < params.size(); i++) {
                Object param = params.get(i);
                if (param instanceof Long l) {
                    ps.setLong(i + 1, l);
                } else {
                    ps.setString(i + 1, param.toString());
                }
            }
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    results.add(mapSession(rs));
                }
            }
            return results;
        } catch (SQLException ex) {
            throw new RuntimeException("Failed to query training sessions: " + ex.getMessage(), ex);
        }
    }

    public Optional<TrainingSession> findSessionById(Long id) {
        String sql = """
                SELECT s.*, p.name AS player_name
                FROM training_sessions s
                JOIN players p ON s.player_id = p.id
                WHERE s.id = ?
                """;
        try (Connection conn = openConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setLong(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return Optional.of(mapSession(rs));
                }
                return Optional.empty();
            }
        } catch (SQLException ex) {
            throw new RuntimeException("Failed to fetch training session: " + ex.getMessage(), ex);
        }
    }

    public boolean deleteSession(Long id) {
        String sql = "DELETE FROM training_sessions WHERE id = ?";
        try (Connection conn = openConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setLong(1, id);
            return ps.executeUpdate() > 0;
        } catch (SQLException ex) {
            throw new RuntimeException("Failed to delete training session: " + ex.getMessage(), ex);
        }
    }

    private Player mapPlayer(ResultSet rs) throws SQLException {
        return new Player(
                rs.getLong("id"),
                rs.getString("name"),
                rs.getString("skill_level"),
                rs.getString("dominant_hand"),
                rs.getDouble("height_cm"),
                rs.getString("preferred_difficulty"),
                Instant.parse(rs.getString("created_at"))
        );
    }

    private TrainingSession mapSession(ResultSet rs) throws SQLException {
        return new TrainingSession(
                rs.getLong("id"),
                rs.getLong("player_id"),
                rs.getString("player_name"),
                TrainingType.fromString(rs.getString("training_type")),
                DifficultyLevel.fromString(rs.getString("difficulty")),
                DataSourceType.fromString(rs.getString("data_source")),
                rs.getInt("duration_seconds"),
                getNullableDouble(rs, "footwork_accuracy"),
                getNullableDouble(rs, "posture_score"),
                getNullableDouble(rs, "avg_reaction_time_ms"),
                getNullableDouble(rs, "fastest_reaction_time_ms"),
                getNullableDouble(rs, "slowest_reaction_time_ms"),
                getNullableDouble(rs, "court_coverage_pct"),
                rs.getString("summary_feedback"),
                rs.getString("details_json"),
                Instant.parse(rs.getString("created_at"))
        );
    }

    private void setNullableDouble(PreparedStatement ps, int index, Double value) throws SQLException {
        if (value == null) {
            ps.setNull(index, Types.REAL);
        } else {
            ps.setDouble(index, value);
        }
    }

    private Double getNullableDouble(ResultSet rs, String col) throws SQLException {
        double val = rs.getDouble(col);
        return rs.wasNull() ? null : val;
    }
}
