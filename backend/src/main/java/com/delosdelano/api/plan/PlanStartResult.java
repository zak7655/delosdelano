package com.delosdelano.api.plan;

import com.delosdelano.api.plan.dto.PlanEnrollmentResponse;

public record PlanStartResult(PlanEnrollmentResponse response, boolean created) {
}
