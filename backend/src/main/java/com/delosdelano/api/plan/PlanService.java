package com.delosdelano.api.plan;

import com.delosdelano.api.common.ApiException;
import com.delosdelano.api.plan.dto.PlanDetailResponse;
import com.delosdelano.api.plan.dto.PlanEnrollmentResponse;
import com.delosdelano.api.plan.dto.PlanMediaResponse;
import com.delosdelano.api.plan.dto.PlanQuoteResponse;
import com.delosdelano.api.plan.dto.PlanSectionResponse;
import com.delosdelano.api.plan.dto.PlanSummaryResponse;
import com.delosdelano.api.plan.dto.PlanTaskResponse;
import com.delosdelano.api.user.UserRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class PlanService {
    private static final String NOT_FOUND = "Опубликованный план не найден";
    private static final String ACTIVE_CONFLICT = "У пользователя уже есть другой активный план";

    private final PlanVersionRepository versions;
    private final PlanSectionRepository sections;
    private final PlanTaskRepository tasks;
    private final PlanRepository enrollments;
    private final PlanEnrollmentWriter enrollmentWriter;
    private final UserRepository users;

    public PlanService(PlanVersionRepository versions, PlanSectionRepository sections,
            PlanTaskRepository tasks, PlanRepository enrollments,
            PlanEnrollmentWriter enrollmentWriter, UserRepository users) {
        this.versions = versions;
        this.sections = sections;
        this.tasks = tasks;
        this.enrollments = enrollments;
        this.enrollmentWriter = enrollmentWriter;
        this.users = users;
    }

    @Transactional(readOnly = true)
    public List<PlanSummaryResponse> listPublished() {
        return versions.findAllByPublishedTrueOrderByDisplayOrderAsc().stream()
                .map(this::toSummary)
                .toList();
    }

    @Transactional(readOnly = true)
    public PlanDetailResponse publishedDetail(String planId) {
        PlanVersion version = requirePublished(planId);
        List<PlanSectionResponse> sectionResponses = sections
                .findAllByPlanVersionIdOrderByPositionAsc(version.getId()).stream()
                .map(this::toSection)
                .toList();
        return new PlanDetailResponse(version.getPlanId(), version.getVersion(), version.getTitle(),
                version.getSubtitle(), version.getTag(), version.getAccent(), version.getMinutes(),
                version.getIntro(), sectionResponses);
    }

    public PlanStartResult start(UUID userId, String planId) {
        requireExistingUser(userId);
        PlanVersion requestedVersion = requirePublished(planId);

        Optional<Plan> current = enrollments.findByUserIdAndStatus(userId, Plan.ACTIVE);
        if (current.isPresent()) {
            return existingOrConflict(current.get(), requestedVersion.getPlanId());
        }

        Plan enrollment = new Plan();
        enrollment.setUserId(userId);
        enrollment.setTemplateId(requestedVersion.getPlanId());
        enrollment.setPlanVersionId(requestedVersion.getId());
        enrollment.setStatus(Plan.ACTIVE);
        enrollment.setStartedAt(Instant.now());

        try {
            Plan saved = enrollmentWriter.insert(enrollment);
            return new PlanStartResult(toEnrollment(saved, requestedVersion), true);
        } catch (DataIntegrityViolationException collision) {
            Plan winner = enrollments.findByUserIdAndStatus(userId, Plan.ACTIVE)
                    .orElseThrow(() -> collision);
            return existingOrConflict(winner, requestedVersion.getPlanId());
        }
    }

    @Transactional(readOnly = true)
    public Optional<PlanEnrollmentResponse> active(UUID userId) {
        requireExistingUser(userId);
        return enrollments.findByUserIdAndStatus(userId, Plan.ACTIVE)
                .map(enrollment -> toEnrollment(enrollment, requireVersion(enrollment.getPlanVersionId())));
    }

    private PlanStartResult existingOrConflict(Plan enrollment, String requestedPlanId) {
        if (!enrollment.getTemplateId().equals(requestedPlanId)) {
            throw new ApiException(HttpStatus.CONFLICT, ACTIVE_CONFLICT);
        }
        PlanVersion enrolledVersion = requireVersion(enrollment.getPlanVersionId());
        return new PlanStartResult(toEnrollment(enrollment, enrolledVersion), false);
    }

    private PlanVersion requirePublished(String planId) {
        return versions.findByPlanIdAndPublishedTrue(planId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND));
    }

    private PlanVersion requireVersion(UUID versionId) {
        return versions.findById(versionId)
                .orElseThrow(() -> new IllegalStateException("Enrollment refers to a missing plan version"));
    }

    private void requireExistingUser(UUID userId) {
        if (userId == null || !users.existsById(userId)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
    }

    private PlanSummaryResponse toSummary(PlanVersion version) {
        int sectionCount = Math.toIntExact(sections.countByPlanVersionId(version.getId()));
        return new PlanSummaryResponse(version.getPlanId(), version.getVersion(), version.getTitle(),
                version.getSubtitle(), version.getTag(), version.getAccent(), version.getMinutes(), sectionCount);
    }

    private PlanSectionResponse toSection(PlanSection section) {
        PlanQuoteResponse quote = section.getQuoteText() == null ? null
                : new PlanQuoteResponse(section.getQuoteText(), section.getQuoteAuthor());
        PlanMediaResponse hero = toMedia(section.getHeroMedia());
        List<PlanMediaResponse> media = section.getMedia().stream().map(this::toMedia).toList();
        List<PlanTaskResponse> taskResponses = tasks.findAllBySectionIdOrderByPositionAsc(section.getId()).stream()
                .map(task -> new PlanTaskResponse(task.getPosition(), task.getText()))
                .toList();
        return new PlanSectionResponse(section.getPosition(), section.getTitle(), section.getSubtitle(),
                List.copyOf(section.getBody()), quote, taskResponses, hero, media);
    }

    private PlanMediaResponse toMedia(Map<String, Object> media) {
        if (media == null || media.isEmpty()) {
            return null;
        }
        Object block = media.get("afterBlock");
        Integer afterBlock = block instanceof Number number ? number.intValue() : null;
        return new PlanMediaResponse(text(media, "type"), text(media, "url"),
                text(media, "caption"), text(media, "alt"), afterBlock);
    }

    private String text(Map<String, Object> media, String key) {
        Object value = media.get(key);
        return value == null ? null : value.toString();
    }

    private PlanEnrollmentResponse toEnrollment(Plan enrollment, PlanVersion version) {
        return new PlanEnrollmentResponse(enrollment.getId(), version.getPlanId(), version.getVersion(),
                enrollment.getStatus(), enrollment.getStartedAt());
    }
}
