const { db } = require('../config/db');

const insertRevoked = db.prepare(
  'INSERT OR IGNORE INTO revoked_tokens (token, expires_at) VALUES (?, ?)'
);
const selectRevoked = db.prepare(
  'SELECT 1 FROM revoked_tokens WHERE token = ?'
);
const deleteExpired = db.prepare(
  'DELETE FROM revoked_tokens WHERE expires_at < ?'
);

const RevokedToken = {
  // Store a logged-out JWT until its natural expiry, and prune already-expired rows.
  revoke(token, expiresAt) {
    const nowSec = Math.floor(Date.now() / 1000);
    deleteExpired.run(nowSec);
    insertRevoked.run(token, expiresAt);
  },

  isRevoked(token) {
    return Boolean(selectRevoked.get(token));
  },
};

module.exports = RevokedToken;
