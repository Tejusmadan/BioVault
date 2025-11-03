const express = require('express');
const cors = require('cors');
const { WebSocketServer } = require('ws');
const http = require('http');
require('dotenv').config();

const { initDB, getVault, savePassword, deletePassword, updatePassword } = require('./db');
const { generateToken, verifyToken, hashPassword, comparePassword } = require('./auth');
const passwordRoutes = require('./routes/passwords');
const pairingRoutes = require('./routes/pairing');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Initialize database
initDB();

// Routes
app.use('/api/passwords', passwordRoutes);
app.use('/api/pairing', pairingRoutes);

// Auth routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, masterPassword, password, name } = req.body;
    const pwd = masterPassword || password;

    if (!email || !pwd) {
      return res.status(400).json({ success: false, error: 'Email and password are required' });
    }

    const hashedPassword = await hashPassword(pwd);

    // Store user (in-memory for prototype)
    const token = generateToken({ email, name });

    res.json({
      success: true,
      token,
      message: 'User registered successfully'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, masterPassword, password } = req.body;
    const pwd = masterPassword || password;

    if (!email || !pwd) {
      return res.status(400).json({ success: false, error: 'Email and password are required' });
    }

    // Validate credentials (simplified for prototype)
    const token = generateToken({ email });

    res.json({
      success: true,
      token,
      message: 'Login successful'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Create HTTP server
const server = http.createServer(app);

// WebSocket server for real-time sync
const wss = new WebSocketServer({ server });

const clients = new Map();

wss.on('connection', (ws, req) => {
  const clientId = req.headers['sec-websocket-key'];
  console.log(`Client connected: ${clientId}`);

  clients.set(clientId, ws);

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      console.log('Received:', data);

      // Handle different message types
      switch(data.type) {
        case 'sync':
          // Broadcast to all other clients
          clients.forEach((client, id) => {
            if (id !== clientId && client.readyState === ws.OPEN) {
              client.send(JSON.stringify({
                type: 'sync',
                data: data.payload
              }));
            }
          });
          break;

        case 'pair_request':
          // Handle pairing request
          ws.send(JSON.stringify({
            type: 'pair_response',
            pairingCode: Math.random().toString(36).substring(2, 8).toUpperCase()
          }));
          break;

        case 'auth_request':
          // Simulate biometric auth request to mobile
          ws.send(JSON.stringify({
            type: 'auth_pending',
            message: 'Waiting for biometric confirmation'
          }));
          break;
      }
    } catch (error) {
      console.error('WebSocket error:', error);
    }
  });

  ws.on('close', () => {
    console.log(`Client disconnected: ${clientId}`);
    clients.delete(clientId);
  });

  // Send welcome message
  ws.send(JSON.stringify({
    type: 'connected',
    message: 'Connected to BioVault server'
  }));
});

server.listen(PORT, () => {
  console.log(`BioVault server running on http://localhost:${PORT}`);
  console.log(`WebSocket server running on ws://localhost:${PORT}`);
});
