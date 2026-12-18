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

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url || '/', `http://127.0.0.1:${port}`).pathname;

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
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
