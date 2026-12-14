const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { requireRole } = require('../middleware/auth');
router.use(requireRole('admin'));

router.get('/', async (req, res, next) => {
  try {
    const [projects] = await db.query(
      `SELECT p.*, o.OptionName, CONCAT(st.StudentFirstName,' ',st.StudentLastName) AS StudentName,
              CONCAT(s.SupervisorFirstName,' ',s.SupervisorLastName) AS SupervisorName
       FROM Project p
       JOIN \`Option\` o ON o.OptionCode=p.OptionCode
       JOIN Student st ON st.StudentRegNumber=p.StudentRegNumber
       LEFT JOIN ProjectSupervisor ps ON ps.ProjectCode=p.ProjectCode
       LEFT JOIN Supervisor s ON s.SupervisorEmail=ps.SupervisorEmail
       ORDER BY p.CreatedAt DESC`
    );
    const [supervisors] = await db.query('SELECT SupervisorEmail, SupervisorFirstName, SupervisorLastName FROM Supervisor ORDER BY SupervisorFirstName, SupervisorLastName');
    res.render('admin/dashboard', { projects, supervisors });
  } catch (e) { next(e); }
});

// Approve a proposal and assign exactly one supervisor atomically.
router.post('/projects/:code/approve', async (req, res, next) => {
  const supervisorEmail = typeof req.body.supervisorEmail === 'string' ? req.body.supervisorEmail.trim() : '';
  if (!supervisorEmail) {
    req.session.flash = { type: 'error', msg: 'Choose a supervisor.' };
    return res.redirect('/admin');
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [projectRows] = await connection.query('SELECT ProjectCode, ProjectStatus FROM Project WHERE ProjectCode=? FOR UPDATE', [req.params.code]);
    if (!projectRows.length) {
      await connection.rollback();
      req.session.flash = { type: 'error', msg: 'Project was not found.' };
      return res.redirect('/admin');
    }
    const [supervisorRows] = await connection.query('SELECT SupervisorEmail FROM Supervisor WHERE SupervisorEmail=? FOR UPDATE', [supervisorEmail]);
    if (!supervisorRows.length) {
      await connection.rollback();
      req.session.flash = { type: 'error', msg: 'Selected supervisor does not exist.' };
      return res.redirect('/admin');
    }

    await connection.query(
      `INSERT INTO ProjectSupervisor (ProjectCode, SupervisorEmail) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE SupervisorEmail=VALUES(SupervisorEmail), AssignedAt=CURRENT_TIMESTAMP`,
      [req.params.code, supervisorEmail]
    );
    await connection.query("UPDATE Project SET ProjectStatus='Approved' WHERE ProjectCode=?", [req.params.code]);
    await connection.commit();
    req.session.flash = { type: 'ok', msg: 'Project approved and supervisor assigned.' };
    res.redirect('/admin');
  } catch (e) {
    if (connection) await connection.rollback();
    next(e);
  } finally {
    if (connection) connection.release();
  }
});

router.post('/projects/:code/reject', async (req, res, next) => {
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.query('SELECT ProjectCode FROM Project WHERE ProjectCode=? FOR UPDATE', [req.params.code]);
    if (!rows.length) {
      await connection.rollback();
      req.session.flash = { type: 'error', msg: 'Project was not found.' };
      return res.redirect('/admin');
    }
    await connection.query('DELETE FROM ProjectSupervisor WHERE ProjectCode=?', [req.params.code]);
    await connection.query("UPDATE Project SET ProjectStatus='Rejected' WHERE ProjectCode=?", [req.params.code]);
    await connection.commit();
    req.session.flash = { type: 'ok', msg: 'Project rejected.' };
    res.redirect('/admin');
  } catch (e) {
    if (connection) await connection.rollback();
    next(e);
  } finally {
    if (connection) connection.release();
  }
});

router.post('/supervisors', async (req, res, next) => {
  const b = req.body;
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const firstName = typeof b.firstName === 'string' ? b.firstName.trim() : '';
  const lastName = typeof b.lastName === 'string' ? b.lastName.trim() : '';
  const password = typeof b.password === 'string' ? b.password : '';
  const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
  if (!email || !firstName || !lastName || !password) {
    req.session.flash = { type: 'error', msg: 'Fill all required supervisor fields.' };
    return res.redirect('/admin');
  }
  if (password.length < 6) {
    req.session.flash = { type: 'error', msg: 'Supervisor password must be at least 6 characters.' };
    return res.redirect('/admin');
  }
  try {
    await db.query(
      'INSERT INTO Supervisor (SupervisorEmail, SupervisorFirstName, SupervisorLastName, SupervisorPhoneNumber, SupervisorPassword) VALUES (?,?,?,?,?)',
      [email, firstName, lastName, phone || null, await bcrypt.hash(password, 10)]
    );
    req.session.flash = { type: 'ok', msg: 'Supervisor added.' };
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      req.session.flash = { type: 'error', msg: 'Supervisor email already exists.' };
      return res.redirect('/admin');
    }
    return next(e);
  }
  res.redirect('/admin');
});

module.exports = router;
