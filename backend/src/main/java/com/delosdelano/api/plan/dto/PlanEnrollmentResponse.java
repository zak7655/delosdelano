package com.delosdelano.api.plan.dto;

import java.time.Instant;
import java.util.UUID;

public record PlanEnrollmentResponse(
        UUID id,
        String planId,
        int planVersion,
        String status,
        Instant startedAt) {
}
