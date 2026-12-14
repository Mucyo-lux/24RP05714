const router = require('express').Router();
const db = require('../config/db');
const { requireRole } = require('../middleware/auth');
router.use(requireRole('supervisor'));

const load = async (email) => {
  const [supervisors] = await db.query('SELECT SupervisorEmail, SupervisorFirstName, SupervisorLastName FROM Supervisor WHERE SupervisorEmail=?', [email]);
  const sup = supervisors[0];
  if (!sup) return { sup: null, projects: [] };
  const [projects] = await db.query(
    `SELECT p.*, o.OptionName, st.StudentFirstName, st.StudentLastName, st.StudentRegNumber, st.StudentEmail, st.StudentPhoneNumber
     FROM ProjectSupervisor ps
     JOIN Project p ON p.ProjectCode=ps.ProjectCode
     JOIN \`Option\` o ON o.OptionCode=p.OptionCode
     JOIN Student st ON st.StudentRegNumber=p.StudentRegNumber
     WHERE ps.SupervisorEmail=? AND p.ProjectStatus='Approved'
     ORDER BY p.CreatedAt DESC`, [email]
  );
  for (const project of projects) {
    const [messages] = await db.query('SELECT * FROM Message WHERE ProjectCode=? ORDER BY CreatedAt, MessageId', [project.ProjectCode]);
    project.messages = messages;
  }
  return { sup, projects };
};

router.get('/', async (req, res, next) => {
  try { res.render('supervisor/dashboard', await load(req.session.user.id)); }
  catch (e) { next(e); }
});

router.post('/projects/:code/messages', async (req, res, next) => {
  try {
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    const [assigned] = await db.query(
      `SELECT p.ProjectCode FROM ProjectSupervisor ps JOIN Project p ON p.ProjectCode=ps.ProjectCode
       WHERE ps.ProjectCode=? AND ps.SupervisorEmail=? AND p.ProjectStatus='Approved'`,
      [req.params.code, req.session.user.id]
    );
    if (assigned.length && body && body.length <= 5000) {
      await db.query('INSERT INTO Message (ProjectCode, SenderRole, SenderName, Body) VALUES (?,?,?,?)', [req.params.code, 'supervisor', req.session.user.name, body]);
    }
    res.redirect('/supervisor');
  } catch (e) { next(e); }
});

module.exports = router;
