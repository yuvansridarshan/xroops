package com.badminton.coach.analyzer;

import com.badminton.coach.dto.PostureDtos.JointEvaluation;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisRequest;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisResult;
import com.badminton.coach.dto.VideoDtos.ActionBreakdownItem;
import com.badminton.coach.dto.VideoDtos.VideoAnalysisRequest;
import com.badminton.coach.dto.VideoDtos.VideoAnalysisResult;
import com.badminton.coach.dto.VideoDtos.VideoFrameSample;
import com.badminton.coach.dto.VideoDtos.VideoMistake;
import com.badminton.coach.exception.ValidationException;
import com.badminton.coach.model.DataSourceType;
import com.badminton.coach.model.PostureStanceType;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Analyzes frame-by-frame pose data extracted from an uploaded badminton playing video,
 * identifying playing style, timestamped biomechanical & movement mistakes, severity,
 * and actionable correction drills.
 */
@Component
public class VideoMatchAnalyzer extends PerformanceAnalyzer<VideoAnalysisRequest, VideoAnalysisResult> {

    private static final double MIN_VIDEO_FRAME_CONFIDENCE = 0.48;

    private final PostureAnalyzer postureAnalyzer;

    public VideoMatchAnalyzer(PostureAnalyzer postureAnalyzer) {
        this.postureAnalyzer = postureAnalyzer;
    }

    @Override
    public String getAnalyzerName() {
        return "VideoMatchAnalyzer";
    }

    @Override
    protected void validateInput(VideoAnalysisRequest input) {
        if (input == null) {
            throw new ValidationException("Video analysis request cannot be null.");
        }
        if (input.frames() == null || input.frames().isEmpty()) {
            throw new ValidationException("At least one extracted video pose frame is required.");
        }
    }

