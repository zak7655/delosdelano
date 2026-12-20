package com.delosdelano.api.plan.dto;

public record PlanSummaryResponse(
        String planId,
        int version,
        String title,
        String subtitle,
        String tag,
        String accent,
        int minutes,
        int sectionCount) {
}
