package com.myblog.operations;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "blog.jobs.enabled", havingValue = "true", matchIfMissing = true)
public class OperationsJobs {
    private final OperationsService operations;
    private final ExportService exports;
    public OperationsJobs(OperationsService operations, ExportService exports) { this.operations = operations; this.exports = exports; }
    @Scheduled(cron = "0 0 3 * * *", zone = "Asia/Shanghai")
    public void dailyBackup() { operations.backupNow("daily"); operations.retainBackups(); }
    @Scheduled(fixedDelay = 300000, initialDelay = 300000)
    public void expireExports() { exports.cleanupExpired(); }
}
