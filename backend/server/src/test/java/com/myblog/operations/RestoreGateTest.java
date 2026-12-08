package com.myblog.operations;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class RestoreGateTest {
    @Test void startupAndUncertainRecoveryRefuseRequestsUntilReconciled() {
        var gate = new RestoreGate();
        assertThat(gate.enterRequest()).isFalse();
        gate.recovered();
        assertThat(gate.enterRequest()).isTrue(); gate.leaveRequest();
        gate.requireRecovery();
        assertThat(gate.enterRequest()).isFalse();
    }

    @Test void waitsForActiveResponseAndRefusesNewRequestsDuringFileSwitch() throws Exception {
        var gate = new RestoreGate(); gate.recovered();
        var attempting = new CountDownLatch(1);
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        try (var worker = Executors.newSingleThreadExecutor()) {
            assertThat(gate.enterRequest()).isTrue();
            var restoring = worker.submit(() -> {
                attempting.countDown(); gate.enterRestore();
                try { entered.countDown(); release.await(5, TimeUnit.SECONDS); }
                catch (InterruptedException ex) { Thread.currentThread().interrupt(); }
                finally { gate.leaveRestore(); }
            });
            assertThat(attempting.await(5, TimeUnit.SECONDS)).isTrue();
            assertThat(restoring.isDone()).isFalse();
            gate.leaveRequest();
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
            try { assertThat(gate.enterRequest()).isFalse(); }
            finally { release.countDown(); }
            restoring.get(5, TimeUnit.SECONDS);
            assertThat(gate.enterRequest()).isTrue(); gate.leaveRequest();
        }
    }
}
