package com.delosdelano.api.plan;

import com.delosdelano.api.plan.dto.PlanDetailResponse;
import com.delosdelano.api.plan.dto.PlanEnrollmentResponse;
import com.delosdelano.api.plan.dto.PlanSummaryResponse;
import com.delosdelano.api.plan.dto.StartPlanRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class PlanController {
    private final PlanService plans;

    public PlanController(PlanService plans) {
        this.plans = plans;
    }

    @GetMapping("/plans")
    public List<PlanSummaryResponse> listPublished() {
        return plans.listPublished();
    }

    @GetMapping("/plans/{planId}")
    public PlanDetailResponse publishedDetail(@PathVariable String planId) {
        return plans.publishedDetail(planId);
    }

    @PostMapping("/me/plans")
    public ResponseEntity<PlanEnrollmentResponse> start(@AuthenticationPrincipal UUID userId,
            @Valid @RequestBody StartPlanRequest request) {
        PlanStartResult result = plans.start(userId, request.planId());
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(result.response());
    }

    @GetMapping("/me/plans/active")
    public ResponseEntity<PlanEnrollmentResponse> active(@AuthenticationPrincipal UUID userId) {
        return plans.active(userId).map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }
}
