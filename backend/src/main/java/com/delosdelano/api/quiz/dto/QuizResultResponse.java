package com.delosdelano.api.quiz.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record QuizResultResponse(UUID id, UUID submissionId, String questionnaireVersion,
        String scoringVersion, List<QuizAnswerResponse> answers, Map<String, Integer> scores,
        String resultType, String recommendedPlanId, Instant completedAt) {
}
