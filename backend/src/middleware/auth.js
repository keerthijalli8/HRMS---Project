// backend/src/middleware/auth.js
import jwt from 'jsonwebtoken';
import config from '../config/index.js';

export function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    req.user = {
      id: decoded.userId,
      employee_id: decoded.employeeId,
      email: decoded.email,
      role: decoded.role || 'EMPLOYEE'
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function requireHR(req, res, next) {
  const allowed = ['SUPER_ADMIN', 'ADMIN', 'HR_ADMIN', 'HR', 'MANAGER'];
  if (!req.user || !allowed.includes(req.user.role)) {
    return res.status(403).json({ error: 'Access denied. HR/Admin permissions required.' });
  }
  next();
}
