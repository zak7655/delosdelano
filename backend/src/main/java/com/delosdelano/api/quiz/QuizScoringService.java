package com.delosdelano.api.quiz;

import com.delosdelano.api.common.ApiException;
import com.delosdelano.api.quiz.dto.QuizAnswerRequest;
import com.delosdelano.api.quiz.dto.QuizAnswerResponse;
import com.delosdelano.api.quiz.dto.QuizSubmissionRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class QuizScoringService {
    public static final String QUESTIONNAIRE_VERSION = "v1";
    public static final String SCORING_VERSION = "v1";

    private static final List<String> QUESTION_IDS = List.of("q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8");
    private static final Map<String, String> ANSWER_TYPES = Map.of(
            "а", "perfectionist",
            "б", "avoider",
            "в", "rebel",
            "г", "anxious");
    private static final List<String> TIE_ORDER = List.of("perfectionist", "avoider", "rebel", "anxious");
    private static final Map<String, String> TRIGGERS = Map.of(
            "perfectionist", "Страх сделать недостаточно хорошо",
            "avoider", "Страх дискомфорта и усилия",
            "rebel", "Протест против внешнего «надо»",
            "anxious", "Страх последствий и оценки");
    private static final Map<String, String> PLANS = Map.of(
            "perfectionist", "fear",
            "anxious", "fear",
            "avoider", "full",
            "rebel", "full");

    public QuizScore score(QuizSubmissionRequest request) {
        if (request == null || request.submissionId() == null || request.questionnaireVersion() == null
                || request.answers() == null) {
            throw invalid();
        }
        if (!QUESTIONNAIRE_VERSION.equals(request.questionnaireVersion())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Неподдерживаемая версия опроса");
        }
        if (request.answers().size() != QUESTION_IDS.size()) {
            throw invalid();
        }

        Map<String, String> answersByQuestion = new LinkedHashMap<>();
        for (QuizAnswerRequest answer : request.answers()) {
            if (answer == null || !QUESTION_IDS.contains(answer.questionId())
                    || !ANSWER_TYPES.containsKey(answer.answerId())
                    || answersByQuestion.putIfAbsent(answer.questionId(), answer.answerId()) != null) {
                throw invalid();
            }
        }
        if (!answersByQuestion.keySet().equals(new LinkedHashSet<>(QUESTION_IDS))) {
            throw invalid();
        }

        Map<String, Integer> scores = new LinkedHashMap<>();
        TIE_ORDER.forEach(type -> scores.put(type, 0));
        List<QuizAnswerResponse> canonicalAnswers = new ArrayList<>();
        for (String questionId : QUESTION_IDS) {
            String answerId = answersByQuestion.get(questionId);
            String type = ANSWER_TYPES.get(answerId);
            scores.put(type, scores.get(type) + 1);
            canonicalAnswers.add(new QuizAnswerResponse(questionId, answerId));
        }

        String winner = TIE_ORDER.getFirst();
        for (String candidate : TIE_ORDER) {
            if (scores.get(candidate) > scores.get(winner)) {
                winner = candidate;
            }
        }
        return new QuizScore(request.submissionId(), request.questionnaireVersion(),
                List.copyOf(canonicalAnswers), Map.copyOf(scores), winner,
                TRIGGERS.get(winner), PLANS.get(winner));
    }

    private ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "Некорректные данные запроса");
    }
}
