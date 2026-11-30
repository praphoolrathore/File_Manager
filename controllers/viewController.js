const path = require('path');

// Controller responsible for serving dedicated page views
const renderLogin = (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'views', 'login.html'));
};

const renderRegister = (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'views', 'register.html'));
};

const renderDashboard = (req, res) => {
  // Prevent browser HTTP cache & Back-Forward Cache (BFCache) from showing
  // a stale authenticated dashboard when clicking the Back button after logout.
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.sendFile(path.join(__dirname, '..', 'views', 'dashboard.html'));
};

module.exports = {
  renderLogin,
  renderRegister,
  renderDashboard,
};
