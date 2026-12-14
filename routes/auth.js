const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');

router.get('/register', (req, res) => res.render('register', { f: {} }));

router.post('/register', async (req, res, next) => {
  const f = req.body;
  const bad = (msg) => res.status(400).render('register', { f, flash: { type: 'error', msg } });
  const required = ['regNumber', 'firstName', 'lastName', 'gender', 'email', 'phone', 'password', 'confirm'];
  if (required.some((key) => typeof f[key] !== 'string' || !f[key].trim())) return bad('All fields are required.');
  if (!['Male', 'Female'].includes(f.gender)) return bad('Please select a valid gender.');
  if (f.password.length < 6) return bad('Password must be at least 6 characters.');
  if (f.password !== f.confirm) return bad('Passwords do not match.');
  if (f.email.trim().length > 120 || f.regNumber.trim().length > 30 || f.phone.trim().length > 20) return bad('One or more fields are too long.');

  try {
    const hash = await bcrypt.hash(f.password, 10);
    await db.query(
      'INSERT INTO Student (StudentRegNumber, StudentFirstName, StudentLastName, StudentGender, StudentEmail, StudentPhoneNumber, StudentPassword) VALUES (?,?,?,?,?,?,?)',
      [f.regNumber.trim(), f.firstName.trim(), f.lastName.trim(), f.gender, f.email.trim().toLowerCase(), f.phone.trim(), hash]
    );
    req.session.flash = { type: 'ok', msg: 'Account created. Please login.' };
    return res.redirect('/login');
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return bad('Registration number, email or phone already exists.');
    if (e.code === 'ER_NO_REFERENCED_ROW_2') return bad('The selected information is not valid.');
    return next(e);
  }
});

router.get('/login', (req, res) => res.render('login'));

router.post('/login', async (req, res, next) => {
  const role = typeof req.body.role === 'string' ? req.body.role : '';
  const id = typeof req.body.id === 'string' ? req.body.id.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  try {
    let user = null;
    if (role === 'admin') {
      if (id === process.env.ADMIN_USER && password === process.env.ADMIN_PASS) {
        user = { role: 'admin', id, name: 'Program' };
      }
    } else if (role === 'supervisor') {
      const [rows] = await db.query('SELECT * FROM Supervisor WHERE SupervisorEmail=?', [id]);
      const s = rows[0];
      if (s && s.SupervisorPassword && await bcrypt.compare(password, s.SupervisorPassword)) {
        user = { role: 'supervisor', id: s.SupervisorEmail, name: `${s.SupervisorFirstName} ${s.SupervisorLastName}` };
      }
    } else if (role === 'student') {
      const [rows] = await db.query('SELECT * FROM Student WHERE StudentRegNumber=?', [id]);
      const s = rows[0];
      if (s && s.StudentPassword && await bcrypt.compare(password, s.StudentPassword)) {
        user = { role: 'student', id: s.StudentRegNumber, name: `${s.StudentFirstName} ${s.StudentLastName}` };
      }
    }

    if (!user) {
      req.session.flash = { type: 'error', msg: 'Invalid login details.' };
      return res.redirect('/login');
    }

    // Regenerate the session ID after successful authentication.
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = user;
      return req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        res.redirect(`/${user.role}`);
      });
    });
  } catch (e) {
    return next(e);
  }
});

router.get('/logout', (req, res, next) => {
  if (!req.session) return res.redirect('/login');
  req.session.destroy((err) => {
    if (err) return next(err);
    res.redirect('/login');
  });
});

module.exports = router;
