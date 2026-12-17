package com.delosdelano.api.quiz;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class QuizAttemptWriter {
    private final QuizRepository quizRepository;

    public QuizAttemptWriter(QuizRepository quizRepository) {
        this.quizRepository = quizRepository;
    }

    /** Isolated so a unique-key collision rolls back before the caller reads the winning row. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public QuizResult insert(QuizResult result) {
        return quizRepository.saveAndFlush(result);
    }
}
