package com.delosdelano.api.quiz;

import com.delosdelano.api.common.ApiException;
import com.delosdelano.api.quiz.dto.QuizAnswerRequest;
import com.delosdelano.api.quiz.dto.QuizSubmissionRequest;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class QuizScoringServiceTest {
    private final QuizScoringService scoring = new QuizScoringService();

    @Test
    void knownAnswersProduceExistingScoresAndFearPlan() {
        QuizScore result = scoring.score(request("а", "а", "а", "а", "а", "а", "а", "а"));

        assertThat(result.scores()).containsEntry("perfectionist", 8)
                .containsEntry("avoider", 0)
                .containsEntry("rebel", 0)
                .containsEntry("anxious", 0);
        assertThat(result.resultType()).isEqualTo("perfectionist");
        assertThat(result.recommendedPlanId()).isEqualTo("fear");
    }

    @Test
    void highestScoreProducesFullPlan() {
        QuizScore result = scoring.score(request("б", "б", "б", "в", "в", "г", "а", "б"));

        assertThat(result.scores()).containsEntry("avoider", 4)
                .containsEntry("rebel", 2)
                .containsEntry("anxious", 1)
                .containsEntry("perfectionist", 1);
        assertThat(result.resultType()).isEqualTo("avoider");
        assertThat(result.recommendedPlanId()).isEqualTo("full");
    }

    @Test
    void allWayTieUsesFrontendTieOrder() {
        QuizScore result = scoring.score(request("а", "б", "в", "г", "а", "б", "в", "г"));

        assertThat(result.scores().values()).containsOnly(2);
        assertThat(result.resultType()).isEqualTo("perfectionist");
    }

    @Test
    void tieWithoutPerfectionistFavorsAvoiderBeforeRebel() {
        QuizScore result = scoring.score(request("б", "в", "б", "в", "б", "в", "б", "в"));

        assertThat(result.scores()).containsEntry("avoider", 4).containsEntry("rebel", 4);
        assertThat(result.resultType()).isEqualTo("avoider");
    }

    @Test
    void rejectsIncompleteDuplicateUnknownAndUnsupportedInputs() {
        List<QuizAnswerRequest> incomplete = answers("а", "б", "в", "г", "а", "б", "в");
        List<QuizAnswerRequest> duplicate = new ArrayList<>(answers("а", "б", "в", "г", "а", "б", "в", "г"));
        duplicate.set(7, new QuizAnswerRequest("q7", "г"));
        List<QuizAnswerRequest> unknownQuestion = new ArrayList<>(answers("а", "б", "в", "г", "а", "б", "в", "г"));
        unknownQuestion.set(7, new QuizAnswerRequest("q9", "г"));
        List<QuizAnswerRequest> unknownAnswer = new ArrayList<>(answers("а", "б", "в", "г", "а", "б", "в", "г"));
        unknownAnswer.set(7, new QuizAnswerRequest("q8", "д"));

        assertInvalid(new QuizSubmissionRequest(UUID.randomUUID(), "v1", incomplete));
        assertInvalid(new QuizSubmissionRequest(UUID.randomUUID(), "v1", duplicate));
        assertInvalid(new QuizSubmissionRequest(UUID.randomUUID(), "v1", unknownQuestion));
        assertInvalid(new QuizSubmissionRequest(UUID.randomUUID(), "v1", unknownAnswer));
        assertInvalid(new QuizSubmissionRequest(UUID.randomUUID(), "v2", answers("а", "б", "в", "г", "а", "б", "в", "г")));
    }

    private void assertInvalid(QuizSubmissionRequest request) {
        assertThatThrownBy(() -> scoring.score(request))
                .isInstanceOf(ApiException.class)
                .extracting(error -> ((ApiException) error).status().value())
                .isEqualTo(400);
    }

    private QuizSubmissionRequest request(String... answerIds) {
        return new QuizSubmissionRequest(UUID.randomUUID(), "v1", answers(answerIds));
    }

    private List<QuizAnswerRequest> answers(String... answerIds) {
        List<QuizAnswerRequest> result = new ArrayList<>();
        for (int index = 0; index < answerIds.length; index++) {
            result.add(new QuizAnswerRequest("q" + (index + 1), answerIds[index]));
        }
        return result;
    }
}
