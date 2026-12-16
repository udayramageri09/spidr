-- AlterTable
-- M15 (B5/B6): ActivityLog gains two entity types -- DOMAIN for domain-lead
-- changes, WORKSPACE_MEMBER for a user leaving a workspace. Existing rows
-- (all SERVICE/DEPENDENCY) are unaffected by widening the enum.
ALTER TABLE `activity_logs` MODIFY COLUMN `entityType` ENUM('SERVICE', 'DEPENDENCY', 'DOMAIN', 'WORKSPACE_MEMBER') NOT NULL;
