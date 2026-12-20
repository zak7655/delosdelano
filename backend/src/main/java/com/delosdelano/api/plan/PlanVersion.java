package com.delosdelano.api.plan;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.UUID;

@Entity
@Table(name = "plan_versions")
@Getter
@Setter
@NoArgsConstructor
public class PlanVersion {
    @Id
    private UUID id;

    @Column(name = "plan_id", nullable = false, length = 20)
    private String planId;

    @Column(nullable = false)
    private int version;

    @Column(name = "display_order", nullable = false)
    private int displayOrder;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false)
    private String subtitle;

    @Column(nullable = false, length = 40)
    private String tag;

    @Column(nullable = false, length = 20)
    private String accent;

    @Column(nullable = false)
    private int minutes;

    @Column(nullable = false)
    private String intro;

    @Column(nullable = false)
    private boolean published;
}
