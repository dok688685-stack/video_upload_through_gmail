'use strict';

require('dotenv').config();
const express    = require('express');
const { google } = require('googleapis');
const path       = require('path');

const app    = express();
const PORT   = process.env.PORT || 3000;
const FOLDER = process.env.GOOGLE_DRIVE_FOLDER_ID || '1Kp78N86XdJx2A0WdGdedahrTlkPppLU8';

// ── Service Account auth ──────────────────────────────────────────────────────
const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: process.env.GOOGLE_CLIENT_EMAIL,
    private_key:  (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  },
  scopes: ['https://www.googleapis.com/auth/drive.file'],
});

// ── Static files ──────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── GET /auth/status ──────────────────────────────────────────────────────────
app.get('/auth/status', (_req, res) => res.json({ authorized: true }));

// ── POST /upload-url — returns a Google Drive resumable upload URL ────────────
app.post('/upload-url', express.json(), async (req, res) => {
  const { name, mimeType, size } = req.body || {};
  if (!name || !mimeType || !size) {
    return res.status(400).json({ error: 'name, mimeType and size are required.' });
  }
  if (!mimeType.startsWith('video/')) {
    return res.status(400).json({ error: 'Only video files are accepted.' });
  }
  if (size > 2 * 1024 * 1024 * 1024) {
    return res.status(400).json({ error: 'File is too large. Maximum allowed size is 2 GB.' });
  }
  try {
    const safeName    = name.replace(/[^\w.\-\s()]/g, '_');
    const accessToken = await auth.getAccessToken();
    const initRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
      {
        method: 'POST',
        headers: {
          Authorization:            `Bearer ${accessToken}`,
          'Content-Type':           'application/json',
          'X-Upload-Content-Type':  mimeType,
          'X-Upload-Content-Length': String(size),
        },
        body: JSON.stringify({ name: safeName, parents: [FOLDER] }),
      }
    );
    if (!initRes.ok) {
      const txt = await initRes.text();
      console.error('[Drive Init Error]', txt);
      return res.status(500).json({ error: 'Could not initiate Drive upload.' });
    }
    const uploadUrl = initRes.headers.get('location');
    return res.json({ uploadUrl });
  } catch (err) {
    console.error('[Upload-URL Error]', err.message);
    return res.status(500).json({ error: 'Server error generating upload URL.' });
  }
});

