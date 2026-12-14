-- AlterTable
ALTER TABLE `services` ADD COLUMN `description` VARCHAR(500) NULL,
    ADD COLUMN `onCallContact` VARCHAR(255) NULL,
    ADD COLUMN `repoUrl` VARCHAR(500) NULL,
    ADD COLUMN `tier` ENUM('CRITICAL', 'HIGH', 'MEDIUM', 'LOW') NULL,
    ADD COLUMN `type` ENUM('API', 'DATABASE', 'CACHE', 'QUEUE', 'WORKER', 'EXTERNAL', 'FRONTEND') NULL;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `demoExpiresAt` DATETIME(3) NULL,
    ADD COLUMN `isDemo` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `activity_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `workspaceId` INTEGER NOT NULL,
    `actorId` INTEGER NULL,
    `actorName` VARCHAR(100) NOT NULL,
    `action` ENUM('CREATED', 'UPDATED', 'DELETED') NOT NULL,
    `entityType` ENUM('SERVICE', 'DEPENDENCY') NOT NULL,
    `entityId` INTEGER NOT NULL,
    `entityName` VARCHAR(150) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `activity_logs_workspaceId_createdAt_idx`(`workspaceId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `activity_logs` ADD CONSTRAINT `activity_logs_workspaceId_fkey` FOREIGN KEY (`workspaceId`) REFERENCES `workspaces`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `activity_logs` ADD CONSTRAINT `activity_logs_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

