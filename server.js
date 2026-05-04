const express = require('express');
const path    = require('path');
const https   = require('https');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname), {
  setHeaders: (res, filePath) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
  }
}));

// ── AI PROXY — keeps API key on server ────────────────────────
app.post('/api/ask', (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set. Add it in Render → Environment Variables.' });
  }
  const { system, question } = req.body;
  if (!system || !question) return res.status(400).json({ error: 'Missing system or question.' });

  const payload = JSON.stringify({
    model: 'claude-sonnet-4-20250514', max_tokens: 400,
    system, messages: [{ role: 'user', content: question }]
  });
  const opts = {
    hostname: 'api.anthropic.com', path: '/v1/messages', method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    }
  };
  const apiReq = https.request(opts, apiRes => {
    let data = '';
    apiRes.on('data', c => data += c);
    apiRes.on('end', () => {
      try {
        const p = JSON.parse(data);
        if (apiRes.statusCode !== 200) return res.status(apiRes.statusCode).json({ error: p.error?.message || 'API error.' });
        const answer = p.content?.filter(c => c.type === 'text').map(c => c.text).join('') || 'No response.';
        res.json({ answer });
      } catch (e) { res.status(500).json({ error: 'Failed to parse API response.' }); }
    });
  });
  apiReq.on('error', e => res.status(502).json({ error: 'Could not reach Anthropic: ' + e.message }));
  apiReq.write(payload);
  apiReq.end();
});

app.get('/health', (req, res) => res.json({
  status: 'ok',
  ai: process.env.ANTHROPIC_API_KEY ? 'configured ✓' : '⚠️ ANTHROPIC_API_KEY not set'
}));

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Showpad Value Tool running on port ${PORT}`);
  console.log(`🤖 AI: ${process.env.ANTHROPIC_API_KEY ? 'API key found ✓' : '⚠️  ANTHROPIC_API_KEY not set'}`);
});
