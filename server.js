'use strict';
const express = require('express');
const session = require('express-session');
const path = require('path');

// Initialize DB (runs schema + seed)
const db = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ─── Session ──────────────────────────────────────────────────────────────────
app.use(session({
    secret: 'bakery-secret-key-2024-internal',
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false,  // set true if behind HTTPS
        httpOnly: true,
        maxAge: 8 * 60 * 60 * 1000,  // 8 hours
    },
}));

// ─── API Routes ───────────────────────────────────────────────────────────────
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/ingredients', require('./routes/ingredients'));
app.use('/api/tags', require('./routes/tags'));
app.use('/api/recipes', require('./routes/recipes'));
app.use('/api/production', require('./routes/production'));

// ─── Static frontend ──────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ─── SPA fallback (all non-API routes → index.html) ──────────────────────────
app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
        res.sendFile(path.join(__dirname, 'public', 'index.html'));
    }
});

// ─── Global error handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
    console.error('[ERROR]', err.message);
    res.status(500).json({ error: 'Internal server error.' });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
    console.log(`\n🥐 Bakery Recipe Production System`);
    console.log(`   Running at: http://localhost:${PORT}`);
    console.log(`   Default login: admin / admin123\n`);
});
