package com.delosdelano.api.quiz;

import com.delosdelano.api.quiz.dto.QuizAnswerResponse;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "quiz_results")
@Getter
@Setter
@NoArgsConstructor
public class QuizResult {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "submission_id", nullable = false)
    private UUID submissionId;

    @Column(name = "questionnaire_version", nullable = false, length = 30)
    private String questionnaireVersion;

    @Column(name = "scoring_version", nullable = false, length = 30)
    private String scoringVersion;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "answers", nullable = false, columnDefinition = "jsonb")
    private List<QuizAnswerResponse> answers;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "scores", nullable = false, columnDefinition = "jsonb")
    private Map<String, Integer> scores;

    @Column(nullable = false, length = 20)
    private String type;

    @Column(nullable = false)
    private String trigger;

    @Column(nullable = false)
    private short impact;

    @Column(name = "recommended_plan_id", nullable = false, length = 20)
    private String recommendedPlanId;

    @Column(name = "request_fingerprint", nullable = false, length = 64)
    private String requestFingerprint;

    @Column(name = "taken_at", nullable = false)
    private Instant takenAt;

    @Column(name = "completed_at", nullable = false)
    private Instant completedAt;
}
