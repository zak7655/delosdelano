package com.delosdelano.api.quiz;

import com.delosdelano.api.common.ApiException;
import com.delosdelano.api.common.ErrorResponse;
import com.delosdelano.api.quiz.dto.QuizAnswerResponse;
import com.delosdelano.api.quiz.dto.QuizResultResponse;
import com.delosdelano.api.quiz.dto.QuizSubmissionRequest;
import com.delosdelano.api.user.UserRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class QuizService {
    private final QuizRepository quizRepository;
    private final QuizAttemptWriter attemptWriter;
    private final QuizScoringService scoringService;
    private final UserRepository userRepository;

    public QuizService(QuizRepository quizRepository, QuizAttemptWriter attemptWriter,
            QuizScoringService scoringService, UserRepository userRepository) {
        this.quizRepository = quizRepository;
        this.attemptWriter = attemptWriter;
        this.scoringService = scoringService;
        this.userRepository = userRepository;
    }

    public QuizSubmissionResult submit(UUID userId, QuizSubmissionRequest request) {
        requireExistingUser(userId);
        QuizScore score = scoringService.score(request);
        String fingerprint = fingerprint(score.questionnaireVersion(), score.answers());

        Optional<QuizResult> existing = quizRepository.findByUserIdAndSubmissionId(userId, score.submissionId());
        if (existing.isPresent()) {
            return retryResult(existing.get(), fingerprint);
        }

        QuizResult attempt = toEntity(userId, score, fingerprint);
        try {
            return new QuizSubmissionResult(toResponse(attemptWriter.insert(attempt)), true);
        } catch (DataIntegrityViolationException collision) {
            QuizResult concurrent = quizRepository.findByUserIdAndSubmissionId(userId, score.submissionId())
                    .orElseThrow(() -> collision);
            return retryResult(concurrent, fingerprint);
        }
    }

    @Transactional(readOnly = true)
    public Optional<QuizResultResponse> latest(UUID userId) {
        requireExistingUser(userId);
        return quizRepository
                .findFirstByUserIdAndQuestionnaireVersionOrderByCompletedAtDescIdDesc(
                        userId, QuizScoringService.QUESTIONNAIRE_VERSION)
                .map(this::toResponse);
    }

    private QuizSubmissionResult retryResult(QuizResult existing, String fingerprint) {
        if (!existing.getRequestFingerprint().equals(fingerprint)) {
            throw new ApiException(HttpStatus.CONFLICT,
                    "Идентификатор отправки уже использован с другими ответами");
        }
        return new QuizSubmissionResult(toResponse(existing), false);
    }

    private void requireExistingUser(UUID userId) {
        if (userId == null || !userRepository.existsById(userId)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
    }

    private QuizResult toEntity(UUID userId, QuizScore score, String fingerprint) {
        Instant completedAt = Instant.now();
        QuizResult result = new QuizResult();
        result.setUserId(userId);
        result.setSubmissionId(score.submissionId());
        result.setQuestionnaireVersion(score.questionnaireVersion());
        result.setScoringVersion(QuizScoringService.SCORING_VERSION);
        result.setAnswers(score.answers());
        result.setScores(score.scores());
        result.setType(score.resultType());
        result.setTrigger(score.trigger());
        result.setImpact((short) score.scores().get(score.resultType()).intValue());
        result.setRecommendedPlanId(score.recommendedPlanId());
        result.setRequestFingerprint(fingerprint);
        result.setTakenAt(completedAt);
        result.setCompletedAt(completedAt);
        return result;
    }

    private QuizResultResponse toResponse(QuizResult result) {
        return new QuizResultResponse(result.getId(), result.getSubmissionId(),
                result.getQuestionnaireVersion(), result.getScoringVersion(),
                List.copyOf(result.getAnswers()), result.getScores(), result.getType(),
                result.getRecommendedPlanId(), result.getCompletedAt());
    }

    String fingerprint(String version, List<QuizAnswerResponse> answers) {
        StringBuilder canonical = new StringBuilder(version);
        answers.forEach(answer -> canonical.append('|').append(answer.questionId())
                .append('=').append(answer.answerId()));
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(canonical.toString().getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 is unavailable", impossible);
        }
    }
}