    @Override
    protected VideoAnalysisResult executeAnalysis(VideoAnalysisRequest input) {
        DataSourceType dataSource = DataSourceType.fromString(input.dataSource());
        String title = (input.videoTitle() == null || input.videoTitle().isBlank())
                ? "Uploaded Badminton Gameplay"
                : input.videoTitle().trim();

        int totalFrames = input.frames().size();
        int validFrames = 0;
        int lowConfFrames = 0;
        double confidenceSum = 0.0;

        Map<String, List<Double>> actionScores = new LinkedHashMap<>();
        for (PostureStanceType st : PostureStanceType.values()) {
            actionScores.put(st.name(), new ArrayList<>());
        }

        // Accumulators for recurring joint mistakes keyed by "STANCE:jointKey:LOW|HIGH"
        Map<String, MistakeAccumulator> faultMap = new LinkedHashMap<>();
        Map<String, Integer> strengthCounts = new LinkedHashMap<>();

        List<Double> framePostureScores = new ArrayList<>();
        List<Double> frameXPositions = new ArrayList<>();
        List<Double> frameYPositions = new ArrayList<>();
        double totalNormalizedTravel = 0.0;
        Double prevX = null;
        Double prevY = null;

        for (VideoFrameSample frame : input.frames()) {
            if (frame == null) {
                continue;
            }
            confidenceSum += frame.confidence();
            if (frame.confidence() < MIN_VIDEO_FRAME_CONFIDENCE || frame.angles() == null) {
                lowConfFrames++;
                continue;
            }

            PostureStanceType stance = safeStance(frame.detectedAction());
            PostureAnalysisResult eval = postureAnalyzer.analyze(new PostureAnalysisRequest(
                    input.playerId(),
                    stance.name(),
                    input.dominantHand(),
                    input.difficulty(),
                    dataSource.name(),
                    0,
                    frame.angles(),
                    null,
                    false
            ));

            if (!eval.validMeasurement()) {
                lowConfFrames++;
                continue;
            }

            validFrames++;
            framePostureScores.add(eval.postureScore());
            actionScores.get(stance.name()).add(eval.postureScore());

            if (frame.normalizedX() != null && frame.normalizedY() != null) {
                double nx = clamp(frame.normalizedX(), 0.0, 1.0);
                double ny = clamp(frame.normalizedY(), 0.0, 1.0);
                frameXPositions.add(nx);
                frameYPositions.add(ny);
                if (prevX != null && prevY != null) {
                    double step = euclideanDistance(prevX, prevY, nx, ny);
                    if (step <= 0.45) {
                        totalNormalizedTravel += step;
                    }
                }
                prevX = nx;
                prevY = ny;
            }

            for (JointEvaluation je : eval.jointEvaluations().values()) {
                if ("INCORRECT".equals(je.status()) && je.measuredValue() != null) {
                    String direction = je.measuredValue() < je.idealMin() ? "LOW" : "HIGH";
                    String faultKey = stance.name() + ":" + je.jointName() + ":" + direction;
                    MistakeAccumulator acc = faultMap.computeIfAbsent(
                            faultKey,
                            k -> new MistakeAccumulator(stance.name(), je.jointName(), je.label(), direction, je)
                    );
                    acc.record(frame.timestampSec(), je.measuredValue(), je.score());
                } else if ("CORRECT".equals(je.status())) {
                    String strengthKey = stance.name() + ":" + je.label();
                    strengthCounts.merge(strengthKey, 1, Integer::sum);
                }
            }
        }

        double avgConfidence = totalFrames > 0 ? round2(confidenceSum / totalFrames) : 0.0;

        if (validFrames == 0) {
            return new VideoAnalysisResult(
                    title,
                    0.0,
                    "Insufficient Pose Visibility",
                    "The player's full body could not be tracked reliably in this clip. Record from behind the baseline with bright lighting and minimal occlusion.",
                    totalFrames,
                    0,
                    lowConfFrames,
                    avgConfidence,
                    0.0,
                    0.0,
                    0.0,
                    Map.of(),
                    List.of(),
                    List.of(),
                    List.of("Re-record the clip with the camera 2.5–3.5m behind the baseline so head-to-ankle landmarks stay visible."),
                    dataSource.name(),
                    null
            );
        }

        double postureScore = round2(computeMean(framePostureScores));

        // Movement activity & horizontal court balance from tracked ground anchor
        double avgStepPerFrame = frameXPositions.size() > 1
                ? totalNormalizedTravel / (frameXPositions.size() - 1)
                : 0.0;
        double movementActivityScore = round2(clamp((avgStepPerFrame / 0.065) * 100.0, 28.0, 100.0));

        double recoveryBalanceScore = 75.0;
        double leftShare = 0.5;
        double rightShare = 0.5;
        if (frameXPositions.size() >= 4) {
            long leftFrames = frameXPositions.stream().filter(x -> x < 0.45).count();
            long rightFrames = frameXPositions.stream().filter(x -> x > 0.55).count();
            long centerFrames = frameXPositions.size() - leftFrames - rightFrames;
            leftShare = (double) leftFrames / frameXPositions.size();
            rightShare = (double) rightFrames / frameXPositions.size();
            double centerShare = (double) centerFrames / frameXPositions.size();

            double sideSkew = Math.abs(leftShare - rightShare);
            double balancePart = clamp(100.0 - sideSkew * 120.0, 30.0, 100.0);
            double recoveryPart = centerShare >= 0.18 ? 95.0 : clamp(45.0 + centerShare * 250.0, 45.0, 95.0);
            recoveryBalanceScore = round2(balancePart * 0.6 + recoveryPart * 0.4);
        }

        // Build per-action breakdown
        Map<String, ActionBreakdownItem> breakdown = new LinkedHashMap<>();
        for (Map.Entry<String, List<Double>> entry : actionScores.entrySet()) {
            List<Double> scores = entry.getValue();
            if (scores.isEmpty()) {
                continue;
            }
            breakdown.put(entry.getKey(), new ActionBreakdownItem(
                    entry.getKey(),
                    formatStanceLabel(entry.getKey()),
                    scores.size(),
                    round2((scores.size() * 100.0) / validFrames),
                    round2(computeMean(scores))
            ));
        }

        // Convert accumulated joint faults into ranked VideoMistake items
        List<VideoMistake> mistakes = new ArrayList<>();
        int idx = 1;
        for (MistakeAccumulator acc : faultMap.values()) {
            double occurrenceRatio = (double) acc.count / validFrames;
            String severity = determineSeverity(acc.avgScore(), occurrenceRatio, acc.count);
            MistakeTemplate meta = describeMistake(acc.stance, acc.jointKey, acc.direction, acc.sampleEval);

            mistakes.add(new VideoMistake(
                    "M-" + (idx++),
                    meta.title(),
                    meta.category(),
                    severity,
                    formatStanceLabel(acc.stance),
                    acc.count,
                    acc.distinctTimestamps(),
                    "Avg " + round2(acc.avgMeasured()) + acc.sampleEval.unit()
                            + " across " + acc.count + " frame(s)",
                    acc.sampleEval.idealMin() + "–" + acc.sampleEval.idealMax() + acc.sampleEval.unit(),
                    meta.impact(),
                    acc.sampleEval.instruction(),
                    meta.drill()
            ));
        }

        // Add court movement / recovery mistakes if detected across the clip
        if (frameXPositions.size() >= 6 && movementActivityScore < 55.0) {
            mistakes.add(new VideoMistake(
                    "M-" + (idx++),
                    "Static Footwork / Late Split-Step",
                    "Footwork & Mobility",
                    "MEDIUM",
                    "Full Rally",
                    frameXPositions.size(),
                    List.of(round2(input.frames().get(0).timestampSec())),
                    "Low frame-to-frame court displacement (activity " + movementActivityScore + "/100)",
                    "Active split-step & push-off between shots",
                    "Standing flat-footed delays your first step to drop shots and deep clears.",
                    "Perform a light split-step hop just before your opponent contacts the shuttle and stay on the balls of your feet.",
                    "Run 3 sets of 10-step Six-Direction XR Footwork drills focusing on explosive push-off."
            ));
        }

        if (frameXPositions.size() >= 6 && Math.abs(leftShare - rightShare) > 0.42) {
            String neglectedSide = leftShare < rightShare ? "Left (Backhand)" : "Right (Forehand)";
            mistakes.add(new VideoMistake(
                    "M-" + (idx++),
                    "Court Positioning Imbalance (" + neglectedSide + " Exposed)",
                    "Court Coverage",
                    "MEDIUM",
                    "Rally Positioning",
                    frameXPositions.size(),
                    List.of(round2(input.frames().get(input.frames().size() / 2).timestampSec())),
                    "Left " + Math.round(leftShare * 100) + "% vs Right " + Math.round(rightShare * 100) + "%",
                    "Balanced center-base recovery (~40–60% split)",
                    "Camping on one side leaves the opposite sideline open for easy cross-court winners.",
                    "Immediately recover toward the center T-base after every corner stroke before tracking the next reply.",
                    "Practice alternating Forehand-to-Backhand shadow recovery drills and review your Court Coverage Heatmap."
            ));
        }

        mistakes.sort(Comparator
                .comparingInt((VideoMistake m) -> severityRank(m.severity()))
                .thenComparing(Comparator.comparingInt(VideoMistake::occurrenceCount).reversed()));

        // Limit to top 8 highest-value mistakes so coaching stays crisp and actionable
        if (mistakes.size() > 8) {
            mistakes = new ArrayList<>(mistakes.subList(0, 8));
        }

        // Build strengths list
        List<String> strengths = strengthCounts.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                .limit(4)
                .map(e -> {
                    String[] parts = e.getKey().split(":");
                    return "Consistent " + parts[1] + " alignment during " + formatStanceLabel(parts[0])
                            + " (" + e.getValue() + " strong frames).";
                })
                .toList();

        PlayingStyleInfo styleInfo = classifyPlayingStyle(breakdown, movementActivityScore, postureScore);

        double overallScore = round2(clamp(
                postureScore * 0.62 + movementActivityScore * 0.20 + recoveryBalanceScore * 0.18,
                0.0, 100.0
        ));

        List<String> practicePlan = buildPracticePlan(mistakes, styleInfo.name(), overallScore);

        return new VideoAnalysisResult(
                title,
                overallScore,
                styleInfo.name(),
                styleInfo.summary(),
                totalFrames,
                validFrames,
                lowConfFrames,
                avgConfidence,
                postureScore,
                movementActivityScore,
                recoveryBalanceScore,
                breakdown,
                mistakes,
                strengths,
                practicePlan,
                dataSource.name(),
                null
        );
    }

