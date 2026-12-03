package com.delosdelano.api.quiz;

import com.delosdelano.api.quiz.dto.QuizAnswerResponse;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public record QuizScore(UUID submissionId, String questionnaireVersion,
        List<QuizAnswerResponse> answers, Map<String, Integer> scores,
        String resultType, String trigger, String recommendedPlanId) {
}
