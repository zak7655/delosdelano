package com.delosdelano.api.quiz;

import com.delosdelano.api.quiz.dto.QuizResultResponse;

public record QuizSubmissionResult(QuizResultResponse response, boolean created) {
}