    @Override
    public List<String> generateCoachingFeedback(VideoAnalysisResult result) {
        List<String> feedback = new ArrayList<>();
        feedback.add("Playing Style: " + result.playingStyle() + " (Overall Score " + result.overallScore() + "/100).");
        if (result.mistakes().isEmpty()) {
            feedback.add("Clean mechanics across analyzed frames with no major recurring posture faults.");
        } else {
            VideoMistake top = result.mistakes().get(0);
            feedback.add("Top priority fix: " + top.title() + " — " + top.correctionInstruction());
        }
        return feedback;
    }

    private PostureStanceType safeStance(String action) {
        try {
            return PostureStanceType.fromString(action);
        } catch (Exception ex) {
            return PostureStanceType.DEFENSIVE_STANCE;
        }
    }

    private int severityRank(String severity) {
        return switch (severity) {
            case "HIGH" -> 0;
            case "MEDIUM" -> 1;
            default -> 2;
        };
    }

    private String determineSeverity(double avgJointScore, double occurrenceRatio, int count) {
        if (avgJointScore < 58.0 || (occurrenceRatio >= 0.30 && count >= 3)) {
            return "HIGH";
        }
        if (avgJointScore < 76.0 || occurrenceRatio >= 0.15 || count >= 2) {
            return "MEDIUM";
        }
        return "LOW";
    }

