package com.delosdelano.api.quiz.dto;

import java.util.List;
import java.util.UUID;

public record QuizSubmissionRequest(UUID submissionId, String questionnaireVersion,
        List<QuizAnswerRequest> answers) {
}
