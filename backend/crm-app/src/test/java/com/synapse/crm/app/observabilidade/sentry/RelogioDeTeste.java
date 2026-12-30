package com.synapse.crm.app.observabilidade.sentry;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

/** Relogio que so anda quando o teste manda. */
final class RelogioDeTeste extends Clock {

    private volatile Instant agora = Instant.parse("2026-12-30T12:00:00Z");

    void avancar(Duration quanto) {
        agora = agora.plus(quanto);
    }

    @Override
    public Instant instant() {
        return agora;
    }

    @Override
    public ZoneId getZone() {
        return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zona) {
        return this;
    }
}
