package com.delosdelano.api.quiz;

import com.delosdelano.api.common.ApiException;
import com.delosdelano.api.quiz.dto.QuizAnswerRequest;
import com.delosdelano.api.quiz.dto.QuizSubmissionRequest;
import com.delosdelano.api.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class QuizServiceTest {
    @Mock QuizRepository repository;
    @Mock QuizAttemptWriter writer;
    @Mock UserRepository users;
    private QuizService service;
    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new QuizService(repository, writer, new QuizScoringService(), users);
        when(users.existsById(userId)).thenReturn(true);
    }

    @Test
    void invalidSubmissionDoesNotWriteAnything() {
        QuizSubmissionRequest incomplete = new QuizSubmissionRequest(UUID.randomUUID(), "v1",
                List.of(new QuizAnswerRequest("q1", "а")));

        assertThatThrownBy(() -> service.submit(userId, incomplete)).isInstanceOf(ApiException.class);
        verify(writer, never()).insert(any());
        verify(repository, never()).save(any());
    }

    @Test
    void exactRetryReturnsOriginalAttemptWithoutWriting() {
        UUID submissionId = UUID.randomUUID();
        QuizSubmissionRequest request = request(submissionId, "а");
        QuizResult saved = savedAttempt(userId, submissionId, serviceFingerprintForAll("а"));
        when(repository.findByUserIdAndSubmissionId(userId, submissionId)).thenReturn(Optional.of(saved));

        QuizSubmissionResult result = service.submit(userId, request);

        assertThat(result.created()).isFalse();
        assertThat(result.response().id()).isEqualTo(saved.getId());
        verify(writer, never()).insert(any());
    }

    @Test
    void conflictingRetryIsControlledConflict() {
        UUID submissionId = UUID.randomUUID();
        QuizResult saved = savedAttempt(userId, submissionId, "different-fingerprint");
        when(repository.findByUserIdAndSubmissionId(userId, submissionId)).thenReturn(Optional.of(saved));

        assertThatThrownBy(() -> service.submit(userId, request(submissionId, "а")))
                .isInstanceOf(ApiException.class)
                .extracting(error -> ((ApiException) error).status().value())
                .isEqualTo(409);
        verify(writer, never()).insert(any());
    }

    @Test
    void concurrentUniqueCollisionReadsAndReturnsWinningAttempt() {
        UUID submissionId = UUID.randomUUID();
        QuizSubmissionRequest request = request(submissionId, "а");
        QuizResult winner = savedAttempt(userId, submissionId, serviceFingerprintForAll("а"));
        when(repository.findByUserIdAndSubmissionId(userId, submissionId))
                .thenReturn(Optional.empty(), Optional.of(winner));
        when(writer.insert(any())).thenThrow(new DataIntegrityViolationException("unique collision"));

        QuizSubmissionResult result = service.submit(userId, request);

        assertThat(result.created()).isFalse();
        assertThat(result.response().id()).isEqualTo(winner.getId());
    }

    private QuizSubmissionRequest request(UUID submissionId, String answerId) {
        return new QuizSubmissionRequest(submissionId, "v1", List.of(
                new QuizAnswerRequest("q1", answerId), new QuizAnswerRequest("q2", answerId),
                new QuizAnswerRequest("q3", answerId), new QuizAnswerRequest("q4", answerId),
                new QuizAnswerRequest("q5", answerId), new QuizAnswerRequest("q6", answerId),
                new QuizAnswerRequest("q7", answerId), new QuizAnswerRequest("q8", answerId)));
    }

    private String serviceFingerprintForAll(String answerId) {
        QuizScore score = new QuizScoringService().score(request(UUID.randomUUID(), answerId));
        return service.fingerprint("v1", score.answers());
    }

    private QuizResult savedAttempt(UUID owner, UUID submissionId, String fingerprint) {
        QuizScore score = new QuizScoringService().score(request(submissionId, "а"));
        QuizResult result = new QuizResult();
        result.setId(UUID.randomUUID());
        result.setUserId(owner);
        result.setSubmissionId(submissionId);
        result.setQuestionnaireVersion("v1");
        result.setScoringVersion("v1");
        result.setAnswers(score.answers());
        result.setScores(score.scores());
        result.setType(score.resultType());
        result.setRecommendedPlanId(score.recommendedPlanId());
        result.setRequestFingerprint(fingerprint);
        result.setCompletedAt(java.time.Instant.now());
        return result;
    }
}
