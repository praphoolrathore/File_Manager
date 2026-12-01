const express = require('express');
const rateLimit = require('express-rate-limit');
const authMiddleware = require('../middleware/authMiddleware');
const { register, login, logout } = require('../controllers/authController');

const router = express.Router();

// Routes only map URL + method to a controller function. No logic here.
router.post('/register', register);

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });// 15 min
router.post('/login', authLimiter, login);

router.post('/logout', authMiddleware, logout);

module.exports = router;