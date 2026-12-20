package com.delosdelano.api.plan.dto;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record StartPlanRequest(
        @JsonDeserialize(using = StrictStringDeserializer.class)
        @NotBlank @Size(max = 20) String planId) {
}
