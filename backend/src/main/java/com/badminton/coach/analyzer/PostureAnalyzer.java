package com.badminton.coach.analyzer;

import com.badminton.coach.dto.PostureDtos.JointAnglesInput;
import com.badminton.coach.dto.PostureDtos.JointEvaluation;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisRequest;
import com.badminton.coach.dto.PostureDtos.PostureAnalysisResult;
import com.badminton.coach.exception.ValidationException;
import com.badminton.coach.model.DataSourceType;
import com.badminton.coach.model.PostureStanceType;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * Evaluates badminton posture biomechanics (Smash, Serve, Lunge, Defensive Stance)
 * from real MediaPipe Pose joint angles sent by the frontend.
 */
@Component
public class PostureAnalyzer extends PerformanceAnalyzer<PostureAnalysisRequest, PostureAnalysisResult> {

    private static final double MIN_POSTURE_CONFIDENCE = 0.50;

    @Override
    public String getAnalyzerName() {
        return "PostureAnalyzer";
    }

    @Override
    protected void validateInput(PostureAnalysisRequest input) {
        if (input == null) {
            throw new ValidationException("Posture analysis request cannot be null.");
        }
        PostureStanceType.fromString(input.stanceType());
        boolean hasSingle = input.angles() != null;
        boolean hasSamples = input.frameSamples() != null && !input.frameSamples().isEmpty();
        if (!hasSingle && !hasSamples) {
            throw new ValidationException("Either 'angles' or non-empty 'frameSamples' must be provided.");
        }
    }

    @Override
    protected PostureAnalysisResult executeAnalysis(PostureAnalysisRequest input) {
        PostureStanceType stance = PostureStanceType.fromString(input.stanceType());
        DataSourceType dataSource = DataSourceType.fromString(input.dataSource());

        List<JointAnglesInput> frames = new ArrayList<>();
        if (input.frameSamples() != null && !input.frameSamples().isEmpty()) {
            frames.addAll(input.frameSamples());
        } else if (input.angles() != null) {
            frames.add(input.angles());
        }

        List<JointAnglesInput> confidentFrames = frames.stream()
                .filter(f -> f != null && f.averageLandmarkConfidence() >= MIN_POSTURE_CONFIDENCE)
                .toList();

        double avgConfidence = round2(frames.stream()
                .filter(f -> f != null)
                .mapToDouble(JointAnglesInput::averageLandmarkConfidence)
                .average()
                .orElse(0.0));

        if (confidentFrames.isEmpty()) {
            return new PostureAnalysisResult(
                    stance.name(),
                    0.0,
                    "INSUFFICIENT",
                    avgConfidence,
                    false,
                    0,
                    frames.size(),
                    dataSource.name(),
                    Map.of(),
                    List.of("Full body not clearly detected (confidence " + Math.round(avgConfidence * 100)
                            + "%). Step 2.5–3.5m back from the camera and ensure bright, even lighting."),
                    List.of(),
                    null
            );
        }

        JointAnglesInput aggregated = aggregateFrames(confidentFrames, avgConfidence);
        List<JointRule> rules = getRulesForStance(stance);

        Map<String, JointEvaluation> evaluations = new LinkedHashMap<>();
        List<String> corrections = new ArrayList<>();
        List<String> strengths = new ArrayList<>();

        double weightedScoreSum = 0.0;
        double appliedWeightSum = 0.0;
        int evaluatedCount = 0;

        for (JointRule rule : rules) {
            Double measured = rule.extractor().apply(aggregated);
            if (measured == null || Double.isNaN(measured) || Double.isInfinite(measured)) {
                evaluations.put(rule.key(), new JointEvaluation(
                        rule.key(),
                        rule.label(),
                        null,
                        rule.idealMin(),
                        rule.idealMax(),
                        rule.unit(),
                        "LOW_CONFIDENCE",
                        0.0,
                        "Keep your " + rule.label().toLowerCase() + " clearly inside the camera frame."
                ));
                continue;
            }

            evaluatedCount++;
            double roundedMeasured = round2(measured);
            boolean withinIdeal = roundedMeasured >= rule.idealMin() && roundedMeasured <= rule.idealMax();

            double jointScore;
            String status;
            String instruction;

            if (withinIdeal) {
                jointScore = 100.0;
                status = "CORRECT";
                instruction = rule.goodMessage();
                strengths.add(rule.label() + ": " + rule.goodMessage());
            } else {
                double deviation = roundedMeasured < rule.idealMin()
                        ? (rule.idealMin() - roundedMeasured)
                        : (roundedMeasured - rule.idealMax());
                double penalty = (deviation / rule.toleranceScale()) * 100.0;
                jointScore = round2(clamp(100.0 - penalty, 15.0, 92.0));
                status = "INCORRECT";
                instruction = roundedMeasured < rule.idealMin() ? rule.tooLowInstruction() : rule.tooHighInstruction();
                corrections.add(instruction);
            }

            weightedScoreSum += jointScore * rule.weight();
            appliedWeightSum += rule.weight();

            evaluations.put(rule.key(), new JointEvaluation(
                    rule.key(),
                    rule.label(),
                    roundedMeasured,
                    rule.idealMin(),
                    rule.idealMax(),
                    rule.unit(),
                    status,
                    jointScore,
                    instruction
            ));
        }

        if (evaluatedCount < 2 || appliedWeightSum == 0.0) {
            return new PostureAnalysisResult(
                    stance.name(),
                    0.0,
                    "INSUFFICIENT",
                    avgConfidence,
                    false,
                    evaluatedCount,
                    frames.size(),
                    dataSource.name(),
                    evaluations,
                    List.of("Too few key body joints detected to compute a reliable posture score. Adjust camera angle."),
                    strengths,
                    null
            );
        }

        double postureScore = round2(clamp(weightedScoreSum / appliedWeightSum, 0.0, 100.0));
        String trackingQuality = (evaluatedCount == rules.size() && avgConfidence >= 0.72) ? "GOOD" : "PARTIAL";

        if (corrections.isEmpty()) {
            corrections.add("Excellent " + formatStance(stance) + " form! Maintain this alignment under match speed.");
        }

        return new PostureAnalysisResult(
                stance.name(),
                postureScore,
                trackingQuality,
                avgConfidence,
                true,
                evaluatedCount,
                frames.size(),
                dataSource.name(),
                evaluations,
                corrections,
                strengths,
                null
        );
    }

