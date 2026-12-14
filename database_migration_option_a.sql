-- Run this against an EXISTING FYP database after taking a backup.
USE FYP;

-- This migration is safe to run more than once.
CREATE TABLE IF NOT EXISTS ProjectSupervisor (
  ProjectCode VARCHAR(30) PRIMARY KEY,
  SupervisorEmail VARCHAR(120) NOT NULL,
  AssignedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_project_supervisor_project FOREIGN KEY (ProjectCode) REFERENCES Project(ProjectCode) ON DELETE CASCADE,
  CONSTRAINT fk_project_supervisor_supervisor FOREIGN KEY (SupervisorEmail) REFERENCES Supervisor(SupervisorEmail) ON DELETE RESTRICT,
  INDEX idx_project_supervisor_email (SupervisorEmail)
) ENGINE=InnoDB;

-- Preserve assignments from the old Supervisor.ProjectCode column.
-- Rows without a matching project are skipped; existing mappings are not overwritten.
INSERT IGNORE INTO ProjectSupervisor (ProjectCode, SupervisorEmail)
SELECT s.ProjectCode, s.SupervisorEmail
FROM Supervisor s
INNER JOIN Project p ON p.ProjectCode = s.ProjectCode
WHERE s.ProjectCode IS NOT NULL AND s.ProjectCode <> '';

-- Keep the old Supervisor.ProjectCode column in place for compatibility/rollback.
-- The application now reads and writes ProjectSupervisor only.