    private PlayingStyleInfo classifyPlayingStyle(
            Map<String, ActionBreakdownItem> breakdown,
            double movementScore,
            double postureScore
    ) {
        double smashPct = breakdown.containsKey("SMASH") ? breakdown.get("SMASH").sharePct() : 0.0;
        double lungePct = breakdown.containsKey("LUNGE") ? breakdown.get("LUNGE").sharePct() : 0.0;
        double defensePct = breakdown.containsKey("DEFENSIVE_STANCE") ? breakdown.get("DEFENSIVE_STANCE").sharePct() : 0.0;
        double servePct = breakdown.containsKey("SERVE") ? breakdown.get("SERVE").sharePct() : 0.0;

        if (smashPct >= 34.0) {
            return new PlayingStyleInfo(
                    "Aggressive Overhead Attacker",
                    "Frequent overhead striking (" + smashPct + "% of active frames). Maximize steep downward angles with high elbow extension and non-racket counterbalance."
            );
        }
        if (lungePct >= 30.0) {
            return new PlayingStyleInfo(
                    "Net-Control & Lunge Player",
                    "Strong net-approach presence (" + lungePct + "% lunge phases). Keep front knee alignment safe (85–122°) and torso upright for fast push-back recovery."
            );
        }
        if (defensePct >= 48.0) {
            return new PlayingStyleInfo(
                    "Counter-Punching Defender",
                    "High ready-stance discipline (" + defensePct + "% defensive phases). Maintain a low athletic knee bend and proactive forward lean to turn smashes into flat drives."
            );
        }
        if (servePct >= 40.0) {
            return new PlayingStyleInfo(
                    "Service & Third-Shot Tactician",
                    "Focused on controlled service sequences (" + servePct + "%). Keep racket contact compact and immediately transition into a split-step."
            );
        }
        String tempo = movementScore >= 72.0 ? "high-tempo" : "measured";
        return new PlayingStyleInfo(
                "All-Round Rally Player",
                "Balanced mix of overhead, net, and defensive phases at a " + tempo + " pace (posture " + postureScore + "/100)."
        );
    }

    private List<String> buildPracticePlan(List<VideoMistake> mistakes, String style, double overallScore) {
        List<String> plan = new ArrayList<>();
        if (!mistakes.isEmpty()) {
            plan.add("1. Priority Technical Fix: " + mistakes.get(0).recommendedDrill());
        } else {
            plan.add("1. Maintain Form Under Speed: Run Advanced XR Footwork drills to pressure-test your mechanics.");
        }
        if (mistakes.size() >= 2) {
            plan.add("2. Secondary Correction: " + mistakes.get(1).recommendedDrill());
        } else {
            plan.add("2. Reaction Sharpening: Complete 2 sets on the Reaction Time Trainer targeting <320ms movement initiation.");
        }
        plan.add(overallScore >= 80.0
                ? "3. Match Progression (" + style + "): Record a faster multi-shot rally clip next and compare scores on your Dashboard."
                : "3. Consistency Check (" + style + "): Practice slow shadow repetitions in AI Posture mode until all highlighted joints stay neon green.");
        return plan;
    }

