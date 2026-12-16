const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const backofficeRoutes = require('./routes/backoffice');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json());

// Health check
app.get('/api/health-check', (_req, res) => {
  res.json({ status: 'ok', service: 'CHIFAA API', timestamp: new Date().toISOString() });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api', userRoutes);
app.use('/api/backoffice', backofficeRoutes);

// OpenAPI spec download
app.get('/api/openapi.yaml', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'openapi.yaml'));
});

// Serve Back-office Web App at /backoffice
app.use('/backoffice', express.static(path.join(__dirname, '..', 'public', 'backoffice')));

app.listen(PORT, () => {
  console.log(`CHIFAA API running on http://localhost:${PORT}`);
  console.log(`Back-office Web UI: http://localhost:${PORT}/backoffice`);
});