// ── GET /health ───────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok', authorized: true }));

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🎬  Jill Clips is running on port ${PORT}`);
});


const app    = express();
const PORT   = process.env.PORT || 3000;
const FOLDER = process.env.GOOGLE_DRIVE_FOLDER_ID || '1Kp78N86XdJx2A0WdGdedahrTlkPppLU8';
const TOKEN_PATH = path.join(__dirname, 'token.json');

// Dynamic base URL — set APP_URL on Render to your service URL (e.g. https://jill-clips.onrender.com)
const APP_URL = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

// ── OAuth2 client ─────────────────────────────────────────────────────────────
const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  `${APP_URL}/auth/callback`,
);

// Load token: local file first, then GOOGLE_TOKEN_JSON env var (for Render)
function loadToken() {
  if (fs.existsSync(TOKEN_PATH)) {
    return JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'));
  }
  if (process.env.GOOGLE_TOKEN_JSON) {
    try { return JSON.parse(process.env.GOOGLE_TOKEN_JSON); } catch { return null; }
  }
  return null;
}

const savedToken = loadToken();
if (savedToken) oauth2Client.setCredentials(savedToken);

// Auto-save refreshed tokens
oauth2Client.on('tokens', (tokens) => {
  const merged = { ...(loadToken() || {}), ...tokens };
  try { fs.writeFileSync(TOKEN_PATH, JSON.stringify(merged)); } catch { /* read-only fs */ }
  oauth2Client.setCredentials(merged);
});

function isAuthorized() {
  const creds = oauth2Client.credentials;
  return !!(creds && (creds.access_token || creds.refresh_token));
}

// ── Static files ──────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── GET /auth  — start OAuth2 flow ───────────────────────────────────────────
app.get('/auth', (_req, res) => {
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/drive.file'],
    prompt: 'consent',
  });
  res.redirect(url);
});

// ── GET /auth/callback  — handle Google redirect ─────────────────────────────
app.get('/auth/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).send('Missing authorization code.');
  try {
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);
    try { fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens)); } catch { /* read-only fs */ }
    const tokenJson = JSON.stringify(tokens);
    const isRender  = !!process.env.RENDER;
    res.send(`<!DOCTYPE html><html><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <style>body{font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;background:#F5F3FF;margin:0}
      .box{background:#fff;border-radius:16px;padding:32px;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,.12);max-width:480px;width:90%}
      h2{color:#10B981;margin:0 0 8px}p{color:#6B7280;margin:0 0 12px}
      a{display:inline-block;background:linear-gradient(135deg,#7C3AED,#C026D3);color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700}
      .token-box{background:#F3F4F6;border-radius:8px;padding:12px;font-family:monospace;font-size:11px;word-break:break-all;text-align:left;margin:12px 0;max-height:120px;overflow:auto}
      .warn{background:#FEF3C7;border:1px solid #FCD34D;border-radius:8px;padding:12px;font-size:13px;color:#92400E;text-align:left;margin-bottom:16px}
      </style>
      </head><body><div class="box">
      <h2>✅ Authorization Successful!</h2>
      <p>Jill Clips is now connected to your Google Drive.</p>
      ${isRender ? `<div class="warn">⚠️ <strong>Render deployment detected.</strong><br>Copy the token below and paste it as the <code>GOOGLE_TOKEN_JSON</code> environment variable in your Render dashboard to persist auth across deploys.</div><div class="token-box">${tokenJson.replace(/</g,'&lt;')}</div>` : ''}
      <a href="/">Start Uploading</a>
      </div></body></html>`);
  } catch (err) {
    console.error('[Auth Error]', err.message);
    res.status(500).send('Authorization failed: ' + err.message);
  }
});

// ── GET /auth/status  — used by frontend to check if authorized ───────────────
app.get('/auth/status', (_req, res) => {
  res.json({ authorized: isAuthorized() });
});

// ── POST /upload-url — returns a Google Drive resumable upload URL ────────────
// The browser uploads the file directly to Google Drive using this URL,
// so Render's proxy never has to handle the file bytes (avoids 30s timeout).
app.post('/upload-url', express.json(), async (req, res) => {
  if (!isAuthorized()) {
    return res.status(401).json({ error: 'Not authorized. Visit /auth to connect Google Drive.' });
  }
  const { name, mimeType, size } = req.body || {};
  if (!name || !mimeType || !size) {
    return res.status(400).json({ error: 'name, mimeType and size are required.' });
  }
  if (!mimeType.startsWith('video/')) {
    return res.status(400).json({ error: 'Only video files are accepted.' });
  }
  if (size > 2 * 1024 * 1024 * 1024) {
    return res.status(400).json({ error: 'File is too large. Maximum allowed size is 2 GB.' });
  }
  try {
    const safeName = name.replace(/[^\w.\-\s()]/g, '_');
    const accessToken = (await oauth2Client.getAccessToken()).token;
    const initRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(size),
        },
        body: JSON.stringify({ name: safeName, parents: [FOLDER] }),
      }
    );
    if (!initRes.ok) {
      const txt = await initRes.text();
      console.error('[Drive Init Error]', txt);
      return res.status(500).json({ error: 'Could not initiate Drive upload.' });
    }
    const uploadUrl = initRes.headers.get('location');
    return res.json({ uploadUrl });
  } catch (err) {
    console.error('[Upload-URL Error]', err.message);
    return res.status(500).json({ error: 'Server error generating upload URL.' });
  }
});

// ── GET /health ───────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok', authorized: isAuthorized() }));

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🎬  Jill Clips is running at ${APP_URL}`);
  if (!isAuthorized()) {
    console.log(`⚠️   Not authorized yet! Visit ${APP_URL}/auth to connect Google Drive.`);
  } else {
    console.log(`✅  Google Drive authorized and ready.`);
  }
});
