package com.delosdelano.api.plan;

import com.delosdelano.api.common.ApiException;
import com.delosdelano.api.user.User;
import com.delosdelano.api.user.UserRepository;
import jakarta.persistence.EntityManager;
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
@EnabledIfSystemProperty(named = "verify.postgres.plans", matches = "true")
@SpringBootTest(properties = {
        "spring.main.banner-mode=off", "debug=false", "trace=false",
        "logging.level.root=OFF", "logging.level.org.springframework=OFF",
        "logging.level.org.hibernate=OFF"
})
class PlanPostgresTest {
    @Autowired PlanService service;
    @Autowired PlanRepository enrollments;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;
    @Autowired DataSource dataSource;
    @Autowired EntityManager entityManager;
    private final List<UUID> disposableUsers = new ArrayList<>();

    @AfterEach
    void cleanUpFixtures() {
        users.deleteAllById(disposableUsers);
        users.flush();
    }

    @Test
    void postgresPublishesContentAndEnforcesOwnedSingleActiveEnrollment() throws Exception {
        try (var connection = dataSource.getConnection()) {
            assertThat(connection.getMetaData().getDatabaseProductName()).isEqualTo("PostgreSQL");
        }

        assertThat(service.listPublished()).extracting(summary -> summary.planId())
                .containsExactly("full", "mini", "fear", "ritual");
        assertThat(service.publishedDetail("full").sections())
                .extracting(section -> section.position()).containsExactly(1, 2, 3, 4, 5);
        assertThat(service.publishedDetail("fear").sections())
                .extracting(section -> section.title())
                .containsExactly("Глава I. Признать", "Глава III. Заметить", "Глава V. Помощь");

        UUID accountA = createUser();
        UUID accountB = createUser();

        try (var executor = Executors.newFixedThreadPool(6)) {
            List<CompletableFuture<PlanStartResult>> starts = new ArrayList<>();
            for (int index = 0; index < 6; index++) {
                starts.add(CompletableFuture.supplyAsync(() -> service.start(accountA, "fear"), executor));
            }
            List<PlanStartResult> results = starts.stream().map(CompletableFuture::join).toList();
            assertThat(results).extracting(result -> result.response().id())
                    .containsOnly(results.getFirst().response().id());
            assertThat(results).filteredOn(PlanStartResult::created).hasSize(1);
        }

        assertThat(enrollments.countByUserIdAndStatus(accountA, Plan.ACTIVE)).isEqualTo(1);
        assertThat(service.active(accountA)).isPresent()
                .get().extracting(active -> active.planId()).isEqualTo("fear");
        assertThat(service.active(accountB)).isEmpty();

        assertThatThrownBy(() -> service.start(accountA, "full"))
                .isInstanceOf(ApiException.class)
                .satisfies(error -> assertThat(((ApiException) error).status().value()).isEqualTo(409));
        assertThat(enrollments.countByUserIdAndStatus(accountA, Plan.ACTIVE)).isEqualTo(1);

        entityManager.clear();
        UUID savedId = service.active(accountA).orElseThrow().id();
        assertThat(enrollments.findById(savedId)).isPresent();
    }

    private UUID createUser() {
        User user = new User();
        user.setEmail("plan-" + UUID.randomUUID() + "@example.invalid");
        user.setName("Disposable plan test");
        user.setPasswordHash(encoder.encode(UUID.randomUUID().toString()));
        User saved = users.saveAndFlush(user);
        disposableUsers.add(saved.getId());
        return saved.getId();
    }
}
