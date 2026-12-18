import http from 'node:http';

const SAMPLE_WORDS = [
  'alpha',
  'bravo',
  'charlie',
  'delta',
  'echo',
  'foxtrot',
  'golf',
  'hotel',
  'india',
  'juliet',
  'kilo',
  'lima',
  'mike',
  'november',
  'oscar',
  'papa',
  'quebec',
  'romeo',
  'sierra',
  'tango',
];

const port = Number(process.env.MOCK_SUPABASE_PORT || 54321);

const MOCK_E2E_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e@example.test',
  app_metadata: {},
  user_metadata: { username: 'e2e_tester' },
  created_at: '2026-01-01T00:00:00.000Z',
};

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url || '/', `http://127.0.0.1:${port}`).pathname;

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === '/auth/v1/user') {
    const authHeader = req.headers.authorization || '';
    if (authHeader === 'Bearer mock-e2e-token') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(MOCK_E2E_USER));
      return;
    }
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'Auth session missing!' }));
    return;
  }

  if (pathname === '/rest/v1/word_pool') {
    const body = JSON.stringify(SAMPLE_WORDS.map((word) => ({ word })));
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Range': `0-${SAMPLE_WORDS.length - 1}/${SAMPLE_WORDS.length}`,
    });
    res.end(body);
    return;
  }

  if (pathname.startsWith('/rest/v1/')) {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Range': '*/0',
    });
    res.end('[]');
    return;
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end('{}');
});

server.listen(port, '127.0.0.1');
