package com.delosdelano.api.plan;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface PlanRepository extends JpaRepository<Plan, UUID> {
    Optional<Plan> findByUserIdAndStatus(UUID userId, String status);

    long countByUserIdAndStatus(UUID userId, String status);
}
