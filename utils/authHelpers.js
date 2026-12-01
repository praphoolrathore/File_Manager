const jwt = require('jsonwebtoken');

const SALT_ROUNDS = 10;

/**
 * Sign a short-lived HS256 JWT containing only the user's primary key ID.
 */
const generateToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  });

/**
 * Validate username and password types and length limits.
 * Returns a descriptive error string, or null when valid.
 */
const validateCredentials = (username, password) => {
  if (typeof username !== 'string' || typeof password !== 'string') {
    return 'Username and password are required';
  }
  if (username.trim().length < 3 || username.trim().length > 30) {
    return 'Username must be 3-30 characters';
  }
  if (password.length < 6 || password.length > 72) {
    // bcrypt silently truncates inputs beyond 72 bytes
    return 'Password must be 6-72 characters';
  }
  return null;
};

module.exports = {
  SALT_ROUNDS,
  generateToken,
  validateCredentials,
};
