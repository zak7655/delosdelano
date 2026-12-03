package com.delosdelano.api.common;

import org.springframework.http.HttpStatus;

/** An expected API failure with a deliberately safe public message. */
public final class ApiException extends RuntimeException {
    private final HttpStatus status;

    public ApiException(HttpStatus status, String publicMessage) {
        super(publicMessage);
        this.status = status;
    }

    public HttpStatus status() {
        return status;
    }
}
