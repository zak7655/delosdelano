package com.delosdelano.api.quiz;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface QuizRepository extends JpaRepository<QuizResult, UUID> {
    Optional<QuizResult> findByUserIdAndSubmissionId(UUID userId, UUID submissionId);

    Optional<QuizResult> findFirstByUserIdAndQuestionnaireVersionOrderByCompletedAtDescIdDesc(
            UUID userId, String questionnaireVersion);

    long countByUserId(UUID userId);
}
