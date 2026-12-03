package com.delosdelano.api.quiz;

import com.delosdelano.api.common.ApiException;
import com.delosdelano.api.quiz.dto.QuizAnswerRequest;
import com.delosdelano.api.quiz.dto.QuizSubmissionRequest;
import com.delosdelano.api.user.User;
import com.delosdelano.api.user.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;

import javax.sql.DataSource;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Opt-in integration test. It creates and removes only UUID-named disposable users. */
@EnabledIfSystemProperty(named = "verify.postgres.quiz", matches = "true")
@SpringBootTest(properties = {
        "spring.main.banner-mode=off", "debug=false", "trace=false",
        "logging.level.root=OFF", "logging.level.org.springframework=OFF",
        "logging.level.org.hibernate=OFF"
})
class QuizPostgresTest {
    @Autowired QuizService service;
    @Autowired QuizRepository quizResults;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired DataSource dataSource;
    private final List<UUID> disposableUsers = new ArrayList<>();

    @AfterEach
    void cleanUpFixtures() {
        users.deleteAllById(disposableUsers);
        users.flush();
    }

    @Test
    void postgresPreservesAttemptsIsolatesAccountsAndDeduplicatesConcurrentRetries() throws Exception {
        try (var connection = dataSource.getConnection()) {
            assertThat(connection.getMetaData().getDatabaseProductName()).isEqualTo("PostgreSQL");
        }
        UUID accountA = createUser();
        UUID accountB = createUser();
        UUID submissionId = UUID.randomUUID();
        QuizSubmissionRequest original = request(submissionId, "а");

        try (var executor = Executors.newFixedThreadPool(6)) {
            List<CompletableFuture<QuizSubmissionResult>> retries = new ArrayList<>();
            for (int index = 0; index < 6; index++) {
                retries.add(CompletableFuture.supplyAsync(() -> service.submit(accountA, original), executor));
            }
            List<QuizSubmissionResult> results = retries.stream().map(CompletableFuture::join).toList();
            assertThat(results).extracting(result -> result.response().id()).containsOnly(results.getFirst().response().id());
            assertThat(results).filteredOn(QuizSubmissionResult::created).hasSize(1);
        }

        assertThat(quizResults.countByUserId(accountA)).isEqualTo(1);
        assertThat(service.latest(accountA)).isPresent()
                .get().extracting(result -> result.recommendedPlanId()).isEqualTo("fear");
        assertThat(service.latest(accountB)).isEmpty();

        assertThatThrownBy(() -> service.submit(accountA, request(submissionId, "б")))
                .isInstanceOf(ApiException.class)
                .extracting(error -> ((ApiException) error).status().value())
                .isEqualTo(409);
        assertThat(quizResults.countByUserId(accountA)).isEqualTo(1);

        long beforeInvalid = quizResults.countByUserId(accountA);
        QuizSubmissionRequest incomplete = new QuizSubmissionRequest(UUID.randomUUID(), "v1",
                List.of(new QuizAnswerRequest("q1", "а")));
        assertThatThrownBy(() -> service.submit(accountA, incomplete)).isInstanceOf(ApiException.class);
        assertThat(quizResults.countByUserId(accountA)).isEqualTo(beforeInvalid);

        Thread.sleep(2);
        QuizSubmissionResult retake = service.submit(accountA, request(UUID.randomUUID(), "б"));
        assertThat(retake.created()).isTrue();
        assertThat(quizResults.countByUserId(accountA)).isEqualTo(2);
        assertThat(service.latest(accountA)).isPresent()
                .get().extracting(result -> result.id()).isEqualTo(retake.response().id());

        QuizResult reloaded = quizResults.findById(retake.response().id()).orElseThrow();
        assertThat(reloaded.getAnswers()).hasSize(8);
        assertThat(reloaded.getScores()).containsEntry("avoider", 8);
        assertThat(reloaded.getScoringVersion()).isEqualTo("v1");
    }

    private UUID createUser() {
        User user = new User();
        user.setEmail("quiz-" + UUID.randomUUID() + "@example.invalid");
        user.setName("Disposable quiz test");
        user.setPasswordHash(encoder.encode(UUID.randomUUID().toString()));
        User saved = users.saveAndFlush(user);
        disposableUsers.add(saved.getId());
        return saved.getId();
    }

    private QuizSubmissionRequest request(UUID submissionId, String answerId) {
        List<QuizAnswerRequest> answers = new ArrayList<>();
        for (int index = 1; index <= 8; index++) {
            answers.add(new QuizAnswerRequest("q" + index, answerId));
        }
        return new QuizSubmissionRequest(submissionId, "v1", answers);
    }
}
