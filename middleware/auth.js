exports.requireRole = (role) => (req, res, next) => {
  if (!req.session.user || req.session.user.role !== role) {
    req.session.flash = { type: 'error', msg: 'Please login first.' };
    return res.redirect('/login');
  }
  next();
};
