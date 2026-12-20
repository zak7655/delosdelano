package com.delosdelano.api.plan.dto;

public record PlanMediaResponse(
        String type,
        String url,
        String caption,
        String alt,
        Integer afterBlock) {
}
