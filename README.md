# XR + AI Badminton Smart Coach

A complete, low-cost, mobile-friendly badminton training application combining **Extended Reality (Three.js + WebXR)**, **client-side AI Pose Estimation (MediaPipe Pose)**, **React.js + Tailwind CSS**, and a **Java 21 + Spring Boot + SQLite (JDBC)** analytics backend — requiring only a standard smartphone or laptop camera.

---

## Core Modules

1. **AI Video Gameplay Coach (`/video-analysis`)**
   - Upload any local badminton match or practice recording (`.mp4`, `.mov`, `.webm`) directly from your phone or computer.
   - Runs frame-by-frame **MediaPipe Pose** locally in the browser to extract joint angles, stroke/stance phases (`SMASH`, `LUNGE`, `SERVE`, `DEFENSIVE_STANCE`), and court movement.
   - Sends the extracted pose timeline to Java's `VideoMatchAnalyzer` (`POST /api/training/video/analyze`) to identify your **Playing Style**, **overall score**, **all recurring mistakes with clickable video timestamps**, **why each mistake hurts your game**, **exact biomechanical corrections**, and a **personalized practice plan**.

2. **XR Footwork Trainer (`/xr-footwork`)**
   - Manual 4-corner perspective court calibration (`6.1m × 6.7m` BWF half-court) with assisted court-line detection.
   - Real-time **Three.js + WebXR** 3D virtual footprints, directional arrows, and target pads with automatic **3D camera-overlay fallback** on non-ARCore/desktop browsers.
   - Six-direction badminton footwork training (Front-Left, Front-Right, Mid-Left, Mid-Right, Rear-Left, Rear-Right) with Beginner, Intermediate, and Advanced tiers.
   - Visual + Web Audio + Speech Synthesis voice coaching cues.
   - Real-time player foot-position tracking via MediaPipe Pose + homography projection, scored and stored by Java's `FootworkAnalyzer`.

2. **AI Posture Correction (`/posture`)**
   - Real-time **MediaPipe Pose** tracking executed locally in the browser (WASM + GPU/CPU delegate).
   - Live skeletal overlay highlighting **correct joint angles in neon green** and **incorrect angles in red**.
   - Biomechanical evaluation for **Smash**, **Serve**, **Lunge**, and **Defensive Stance**.
   - Strict low-confidence landmark handling (never generates fake/random performance scores when joints are occluded).
   - Joint angles sent to Java's `PostureAnalyzer` for authoritative scoring and coaching corrections.

3. **Reaction Time Trainer (`/reaction`)**
   - Generates randomized virtual targets across the court.
   - Separately measures **movement initiation reaction time** (when displacement exceeds threshold) and **total target reach time**.
   - Uses Java's `ReactionTimeAnalyzer` to calculate average, fastest, slowest, and consistency metrics plus **adaptive difficulty progression**.

4. **Court Coverage Analysis (`/coverage`)**
   - Tracks movement trajectories in real-world meters across the half-court.
   - Renders a smooth thermal **movement heatmap** over scaled BWF court markings.
   - Uses Java's `CourtCoverageAnalyzer` to calculate spatial coverage percentage, zone balance, frequently covered zones, weak zones, and personalized improvement drills.

5. **Performance Dashboard, History & Settings (`/dashboard`, `/history`, `/settings`)**
   - KPI overview (total sessions, footwork accuracy, posture score, average/best reaction time, court coverage %, training duration).
   - Interactive **Chart.js** progression graphs.
   - Explicit separation and filtering between **Live Camera (`CAMERA`)** measurements and **Demonstration Mode (`SIMULATED`)** sessions.
   - Full session inspection modal, CSV export, and SQLite player profile management.

---

## Architecture & Tech Stack

| Layer | Technology |
|---|---|
| Frontend UI | React 18, Vite 5, Tailwind CSS, Lucide Icons, Chart.js (`react-chartjs-2`) |
| Augmented Reality | Three.js + WebXR (`immersive-ar`) with 3D WebRTC Camera Overlay fallback |
| Computer Vision / AI | MediaPipe Pose (`@mediapipe/tasks-vision` `PoseLandmarker`) in-browser |
| Backend Core | **Java 21**, Spring Boot 3.3, Maven |
| Database | **SQLite** via pure **Java JDBC** (`org.xerial:sqlite-jdbc`) |
| Testing | JUnit 5 (unit & integration tests for all analyzers, JDBC, and service layer) |

### Key Java Backend Classes (`backend/src/main/java/com/badminton/coach/`)

