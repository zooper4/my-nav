const express = require('express');
const bodyParser = require('body-parser');
const session = require('express-session');
const path = require('path');
const config = require('./configManager');

const { createPool } = require('./src/database/pool');
const { migrate } = require('./src/database/migrate');
const { initAdmin } = require('./src/models/user');

const publicRoutes = require('./src/routes/public');
const authRoutes = require('./src/routes/auth');
const requestRoutes = require('./src/routes/request');
const adminRoutes = require('./src/routes/admin');
const apiRoutes = require('./src/routes/api');

const app = express();
const pool = createPool();

// Database: ensure tables exist + seed admin user
migrate(pool)
    .then(() => initAdmin())
    .catch(err => console.error('Database init error:', err));

// Middleware
app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(session({
    secret: config.server.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 24 * 60 * 60 * 1000,
    },
}));

// Routes
app.use(publicRoutes);
app.use(authRoutes);
app.use(requestRoutes);
app.use(adminRoutes);
app.use(apiRoutes);

// 404 handler
app.use((req, res) => {
    res.status(404).render('404');
});

const PORT = config.server.port;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
