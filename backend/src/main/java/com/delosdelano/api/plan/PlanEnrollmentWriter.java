package com.delosdelano.api.plan;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PlanEnrollmentWriter {
    private final PlanRepository plans;

    public PlanEnrollmentWriter(PlanRepository plans) {
        this.plans = plans;
    }

    /** Isolated so a unique-index race rolls back before the caller reads the winning enrollment. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Plan insert(Plan plan) {
        return plans.saveAndFlush(plan);
    }
}
