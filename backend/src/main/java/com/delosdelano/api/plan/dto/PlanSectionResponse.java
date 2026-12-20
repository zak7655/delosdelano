package com.delosdelano.api.plan.dto;

import java.util.List;

public record PlanSectionResponse(
        int position,
        String title,
        String subtitle,
        List<String> body,
        PlanQuoteResponse quote,
        List<PlanTaskResponse> tasks,
        PlanMediaResponse heroMedia,
        List<PlanMediaResponse> media) {
}