    @Override
    public List<String> generateCoachingFeedback(PostureAnalysisResult result) {
        return result.corrections();
    }

    private JointAnglesInput aggregateFrames(List<JointAnglesInput> frames, double avgConfidence) {
        return new JointAnglesInput(
                averageNullable(frames, JointAnglesInput::elbowAngle),
                averageNullable(frames, JointAnglesInput::shoulderElevation),
                averageNullable(frames, JointAnglesInput::kneeAngle),
                averageNullable(frames, JointAnglesInput::torsoLeanAngle),
                averageNullable(frames, JointAnglesInput::hipAngle),
                averageNullable(frames, JointAnglesInput::nonRacketArmAngle),
                averageNullable(frames, JointAnglesInput::stanceWidthRatio),
                avgConfidence
        );
    }

    private Double averageNullable(List<JointAnglesInput> frames, Function<JointAnglesInput, Double> getter) {
        double sum = 0.0;
        int count = 0;
        for (JointAnglesInput f : frames) {
            Double val = getter.apply(f);
            if (val != null && !val.isNaN() && !val.isInfinite()) {
                sum += val;
                count++;
            }
        }
        return count == 0 ? null : round2(sum / count);
    }

    private List<JointRule> getRulesForStance(PostureStanceType stance) {
        return switch (stance) {
            case SMASH -> List.of(
                    new JointRule("elbowAngle", "Racket Elbow", JointAnglesInput::elbowAngle,
                            115.0, 168.0, 65.0, 0.28, "°",
                            "Strong high contact extension on racket elbow.",
                            "Extend your hitting elbow higher above your head to maximize smash angle and power.",
                            "Avoid locking your elbow completely; keep slight whip flexion for pronation."),
                    new JointRule("shoulderElevation", "Racket Shoulder", JointAnglesInput::shoulderElevation,
                            115.0, 172.0, 65.0, 0.27, "°",
                            "Great overhead shoulder elevation for steep smash trajectory.",
                            "Raise your racket shoulder higher before contact to strike the shuttle at its peak.",
                            "Keep shoulder elevation controlled without shrugging into your neck."),
                    new JointRule("kneeAngle", "Knee Loading", JointAnglesInput::kneeAngle,
                            122.0, 165.0, 50.0, 0.20, "°",
                            "Balanced knee coil for explosive upward drive.",
                            "Avoid squatting too deep during overhead preparation; keep knees springy.",
                            "Bend your knees slightly to load power from the floor into your smash."),
                    new JointRule("torsoLeanAngle", "Torso Lean", JointAnglesInput::torsoLeanAngle,
                            8.0, 32.0, 35.0, 0.13, "°",
                            "Controlled core rotation and forward transfer.",
                            "Add slight athletic core inclination into the shot for body weight transfer.",
                            "Reduce excessive torso tilt to maintain balance and faster recovery."),
                    new JointRule("nonRacketArmAngle", "Non-Racket Arm", JointAnglesInput::nonRacketArmAngle,
                            60.0, 140.0, 65.0, 0.12, "°",
                            "Non-racket arm provides effective counterbalance and aiming.",
                            "Lift your non-racket arm upward to aim at the shuttle and balance shoulder rotation.",
                            "Pull your non-racket arm smoothly toward your ribs as you swing through.")
            );
            case SERVE -> List.of(
                    new JointRule("elbowAngle", "Serving Elbow", JointAnglesInput::elbowAngle,
                            90.0, 145.0, 55.0, 0.30, "°",
                            "Clean compact elbow angle for deceptive short/flick serve.",
                            "Open your racket elbow slightly for a smoother pendulum push.",
                            "Keep your serving elbow slightly bent for fine shuttle control below waist height."),
                    new JointRule("shoulderElevation", "Serving Shoulder", JointAnglesInput::shoulderElevation,
                            18.0, 65.0, 45.0, 0.25, "°",
                            "Legal, relaxed shoulder height keeping racket head controlled.",
                            "Bring your racket arm slightly forward away from your body for clean clearance.",
                            "Lower your serving shoulder to keep contact strictly below the BWF service line."),
                    new JointRule("kneeAngle", "Knee Stability", JointAnglesInput::kneeAngle,
                            145.0, 175.0, 40.0, 0.20, "°",
                            "Stable, composed lower body base during service.",
                            "Straighten your stance slightly; avoid sinking too low during a serve.",
                            "Unlock your knees slightly so you can split-step immediately after serving."),
                    new JointRule("torsoLeanAngle", "Torso Posture", JointAnglesInput::torsoLeanAngle,
                            4.0, 22.0, 28.0, 0.15, "°",
                            "Balanced forward weight bias for quick net follow-up.",
                            "Lean your chest slightly forward toward the front foot.",
                            "Avoid leaning too far forward; keep your torso upright and steady."),
                    new JointRule("stanceWidthRatio", "Stance Width", JointAnglesInput::stanceWidthRatio,
                            0.75, 1.55, 0.85, 0.10, "x",
                            "Compact staggered stance ready for third-shot attack.",
                            "Widen your base slightly to prevent wobbling during service.",
                            "Narrow your feet slightly for a quicker first step after serving.")
            );
            case LUNGE -> List.of(
                    new JointRule("kneeAngle", "Front Knee Flexion", JointAnglesInput::kneeAngle,
                            85.0, 122.0, 45.0, 0.34, "°",
                            "Strong, safe lunge knee angle protecting the patellar tendon.",
                            "Your front knee is bent too deeply (<85°); avoid letting your knee travel past your toes.",
                            "Bend your front knee deeper into the lunge to lower your center of gravity and reach further."),
                    new JointRule("torsoLeanAngle", "Torso Alignment", JointAnglesInput::torsoLeanAngle,
                            8.0, 28.0, 32.0, 0.24, "°",
                            "Upright torso keeping balance and fast push-back recovery.",
                            "Add a slight athletic lean into the net reach.",
                            "Keep your chest more upright during the lunge instead of collapsing forward at the waist."),
                    new JointRule("hipAngle", "Hip Depth", JointAnglesInput::hipAngle,
                            85.0, 138.0, 50.0, 0.18, "°",
                            "Good hip extension allowing long stride reach.",
                            "Open your hip angle slightly by keeping your chest lifted.",
                            "Drop your hips lower into the lunge to stabilize your net shot."),
                    new JointRule("elbowAngle", "Racket Arm Reach", JointAnglesInput::elbowAngle,
                            120.0, 172.0, 55.0, 0.14, "°",
                            "Extended racket arm reaching early at the net.",
                            "Extend your racket arm further forward to intercept the shuttle earlier.",
                            "Maintain slight softness at the elbow for crisp net touch."),
                    new JointRule("nonRacketArmAngle", "Counterbalance Arm", JointAnglesInput::nonRacketArmAngle,
                            45.0, 130.0, 65.0, 0.10, "°",
                            "Rear arm extended cleanly for lunge counterbalance.",
                            "Extend your non-racket arm behind you to stabilize your lunge momentum.",
                            "Keep your rear balance arm relaxed at shoulder height.")
            );
            case DEFENSIVE_STANCE -> List.of(
                    new JointRule("kneeAngle", "Ready Knee Bend", JointAnglesInput::kneeAngle,
                            115.0, 148.0, 45.0, 0.32, "°",
                            "Athletic low center of gravity ideal for smash defense.",
                            "Rise slightly so your quads stay explosive instead of stuck in a deep squat.",
                            "Bend your knees more to lower your center of gravity for faster lateral defense."),
                    new JointRule("torsoLeanAngle", "Forward Lean", JointAnglesInput::torsoLeanAngle,
                            12.0, 32.0, 32.0, 0.22, "°",
                            "Proactive forward weight bias on the balls of your feet.",
                            "Lean your torso slightly forward so your weight stays on the balls of your feet.",
                            "Keep your chest up slightly so you can still track steep smashes and drops."),
                    new JointRule("elbowAngle", "Racket Ready Elbow", JointAnglesInput::elbowAngle,
                            80.0, 128.0, 50.0, 0.20, "°",
                            "Compact defensive elbow ready for quick backhand block/drive.",
                            "Relax your elbow slightly away from your torso for wider defensive reach.",
                            "Keep your elbow bent in front of your body rather than dropping your racket arm straight."),
                    new JointRule("shoulderElevation", "Racket Guard Height", JointAnglesInput::shoulderElevation,
                            25.0, 75.0, 50.0, 0.14, "°",
                            "Racket positioned in front of your body at optimal chest/hip defense zone.",
                            "Bring your racket arm up in front of your body instead of letting it hang by your side.",
                            "Lower your shoulders slightly to defend body smashes cleanly."),
                    new JointRule("stanceWidthRatio", "Defensive Base Width", JointAnglesInput::stanceWidthRatio,
                            1.10, 1.90, 0.85, 0.12, "x",
                            "Wide, stable defensive base for explosive side push-offs.",
                            "Widen your stance beyond shoulder width for stronger defensive stability.",
                            "Bring your feet slightly closer so you can push off rapidly to either sideline.")
            );
        };
    }

    private String formatStance(PostureStanceType stance) {
        return stance.name().toLowerCase().replace('_', ' ');
    }

    private record JointRule(
            String key,
            String label,
            Function<JointAnglesInput, Double> extractor,
            double idealMin,
            double idealMax,
            double toleranceScale,
            double weight,
            String unit,
            String goodMessage,
            String tooLowInstruction,
            String tooHighInstruction
    ) {
    }
}
