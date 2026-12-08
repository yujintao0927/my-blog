// Real Next production runtime + ephemeral local compressed upstream. No business data.
// Run after npm run build: node tests/proxy-runtime.mjs
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {gzipSync, brotliCompressSync} from 'node:zlib';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const appDirectory = fileURLToPath(new URL('../', import.meta.url));
const payload = JSON.stringify({data: {text: '运行时压缩响应回归。'.repeat(200)}});
const upstream = createServer((request, response) => {
  const encoding = request.url?.includes('encoding=br') ? 'br' : 'gzip';
  const bytes = encoding === 'br' ? brotliCompressSync(Buffer.from(payload)) : gzipSync(Buffer.from(payload));
  response.writeHead(200, {'Content-Type': 'application/json', 'Content-Encoding': encoding, 'Content-Length': bytes.length});
  response.end(request.method === 'HEAD' ? undefined : bytes);
});
let next;
let output = '';
try {
  upstream.listen(0, '127.0.0.1'); await once(upstream, 'listening');
  const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const environment = {...process.env, API_ORIGIN: `http://127.0.0.1:${upstream.address().port}`, SITE_ORIGIN: origin, NEXT_TELEMETRY_DISABLED: '1'};
  delete environment.TRUSTED_CLIENT_IP_HEADER;
  next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {cwd: appDirectory, env: environment, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
  for (const stream of [next.stdout, next.stderr]) stream.on('data', chunk => {output = (output + chunk).slice(-8000);});
  const endpoint = `${origin}/api/v1/runtime-fixture`;
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (next.exitCode !== null) throw new Error(`Next exited before readiness: ${output}`);
    try {const response = await fetch(endpoint, {signal: AbortSignal.timeout(500)}); await response.arrayBuffer(); if (response.ok) {ready = true; break;}} catch {}
    await delay(250);
  }
  assert.ok(ready, `Next readiness timed out: ${output}`);
  for (const encoding of ['gzip', 'br']) {
    const response = await fetch(`${endpoint}?encoding=${encoding}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-length'), null);
    // Next may legitimately compress its own outgoing stream. Verify decoded integrity,
    // rather than forbidding an encoding added by the actual framework runtime.
    assert.equal(await response.text(), payload);
    const head = await fetch(`${endpoint}?encoding=${encoding}`, {method: 'HEAD'});
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), null);
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    console.log(`PASS real Next ${encoding}: GET ${Buffer.byteLength(payload)} decoded bytes, no stale content-length; HEAD empty without content-length`);
  }
  for (const headers of [{}, {Origin: 'https://evil.example'}]) {
    assert.equal((await fetch(endpoint, {method: 'POST', headers})).status, 403);
  }
  console.log('PASS real Next missing/evil Origin POST: 403');
} finally {
  if (next && next.exitCode === null) {next.kill(); await once(next, 'exit');}
  upstream.closeAllConnections(); await new Promise(resolve => upstream.close(resolve));
}
