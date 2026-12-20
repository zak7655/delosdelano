package com.delosdelano.api.plan;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface PlanSectionRepository extends JpaRepository<PlanSection, UUID> {
    List<PlanSection> findAllByPlanVersionIdOrderByPositionAsc(UUID planVersionId);

    long countByPlanVersionId(UUID planVersionId);
}
