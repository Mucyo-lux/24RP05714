const router = require('express').Router();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const db = require('../config/db');
const { requireRole } = require('../middleware/auth');
router.use(requireRole('student'));

const newCode = () => `PRJ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
const uploadDir = path.join(__dirname, '..', 'private_uploads', 'dissertations');
fs.mkdirSync(uploadDir, { recursive: true });
const dissertationUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, _file, cb) => cb(null, `${crypto.randomUUID()}.pdf`)
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const isPdf = file.mimetype === 'application/pdf' && path.extname(file.originalname).toLowerCase() === '.pdf';
    cb(isPdf ? null : new Error('Please upload a PDF file only.'), isPdf);
  }
});
const removeStoredFile = async (storedPath) => {
  if (!storedPath) return;
  const fullPath = path.resolve(__dirname, '..', storedPath);
  if (fullPath.startsWith(uploadDir + path.sep)) {
    try { await fs.promises.unlink(fullPath); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
};
const SELECT = 'SELECT p.*, o.OptionName FROM Project p JOIN `Option` o ON o.OptionCode=p.OptionCode';
const getOptions = async () => (await db.query('SELECT * FROM `Option` ORDER BY OptionName'))[0];
const getOwn = async (req) => (await db.query(
  SELECT + ' WHERE p.ProjectCode=? AND p.StudentRegNumber=?', [req.params.code, req.session.user.id]
))[0][0];
const fields = (b) => [b.name.trim(), b.problems.trim(), b.solutions.trim(), b.abstract.trim(), b.optionCode];
const missing = (b) => ['name','problems','solutions','abstract','optionCode'].some((k) => typeof b[k] !== 'string' || !b[k].trim());
const duplicate = async (name, exceptCode = '') => (await db.query(
  "SELECT ProjectCode FROM Project WHERE LOWER(ProjectName)=LOWER(?) AND ProjectStatus<>'Rejected' AND ProjectCode<>? LIMIT 1",
  [name.trim(), exceptCode]
))[0].length > 0;
const toP = (b) => ({ ProjectName: b.name, ProjectProblems: b.problems, ProjectSolutions: b.solutions, ProjectAbstract: b.abstract, OptionCode: b.optionCode });
const validOption = async (optionCode) => (await db.query('SELECT OptionCode FROM `Option` WHERE OptionCode=?', [optionCode]))[0].length > 0;

router.get('/', async (req, res, next) => {
  try {
    const [projects] = await db.query(SELECT + ' WHERE p.StudentRegNumber=? ORDER BY p.CreatedAt DESC', [req.session.user.id]);
    res.render('student/dashboard', { projects });
  } catch (e) { next(e); }
});

// Live search endpoint used by the student project search page.
router.get('/search/live', async (req, res, next) => {
  try {
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim();
    if (q.length < 2) return res.json({ results: [] });

    const like = `%${q}%`;
    const [results] = await db.query(
      SELECT + " WHERE p.ProjectStatus='Approved' AND (p.ProjectCode LIKE ? OR p.ProjectName LIKE ? OR p.ProjectProblems LIKE ? OR p.ProjectAbstract LIKE ? OR o.OptionName LIKE ?) ORDER BY p.CreatedAt DESC LIMIT 20",
      [like, like, like, like, like]
    );
    res.json({ results });
  } catch (e) { next(e); }
});

router.get('/search', async (req, res, next) => {
  try {
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim();
    const like = `%${q}%`;
    const [results] = q ? await db.query(
      SELECT + " WHERE p.ProjectStatus='Approved' AND (p.ProjectName LIKE ? OR p.ProjectProblems LIKE ? OR p.ProjectAbstract LIKE ?) ORDER BY p.CreatedAt DESC",
      [like, like, like]
    ) : [[]];
    res.render('student/search', { q, results });
  } catch (e) { next(e); }
});

router.get('/projects/new', async (req, res, next) => {
  try { res.render('student/form', { title: 'Submit Project Proposal', action: '/student/projects', p: {}, options: await getOptions() }); }
  catch (e) { next(e); }
});

router.post('/projects', async (req, res, next) => {
  const b = req.body;
  try {
    const options = await getOptions();
    const back = (msg) => res.status(400).render('student/form', { title: 'Submit Project Proposal', action: '/student/projects', p: toP(b), options, flash: { type: 'error', msg } });
    if (missing(b)) return back('Please fill all required fields.');
    if (b.name.trim().length > 200) return back('Project name must be 200 characters or fewer.');
    if (!await validOption(b.optionCode)) return back('Please select a valid program.');
    if (await duplicate(b.name)) return back('A project with this name already exists. Please choose a different idea.');
    await db.query(
      'INSERT INTO Project (ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, OptionCode, StudentRegNumber) VALUES (?,?,?,?,?,?,?)',
      [newCode(), ...fields(b), req.session.user.id]
    );
    req.session.flash = { type: 'ok', msg: 'Proposal submitted to your Program.' };
    res.redirect('/student');
  } catch (e) { next(e); }
});

const requireOwnProject = async (req, res, next) => {
  try {
    req.ownedProject = await getOwn(req);
    if (!req.ownedProject) return res.status(404).send('Project not found.');
    next();
  } catch (e) { next(e); }
};

router.post('/projects/:code/dissertation', requireOwnProject, (req, res, next) => {
  dissertationUpload.single('dissertation')(req, res, async (err) => {
    if (err) {
      req.session.flash = { type: 'error', msg: err.code === 'LIMIT_FILE_SIZE' ? 'The PDF must be 10 MB or smaller.' : err.message };
      return res.redirect(`/student/projects/${encodeURIComponent(req.params.code)}`);
    }
    if (!req.file) {
      req.session.flash = { type: 'error', msg: 'Choose a PDF file to upload.' };
      return res.redirect(`/student/projects/${encodeURIComponent(req.params.code)}`);
    }
    try {
      const handle = await fs.promises.open(req.file.path, 'r');
      const signature = Buffer.alloc(5);
      await handle.read(signature, 0, 5, 0);
      await handle.close();
      if (signature.toString('ascii') !== '%PDF-') {
        await fs.promises.unlink(req.file.path).catch(() => {});
        req.session.flash = { type: 'error', msg: 'The selected file is not a valid PDF document.' };
        return res.redirect(`/student/projects/${encodeURIComponent(req.params.code)}`);
      }
      const relativePath = path.relative(path.join(__dirname, '..'), req.file.path).split(path.sep).join('/');
      await db.query('UPDATE Project SET ProjectDissertation=? WHERE ProjectCode=? AND StudentRegNumber=?', [relativePath, req.ownedProject.ProjectCode, req.session.user.id]);
      await removeStoredFile(req.ownedProject.ProjectDissertation);
      req.session.flash = { type: 'ok', msg: 'Dissertation PDF uploaded successfully.' };
      res.redirect(`/student/projects/${encodeURIComponent(req.params.code)}`);
    } catch (e) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      next(e);
    }
  });
});

router.post('/projects/:code/source-code', requireOwnProject, async (req, res, next) => {
  try {
    const sourceUrl = typeof req.body.sourceCodes === 'string' ? req.body.sourceCodes.trim() : '';
    if (sourceUrl.length > 500) {
      req.session.flash = { type: 'error', msg: 'The repository link must be 500 characters or fewer.' };
    } else if (sourceUrl) {
      let parsed;
      try { parsed = new URL(sourceUrl); } catch (_) {}
      if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
        req.session.flash = { type: 'error', msg: 'Enter a valid repository URL beginning with https:// or http://.' };
      } else {
        await db.query('UPDATE Project SET ProjectSourceCodes=? WHERE ProjectCode=? AND StudentRegNumber=?', [sourceUrl, req.ownedProject.ProjectCode, req.session.user.id]);
        req.session.flash = { type: 'ok', msg: 'Source code repository link saved.' };
      }
    } else {
      await db.query('UPDATE Project SET ProjectSourceCodes=NULL WHERE ProjectCode=? AND StudentRegNumber=?', [req.ownedProject.ProjectCode, req.session.user.id]);
      req.session.flash = { type: 'ok', msg: 'Source code repository link removed.' };
    }
    res.redirect(`/student/projects/${encodeURIComponent(req.params.code)}`);
  } catch (e) { next(e); }
});

// Read-only details page for an approved project discovered through search.
// This intentionally does not expose owner-only editing, messaging, or private dissertation files.
router.get('/projects/:code/view', async (req, res, next) => {
  try {
    const [rows] = await db.query(
      SELECT + " WHERE p.ProjectCode=? AND p.ProjectStatus='Approved' LIMIT 1",
      [req.params.code]
    );
    if (!rows.length) return res.status(404).send('Approved project not found.');
    res.render('student/project-view', { p: rows[0] });
  } catch (e) { next(e); }
});

router.get('/projects/:code', async (req, res, next) => {
  try {
    const p = await getOwn(req);
    if (!p) return res.redirect('/student');
    const [supervisors] = await db.query(
      `SELECT s.SupervisorEmail, s.SupervisorFirstName, s.SupervisorLastName
       FROM ProjectSupervisor ps JOIN Supervisor s ON s.SupervisorEmail=ps.SupervisorEmail
       WHERE ps.ProjectCode=?`, [p.ProjectCode]
    );
    const [messages] = await db.query('SELECT * FROM Message WHERE ProjectCode=? ORDER BY CreatedAt, MessageId', [p.ProjectCode]);
    res.render('student/project', { p, supervisors, messages });
  } catch (e) { next(e); }
});

router.post('/projects/:code/messages', async (req, res, next) => {
  try {
    const p = await getOwn(req);
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    const [assignment] = p ? await db.query('SELECT ProjectCode FROM ProjectSupervisor WHERE ProjectCode=?', [p.ProjectCode]) : [[]];
    if (p && assignment.length && body && body.length <= 5000) {
      await db.query('INSERT INTO Message (ProjectCode, SenderRole, SenderName, Body) VALUES (?,?,?,?)', [p.ProjectCode, 'student', req.session.user.name, body]);
    }
    res.redirect('/student/projects/' + encodeURIComponent(req.params.code));
  } catch (e) { next(e); }
});

router.get('/projects/:code/edit', async (req, res, next) => {
  try {
    const p = await getOwn(req);
    if (!p || p.ProjectStatus === 'Approved') {
      req.session.flash = { type: 'error', msg: 'Approved projects cannot be modified.' };
      return res.redirect('/student');
    }
    res.render('student/form', { title: 'Modify Project', action: `/student/projects/${encodeURIComponent(p.ProjectCode)}/edit`, p, options: await getOptions() });
  } catch (e) { next(e); }
});

router.post('/projects/:code/edit', async (req, res, next) => {
  const b = req.body;
  try {
    const p = await getOwn(req);
    if (!p || p.ProjectStatus === 'Approved') return res.redirect('/student');
    const options = await getOptions();
    const back = (msg) => res.status(400).render('student/form', { title: 'Modify Project', action: `/student/projects/${encodeURIComponent(p.ProjectCode)}/edit`, p: toP(b), options, flash: { type: 'error', msg } });
    if (missing(b)) return back('Please fill all required fields.');
    if (b.name.trim().length > 200) return back('Project name must be 200 characters or fewer.');
    if (!await validOption(b.optionCode)) return back('Please select a valid program.');
    if (await duplicate(b.name, p.ProjectCode)) return back('Another project already uses this name.');
    await db.query(
      "UPDATE Project SET ProjectName=?, ProjectProblems=?, ProjectSolutions=?, ProjectAbstract=?, OptionCode=?, ProjectStatus='Pending' WHERE ProjectCode=? AND StudentRegNumber=?",
      [...fields(b), p.ProjectCode, req.session.user.id]
    );
    req.session.flash = { type: 'ok', msg: 'Project updated.' };
    res.redirect('/student');
  } catch (e) { next(e); }
});

router.post('/projects/:code/delete', async (req, res, next) => {
  try {
    const p = await getOwn(req);
    if (p && p.ProjectStatus !== 'Approved') {
      await db.query('DELETE FROM Project WHERE ProjectCode=? AND StudentRegNumber=?', [p.ProjectCode, req.session.user.id]);
      await removeStoredFile(p.ProjectDissertation);
      req.session.flash = { type: 'ok', msg: 'Project deleted.' };
    } else {
      req.session.flash = { type: 'error', msg: 'Approved projects cannot be deleted.' };
    }
    res.redirect('/student');
  } catch (e) { next(e); }
});

module.exports = router;