    private MistakeTemplate describeMistake(String stance, String jointKey, String dir, JointEvaluation je) {
        String stanceTitle = formatStanceLabel(stance);
        if ("elbowAngle".equals(jointKey) && "SMASH".equals(stance) && "LOW".equals(dir)) {
            return new MistakeTemplate(
                    "Low Smash Contact Point (Bent Hitting Elbow)",
                    "Overhead Technique",
                    "Hitting with a cramped elbow lowers contact height, flattening your smash into the net or mid-court.",
                    "Practice 20 slow shadow overhead swings reaching full high contact (115–168°) before pronating the forearm."
            );
        }
        if ("shoulderElevation".equals(jointKey) && "SMASH".equals(stance) && "LOW".equals(dir)) {
            return new MistakeTemplate(
                    "Dropped Racket Shoulder on Overhead Stroke",
                    "Overhead Technique",
                    "A low hitting shoulder forces arm-only swings, reducing smash power and increasing shoulder strain.",
                    "Lift both elbows to shoulder height during preparation and reach upward toward the shuttle before swinging."
            );
        }
        if ("kneeAngle".equals(jointKey) && "LUNGE".equals(stance) && "HIGH".equals(dir)) {
            return new MistakeTemplate(
                    "Shallow Net Lunge (Insufficient Knee Bend)",
                    "Lunge & Reach",
                    "Staying too upright shortens your reach at the net and forces you to bend your back instead of your legs.",
                    "Do 3×8 controlled heel-first net lunges sinking the front knee to ~95–115° with your chest tall."
            );
        }
        if ("kneeAngle".equals(jointKey) && "LUNGE".equals(stance) && "LOW".equals(dir)) {
            return new MistakeTemplate(
                    "Over-Flexed Lunge Knee (<85° Strain Risk)",
                    "Injury Prevention",
                    "Letting the front knee collapse sharply past your toes puts high shear load on the patellar tendon.",
                    "Lengthen your stride slightly and land heel-first with your shin nearly vertical at 90–115°."
            );
        }
        if ("kneeAngle".equals(jointKey) && "DEFENSIVE_STANCE".equals(stance) && "HIGH".equals(dir)) {
            return new MistakeTemplate(
                    "Standing Too Upright in Defensive Ready Stance",
                    "Defensive Readiness",
                    "Straight legs raise your center of gravity and slow down lateral dives against steep smashes.",
                    "Hold an athletic 120–145° knee bend with weight on the balls of your feet between every shot."
            );
        }
        if ("torsoLeanAngle".equals(jointKey) && "HIGH".equals(dir)) {
            return new MistakeTemplate(
                    "Excessive Torso Lean During " + stanceTitle,
                    "Balance & Recovery",
                    "Collapsing your upper body forward throws your momentum off balance and delays recovery to center base.",
                    "Engage your core and keep your chest lifted so your shoulders stay stacked over your hips."
            );
        }
        if ("nonRacketArmAngle".equals(jointKey) && "LOW".equals(dir)) {
            return new MistakeTemplate(
                    "Passive / Dropped Non-Racket Arm in " + stanceTitle,
                    "Balance & Rotation",
                    "Letting your free arm hang reduces rotational torque on smashes and destabilizes deep net lunges.",
                    "Raise your non-racket arm to point/aim during overhead prep and extend it rearward during lunges."
            );
        }
        if ("stanceWidthRatio".equals(jointKey) && "LOW".equals(dir)) {
            return new MistakeTemplate(
                    "Narrow Foot Base in " + stanceTitle,
                    "Footwork Stability",
                    "Feet too close together reduce lateral stability and force extra adjustment steps before pushing off.",
                    "Set your feet slightly wider than shoulder width (1.1–1.8x) during ready and defensive phases."
            );
        }

        String verb = "LOW".equals(dir) ? "Too Low" : "Too High";
        return new MistakeTemplate(
                je.label() + " " + verb + " in " + stanceTitle,
                "Posture Biomechanics",
                "Deviating outside the ideal " + je.idealMin() + "–" + je.idealMax() + je.unit()
                        + " window reduces stroke efficiency and recovery speed.",
                "Use AI Posture live mode set to " + stanceTitle + " and practice holding " + je.label().toLowerCase() + " in the green zone."
        );
    }

    private String formatStanceLabel(String stance) {
        return switch (stance) {
            case "SMASH" -> "Overhead Smash";
            case "SERVE" -> "Serve";
            case "LUNGE" -> "Net Lunge";
            case "DEFENSIVE_STANCE" -> "Defensive Stance";
            default -> stance.replace('_', ' ');
        };
    }

    private record PlayingStyleInfo(String name, String summary) {
    }

    private record MistakeTemplate(String title, String category, String impact, String drill) {
    }

    private static final class MistakeAccumulator {
        final String stance;
        final String jointKey;
        final String label;
        final String direction;
        final JointEvaluation sampleEval;
        int count = 0;
        double measuredSum = 0.0;
        double scoreSum = 0.0;
        final List<Double> timestamps = new ArrayList<>();

        MistakeAccumulator(String stance, String jointKey, String label, String direction, JointEvaluation sampleEval) {
            this.stance = stance;
            this.jointKey = jointKey;
            this.label = label;
            this.direction = direction;
            this.sampleEval = sampleEval;
        }

        void record(double ts, double measured, double score) {
            count++;
            measuredSum += measured;
            scoreSum += score;
            double roundedTs = Math.round(ts * 10.0) / 10.0;
            // Cluster consecutive frames within 1.2s into one clean timestamp marker
            if (timestamps.isEmpty() || (roundedTs - timestamps.get(timestamps.size() - 1)) >= 1.2) {
                if (timestamps.size() < 8) {
                    timestamps.add(roundedTs);
                }
            }
        }

        double avgMeasured() {
            return count == 0 ? 0.0 : measuredSum / count;
        }

        double avgScore() {
            return count == 0 ? 0.0 : scoreSum / count;
        }

        List<Double> distinctTimestamps() {
            return timestamps;
        }
    }
}
