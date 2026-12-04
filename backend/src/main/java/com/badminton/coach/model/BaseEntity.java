package com.badminton.coach.model;

import java.time.Instant;

/**
 * Abstract base entity demonstrating OOP inheritance and encapsulation for domain models.
 */
public abstract class BaseEntity {

    private Long id;
    private Instant createdAt;

    protected BaseEntity() {
        this.createdAt = Instant.now();
    }

    protected BaseEntity(Long id, Instant createdAt) {
        this.id = id;
        this.createdAt = createdAt != null ? createdAt : Instant.now();
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt != null ? createdAt : Instant.now();
    }

    public abstract String getEntitySummary();
}
