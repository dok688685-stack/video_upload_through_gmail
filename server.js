'use strict';

require('dotenv').config();
const express    = require('express');
const { google } = require('googleapis');
const path       = require('path');
const fs         = require('fs');

const app    = express();
const PORT   = process.env.PORT || 3000;
const FOLDER = process.env.GOOGLE_DRIVE_FOLDER_ID || '1Kp78N86XdJx2A0WdGdedahrTlkPppLU8';

// OAuth2 user auth (uses token.json)
const oAuth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  'urn:ietf:wg:oauth:2.0:oob'
);
oAuth2Client.setCredentials(JSON.parse(fs.readFileSync(path.join(__dirname, 'token.json'))));

async function getAccessToken() {
  const { token } = await oAuth2Client.getAccessToken();
  return token;
}

app.use(express.static(path.join(__dirname, 'public')));

app.get('/auth/status', (_req, res) => res.json({ authorized: true }));

app.post('/upload-url', express.json(), async (req, res) => {
  const { name, mimeType, size } = req.body || {};
  if (!name || !mimeType || !size)
    return res.status(400).json({ error: 'name, mimeType and size are required.' });
  if (!mimeType.startsWith('video/'))
    return res.status(400).json({ error: 'Only video files are accepted.' });
  if (size > 2 * 1024 * 1024 * 1024)
    return res.status(400).json({ error: 'File is too large. Maximum allowed size is 2 GB.' });
  try {
    const safeName    = name.replace(/[^\w.\-\s()]/g, '_');
    const accessToken = await getAccessToken();
    const origin      = req.headers.origin || `http://localhost:${PORT}`;
    const initRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
      {
        method: 'POST',
        headers: {
          Authorization:             `Bearer ${accessToken}`,
          'Content-Type':            'application/json',
          'X-Upload-Content-Type':   mimeType,
          'X-Upload-Content-Length': String(size),
          'Origin':                  origin,
        },
        body: JSON.stringify({ name: safeName, parents: [FOLDER] }),
      }
    );
    if (!initRes.ok) {
      console.error('[Drive Init Error]', await initRes.text());
      return res.status(500).json({ error: 'Could not initiate Drive upload.' });
    }
    return res.json({ uploadUrl: initRes.headers.get('location') });
  } catch (err) {
    console.error('[Upload-URL Error]', err.message);
    return res.status(500).json({ error: 'Server error generating upload URL.' });
  }
});

app.get('/health', (_req, res) => res.json({ status: 'ok', authorized: true }));

app.listen(PORT, () => console.log(`Jill Clips running at http://localhost:${PORT}`));
