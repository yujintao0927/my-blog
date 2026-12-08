package com.myblog.operations;

import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import org.springframework.stereotype.Component;

/** Keeps HTTP responses from mixing pre-restore authorization with post-restore file bytes. */
@Component
public class RestoreGate {
    private final ReentrantReadWriteLock lock = new ReentrantReadWriteLock(true);
    private volatile boolean recoveryRequired = true;

    public boolean enterRequest() {
        if (recoveryRequired) { return false; }
        try {
            if (!lock.readLock().tryLock(10, TimeUnit.MILLISECONDS)) { return false; }
        } catch (InterruptedException ex) { Thread.currentThread().interrupt(); return false; }
        if (recoveryRequired) { lock.readLock().unlock(); return false; }
        return true;
    }
    public void leaveRequest() { lock.readLock().unlock(); }
    public void enterRestore() {
        lock.writeLock().lock();
        if (recoveryRequired) { lock.writeLock().unlock(); throw new IllegalStateException("Local restore recovery is required"); }
    }
    public void leaveRestore() { lock.writeLock().unlock(); }
    public void requireRecovery() { recoveryRequired = true; }
    public void recovered() { recoveryRequired = false; }
}
