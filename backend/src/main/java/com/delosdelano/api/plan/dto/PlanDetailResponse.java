package com.delosdelano.api.plan.dto;

import java.util.List;

public record PlanDetailResponse(
        String planId,
        int version,
        String title,
        String subtitle,
        String tag,
        String accent,
        int minutes,
        String intro,
        List<PlanSectionResponse> sections) {
}
