# RP/FYP Portal (Node.js + Express + MySQL)

This project keeps the existing portal features: student registration/login, proposal submission/edit/delete, approved-project search, admin approval/rejection, supervisor creation/assignment, supervisor dashboards, and student-supervisor messaging.

## Requirements
- Node.js (LTS recommended)
- MySQL 8.x or compatible MariaDB
- VS Code (optional)

## First-time setup
1. Extract this folder and open it in VS Code.
2. Start MySQL (for example, from XAMPP).
3. Create the database and tables:
   - Windows PowerShell / CMD: `mysql -u root -p < database.sql`
   - If the command-line client is unavailable, import `database.sql` using phpMyAdmin.
4. Check `.env` and update the database credentials if needed.
5. Install dependencies: `npm install`
6. Start the app: `npm start`
7. Open `http://localhost:3000`.

## Existing database upgrade
If you already have an FYP database, BACK IT UP FIRST. Then run `database_migration_option_a.sql` against that database. The migration creates `ProjectSupervisor` and copies old assignments from `Supervisor.ProjectCode` where possible. It deliberately leaves the old column in place so the migration does not destroy existing data.

Do not import `database.sql` over an existing database as a substitute for the migration.

## Login roles
- Student: create an account at `/register`, then log in using registration number and password.
- Program/Admin: use the username/password configured in `.env`.
- Supervisor: the Program/Admin creates the supervisor account; the supervisor logs in using their email and password.

## Supervisor assignment rule (Option A)
Each project can have one supervisor. A supervisor can be assigned to multiple projects. Assignments are stored in `ProjectSupervisor`.

## Important deployment notes
- Change `SESSION_SECRET` and `ADMIN_PASS` before deployment.
- The default Express session store is suitable for local testing only; configure a persistent session store for production.
- Use HTTPS and secure environment variables in production.


## Student project documents
- Dissertation: students can upload or replace a PDF from the project details page at any time. Maximum size is 10 MB. Files are stored in `private_uploads/dissertations`, outside the public web folder.
- Source code: students can add or update an HTTP/HTTPS repository URL (for example, GitHub) from the same page.
- The initial proposal form does not require either item. Editing a proposal does not clear previously uploaded documents or repository links.
- Dissertation access is restricted to the owning student, an administrator, and the supervisor assigned to that project.
- No database migration is required for this change because the existing `ProjectDissertation` and `ProjectSourceCodes` columns are reused. Run `npm install` after extracting the updated project to install Multer.
