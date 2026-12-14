CREATE DATABASE IF NOT EXISTS FYP CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE FYP;

CREATE TABLE IF NOT EXISTS Student (
  StudentRegNumber VARCHAR(30) PRIMARY KEY,
  StudentFirstName VARCHAR(60) NOT NULL,
  StudentLastName VARCHAR(60) NOT NULL,
  StudentGender VARCHAR(10) NOT NULL,
  StudentEmail VARCHAR(120) NOT NULL UNIQUE,
  StudentPhoneNumber VARCHAR(20) NOT NULL UNIQUE,
  StudentPassword VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `Option` (
  OptionCode VARCHAR(20) PRIMARY KEY,
  OptionName VARCHAR(120) NOT NULL,
  StudentRegNumber VARCHAR(30) NULL,
  CONSTRAINT fk_option_student FOREIGN KEY (StudentRegNumber) REFERENCES Student(StudentRegNumber) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Department (
  DepartmentCode VARCHAR(20) PRIMARY KEY,
  DepartmentName VARCHAR(120) NOT NULL,
  OptionCode VARCHAR(20) NOT NULL,
  CONSTRAINT fk_department_option FOREIGN KEY (OptionCode) REFERENCES `Option`(OptionCode)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Project (
  ProjectCode VARCHAR(30) PRIMARY KEY,
  ProjectName VARCHAR(200) NOT NULL,
  ProjectProblems TEXT NOT NULL,
  ProjectSolutions TEXT NOT NULL,
  ProjectAbstract TEXT NOT NULL,
  ProjectDissertation VARCHAR(500) NULL,
  ProjectSourceCodes VARCHAR(500) NULL,
  OptionCode VARCHAR(20) NOT NULL,
  StudentRegNumber VARCHAR(30) NOT NULL,
  ProjectStatus ENUM('Pending','Approved','Rejected') NOT NULL DEFAULT 'Pending',
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_project_option FOREIGN KEY (OptionCode) REFERENCES `Option`(OptionCode),
  CONSTRAINT fk_project_student FOREIGN KEY (StudentRegNumber) REFERENCES Student(StudentRegNumber) ON DELETE CASCADE,
  INDEX idx_project_status (ProjectStatus),
  INDEX idx_project_student (StudentRegNumber)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Supervisor (
  SupervisorEmail VARCHAR(120) PRIMARY KEY,
  SupervisorFirstName VARCHAR(60) NOT NULL,
  SupervisorLastName VARCHAR(60) NOT NULL,
  SupervisorPhoneNumber VARCHAR(20) NULL,
  SupervisorPassword VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

-- Option A: each project has one supervisor; one supervisor may have many projects.
CREATE TABLE IF NOT EXISTS ProjectSupervisor (
  ProjectCode VARCHAR(30) PRIMARY KEY,
  SupervisorEmail VARCHAR(120) NOT NULL,
  AssignedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_project_supervisor_project FOREIGN KEY (ProjectCode) REFERENCES Project(ProjectCode) ON DELETE CASCADE,
  CONSTRAINT fk_project_supervisor_supervisor FOREIGN KEY (SupervisorEmail) REFERENCES Supervisor(SupervisorEmail) ON DELETE RESTRICT,
  INDEX idx_project_supervisor_email (SupervisorEmail)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Message (
  MessageId INT AUTO_INCREMENT PRIMARY KEY,
  ProjectCode VARCHAR(30) NOT NULL,
  SenderRole ENUM('student','supervisor') NOT NULL,
  SenderName VARCHAR(120) NOT NULL,
  Body TEXT NOT NULL,
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_message_project FOREIGN KEY (ProjectCode) REFERENCES Project(ProjectCode) ON DELETE CASCADE,
  INDEX idx_message_project_created (ProjectCode, CreatedAt)
) ENGINE=InnoDB;

INSERT IGNORE INTO `Option` (OptionCode, OptionName) VALUES
 ('ICT-SE','Software Engineering'),('ICT-NET','Networking'),('ELT','Electrical Technology'),('CIV','Civil Engineering');
INSERT IGNORE INTO Department (DepartmentCode, DepartmentName, OptionCode) VALUES
 ('DEPT-ICT','Information & Communication Technology','ICT-SE'),
 ('DEPT-ICT2','Information & Communication Technology','ICT-NET'),
 ('DEPT-ELE','Electrical Engineering','ELT'),
 ('DEPT-CIV','Civil Engineering','CIV');