- `model/BaseEntity.java`, `model/Player.java`, `model/TrainingSession.java` — Encapsulation & inheritance for domain entities.
- `analyzer/PerformanceAnalyzer.java` — Abstract generic base analyzer enforcing validation and polymorphic `analyze()` / `generateCoachingFeedback()`.
- `analyzer/FootworkAnalyzer.java` — Six-direction accuracy, spatial precision, and per-corner breakdown.
- `analyzer/PostureAnalyzer.java` — Biomechanical angle rules for Smash, Serve, Lunge, and Defensive Stance.
- `analyzer/ReactionTimeAnalyzer.java` — Separate movement-initiation vs. total reach statistics and adaptive difficulty recommendation.
- `analyzer/CourtCoverageAnalyzer.java` — 6×7 heatmap grid intensities, 7 tactical zones, coverage %, weak-zone detection, and personalized suggestions.
- `database/DatabaseManager.java` — Pure JDBC SQLite schema management, parameterized CRUD for `players` and `training_sessions`.
- `service/PerformanceService.java` — Coordinates analyzers, dashboard aggregations, and database persistence.
- `controller/TrainingController.java` — Complete REST API under `/api/*`.

---

## Installation & Running Locally (Desktop)

### Prerequisites
- **Java 21** (JDK 21) and **Apache Maven 3.9+**
- **Node.js 18+** and **npm**

### 1. Start the Java 21 Backend (Port `8080`)

```powershell
# Option A: Using the helper script (Windows PowerShell)
.\start-backend.ps1

# Option B: Direct Maven command
cd backend
mvn spring-boot:run
```

The SQLite database is created automatically at `backend/data/badminton_coach.db` with a default athlete profile.
Verify health: `http://localhost:8080/api/health`

### 2. Install Dependencies & Start the React Frontend (Port `5173`)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in Chrome or Edge.
(`localhost` is a secure browser context, so WebRTC camera access works immediately!)

---

## Accessing from an Android Smartphone (Camera & WebXR)

Mobile browsers require **HTTPS** to enable camera permissions (`getUserMedia`) and **WebXR** over a local Wi-Fi network.

1. Connect your PC and Android smartphone to the **same Wi-Fi network**.
2. Find your PC's local LAN IP address on Windows:
   ```powershell
   ipconfig
   ```
   Look for **IPv4 Address** (for example, `192.168.1.25`).
3. Start the Java backend:
   ```powershell
   .\start-backend.ps1
   ```
4. Start the frontend with **HTTPS enabled**:
   ```powershell
   .\start-frontend.ps1 -Https
   ```
   *(Or manually: `cd frontend`, set `VITE_HTTPS=true`, then run `npm run dev`.)*
5. On your Android smartphone (Chrome):
   - Open `https://<YOUR-PC-IP>:5173` (e.g. `https://192.168.1.25:5173`).
   - Tap **Advanced → Proceed** to accept the local Vite development SSL certificate.
   - Allow **Camera** permissions when prompted.
   - Vite automatically proxies `/api/*` requests to your Java backend on port `8080` over the same HTTPS origin (no mixed-content issues!).
6. **Court Placement & Safety**:
   - Mount your phone on a tripod or stable stand **2.5 to 3.5 meters behind the rear baseline** at ~1.2–1.5 m height so the entire half-court is visible and the athlete never steps near the equipment.
   - Open **XR Footwork → Calibrate Court**, drag the 4 neon corner markers onto your real half-court corners, and click **Save Calibration**.
   - On ARCore-enabled Android Chrome devices, tap **Enter WebXR**; on all other devices, the **3D Camera XR Overlay** works seamlessly out of the box.

*(Alternative USB method for Android: connect via USB with USB Debugging enabled and run `adb reverse tcp:5173 tcp:5173`, then open `http://localhost:5173` on the phone!)*

---

## Running Java Unit Tests

```powershell
cd backend
mvn test
```

Runs JUnit 5 suites covering:
- `FootworkAnalyzerTest`
- `PostureAnalyzerTest`
- `ReactionTimeAnalyzerTest`
- `CourtCoverageAnalyzerTest`
- `DatabaseManagerTest` (SQLite JDBC persistence)
- `PerformanceServiceTest` (end-to-end dashboard & data-source filtering)

---

## Demonstration Mode vs. Real Camera Data

- Every training module includes an explicit **Demo Mode** so you can test the full workflow without a physical badminton court.
- Simulated sessions are strictly marked `SIMULATED` in the UI, REST payloads, and SQLite database, while live webcam/phone measurements are tagged `CAMERA`.
- Use the **All Data / Real Camera / Demo Only** filter on the Performance Dashboard and Training History pages to inspect real camera progress independently.
