package com.delosdelano.api.plan;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "plan_sections")
@Getter
@Setter
@NoArgsConstructor
public class PlanSection {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "plan_version_id", nullable = false)
    private UUID planVersionId;

    @Column(nullable = false)
    private int position;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false)
    private String subtitle;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private List<String> body = new ArrayList<>();

    @Column(name = "quote_text")
    private String quoteText;

    @Column(name = "quote_author")
    private String quoteAuthor;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "hero_media", columnDefinition = "jsonb")
    private Map<String, Object> heroMedia;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private List<Map<String, Object>> media = new ArrayList<>();
}
