package com.delosdelano.api.plan;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface PlanTaskRepository extends JpaRepository<PlanTask, UUID> {
    List<PlanTask> findAllBySectionIdOrderByPositionAsc(UUID sectionId);
}
