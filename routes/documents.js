const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const db = require('../config/db');

// Dissertation files are stored outside /public and can only be opened by
// the owning student, an administrator, or the project's assigned supervisor.
router.get('/:code/dissertation', async (req, res, next) => {
  try {
    const user = req.session.user;
    if (!user) return res.redirect('/login');

    const [rows] = await db.query(
      `SELECT p.ProjectDissertation, p.StudentRegNumber, ps.SupervisorEmail
       FROM Project p LEFT JOIN ProjectSupervisor ps ON ps.ProjectCode=p.ProjectCode
       WHERE p.ProjectCode=?`, [req.params.code]
    );
    if (!rows.length || !rows[0].ProjectDissertation) return res.status(404).send('Dissertation not found.');
    const project = rows[0];
    const allowed = user.role === 'admin' ||
      (user.role === 'student' && user.id === project.StudentRegNumber) ||
      (user.role === 'supervisor' && user.id === project.SupervisorEmail);
    if (!allowed) return res.status(403).send('You are not authorized to view this dissertation.');

    const uploadRoot = path.resolve(__dirname, '..', 'private_uploads', 'dissertations');
    const filePath = path.resolve(__dirname, '..', project.ProjectDissertation);
    if (!filePath.startsWith(uploadRoot + path.sep)) return res.status(404).send('Dissertation file not found.');
    await fs.promises.access(filePath, fs.constants.R_OK);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="dissertation.pdf"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    fs.createReadStream(filePath).pipe(res);
  } catch (e) {
    if (e.code === 'ENOENT') return res.status(404).send('Dissertation file not found.');
    next(e);
  }
});

module.exports = router;
