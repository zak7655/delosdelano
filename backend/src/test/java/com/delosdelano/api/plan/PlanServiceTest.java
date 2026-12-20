package com.delosdelano.api.plan;

import com.delosdelano.api.common.ApiException;
import com.delosdelano.api.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PlanServiceTest {
    @Mock PlanVersionRepository versions;
    @Mock PlanSectionRepository sections;
    @Mock PlanTaskRepository tasks;
    @Mock PlanRepository enrollments;
    @Mock PlanEnrollmentWriter writer;
    @Mock UserRepository users;
    private PlanService service;

    @BeforeEach
    void setUp() {
        service = new PlanService(versions, sections, tasks, enrollments, writer, users);
    }

    @Test
    void listsAndReturnsPublishedContentInDatabaseOrder() {
        PlanVersion full = version("full", 1);
        PlanVersion fear = version("fear", 3);
        when(versions.findAllByPublishedTrueOrderByDisplayOrderAsc()).thenReturn(List.of(full, fear));
        when(sections.countByPlanVersionId(full.getId())).thenReturn(5L);
        when(sections.countByPlanVersionId(fear.getId())).thenReturn(3L);

        assertThat(service.listPublished()).extracting(result -> result.planId())
                .containsExactly("full", "fear");
        assertThat(service.listPublished()).extracting(result -> result.sectionCount())
                .containsExactly(5, 3);

        PlanSection second = section(fear.getId(), 2, "Глава III");
        PlanSection first = section(fear.getId(), 1, "Глава I");
        when(versions.findByPlanIdAndPublishedTrue("fear")).thenReturn(Optional.of(fear));
        when(sections.findAllByPlanVersionIdOrderByPositionAsc(fear.getId()))
                .thenReturn(List.of(first, second));
        when(tasks.findAllBySectionIdOrderByPositionAsc(first.getId())).thenReturn(List.of(task(first, 1)));
        when(tasks.findAllBySectionIdOrderByPositionAsc(second.getId())).thenReturn(List.of());

        var detail = service.publishedDetail("fear");
        assertThat(detail.sections()).extracting(section -> section.position()).containsExactly(1, 2);
        assertThat(detail.sections().getFirst().body()).containsExactly("Абзац 1", "Абзац 2");
        assertThat(detail.sections().getFirst().tasks()).extracting(task -> task.text())
                .containsExactly("Сделать шаг");
    }

    @Test
    void unknownOrUnpublishedPlanIs404() {
        when(versions.findByPlanIdAndPublishedTrue("unknown")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.publishedDetail("unknown"))
                .isInstanceOf(ApiException.class)
                .satisfies(error -> assertThat(((ApiException) error).status().value()).isEqualTo(404));
    }

    @Test
    void sameActivePlanIsIdempotentAndDifferentPlanConflicts() {
        UUID userId = UUID.randomUUID();
        PlanVersion fear = version("fear", 3);
        PlanVersion full = version("full", 1);
        Plan active = enrollment(userId, fear);
        when(users.existsById(userId)).thenReturn(true);
        when(enrollments.findByUserIdAndStatus(userId, Plan.ACTIVE)).thenReturn(Optional.of(active));
        when(versions.findById(fear.getId())).thenReturn(Optional.of(fear));

        when(versions.findByPlanIdAndPublishedTrue("fear")).thenReturn(Optional.of(fear));
        PlanStartResult retry = service.start(userId, "fear");
        assertThat(retry.created()).isFalse();
        assertThat(retry.response().id()).isEqualTo(active.getId());
        verify(writer, never()).insert(any());

        when(versions.findByPlanIdAndPublishedTrue("full")).thenReturn(Optional.of(full));
        assertThatThrownBy(() -> service.start(userId, "full"))
                .isInstanceOf(ApiException.class)
                .satisfies(error -> assertThat(((ApiException) error).status().value()).isEqualTo(409));
    }

    @Test
    void createsOwnedEnrollmentAndReadsOnlyTheRequestedUsersActiveRecord() {
        UUID accountA = UUID.randomUUID();
        UUID accountB = UUID.randomUUID();
        PlanVersion fear = version("fear", 3);
        when(users.existsById(accountA)).thenReturn(true);
        when(users.existsById(accountB)).thenReturn(true);
        when(versions.findByPlanIdAndPublishedTrue("fear")).thenReturn(Optional.of(fear));
        when(enrollments.findByUserIdAndStatus(accountA, Plan.ACTIVE)).thenReturn(Optional.empty());
        Plan[] savedEnrollment = new Plan[1];
        when(writer.insert(any())).thenAnswer(invocation -> {
            Plan saved = invocation.getArgument(0);
            saved.setId(UUID.randomUUID());
            savedEnrollment[0] = saved;
            return saved;
        });

        PlanStartResult created = service.start(accountA, "fear");
        assertThat(created.created()).isTrue();
        assertThat(created.response().planId()).isEqualTo("fear");
        verify(enrollments).findByUserIdAndStatus(accountA, Plan.ACTIVE);

        when(enrollments.findByUserIdAndStatus(accountA, Plan.ACTIVE))
                .thenReturn(Optional.of(savedEnrollment[0]));
        when(versions.findById(fear.getId())).thenReturn(Optional.of(fear));
        assertThat(service.active(accountA)).isPresent()
                .get().extracting(active -> active.id()).isEqualTo(created.response().id());

        when(enrollments.findByUserIdAndStatus(accountB, Plan.ACTIVE)).thenReturn(Optional.empty());
        assertThat(service.active(accountB)).isEmpty();
        verify(enrollments).findByUserIdAndStatus(accountB, Plan.ACTIVE);
    }

    @Test
    void uniqueIndexCollisionReturnsWinnerForSamePlanAndConflictForDifferentPlan() {
        UUID userId = UUID.randomUUID();
        PlanVersion fear = version("fear", 3);
        PlanVersion full = version("full", 1);
        Plan fearWinner = enrollment(userId, fear);
        when(users.existsById(userId)).thenReturn(true);
        when(enrollments.findByUserIdAndStatus(userId, Plan.ACTIVE))
                .thenReturn(Optional.empty(), Optional.of(fearWinner), Optional.empty(), Optional.of(fearWinner));
        when(writer.insert(any())).thenThrow(new DataIntegrityViolationException("unique collision"));
        when(versions.findById(fear.getId())).thenReturn(Optional.of(fear));

        when(versions.findByPlanIdAndPublishedTrue("fear")).thenReturn(Optional.of(fear));
        assertThat(service.start(userId, "fear").created()).isFalse();

        when(versions.findByPlanIdAndPublishedTrue("full")).thenReturn(Optional.of(full));
        assertThatThrownBy(() -> service.start(userId, "full"))
                .isInstanceOf(ApiException.class)
                .satisfies(error -> assertThat(((ApiException) error).status().value()).isEqualTo(409));
    }

    private PlanVersion version(String planId, int order) {
        PlanVersion version = new PlanVersion();
        version.setId(UUID.randomUUID());
        version.setPlanId(planId);
        version.setVersion(1);
        version.setDisplayOrder(order);
        version.setTitle(planId + " title");
        version.setSubtitle(planId + " subtitle");
        version.setTag("tag");
        version.setAccent("terra");
        version.setMinutes(20);
        version.setIntro("intro");
        version.setPublished(true);
        return version;
    }

    private PlanSection section(UUID versionId, int position, String title) {
        PlanSection section = new PlanSection();
        section.setId(UUID.randomUUID());
        section.setPlanVersionId(versionId);
        section.setPosition(position);
        section.setTitle(title);
        section.setSubtitle("Подзаголовок");
        section.setBody(List.of("Абзац 1", "Абзац 2"));
        section.setQuoteText("Цитата");
        section.setQuoteAuthor("Автор");
        section.setHeroMedia(Map.of("type", "image", "url", "https://example.invalid/image.jpg"));
        section.setMedia(List.of());
        return section;
    }

    private PlanTask task(PlanSection section, int position) {
        PlanTask task = new PlanTask();
        task.setId(UUID.randomUUID());
        task.setSectionId(section.getId());
        task.setPosition(position);
        task.setText("Сделать шаг");
        return task;
    }

    private Plan enrollment(UUID userId, PlanVersion version) {
        Plan plan = new Plan();
        plan.setId(UUID.randomUUID());
        plan.setUserId(userId);
        plan.setTemplateId(version.getPlanId());
        plan.setPlanVersionId(version.getId());
        plan.setStatus(Plan.ACTIVE);
        plan.setStartedAt(Instant.now());
        return plan;
    }
}
