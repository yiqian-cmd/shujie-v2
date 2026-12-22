// 临时本地 CONNECT 代理：把 github.com 指向当前网络可连通的 GitHub IP，便于 push。
import net from 'node:net';
const REDIRECT = process.env.GITHUB_IP || '140.82.112.4';
const PORT = Number(process.env.PROXY_PORT || 8899);
const server = net.createServer((client) => {
  let buf = Buffer.alloc(0);
  let connected = false;
  let upstream;
  const fail = () => { try { upstream?.destroy(); } catch {} try { client.destroy(); } catch {} };
  client.on('error', fail);
  client.on('data', (chunk) => {
    if (connected) return;
    buf = Buffer.concat([buf, chunk]);
    const idx = buf.indexOf('\r\n\r\n');
    if (idx === -1) return;
    const first = buf.subarray(0, idx).toString('utf8').split('\r\n')[0] || '';
    const m = first.match(/^CONNECT\s+([^\s:]+):(\d+)/i);
    if (!m) { client.end('HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\n\r\n'); return; }
    const host = m[1];
    const port = Number(m[2]) || 443;
    upstream = net.connect(port, host === 'github.com' ? REDIRECT : host, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      const rest = buf.subarray(idx + 4);
      if (rest.length) upstream.write(rest);
      connected = true;
      buf = Buffer.alloc(0);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on('error', fail);
  });
});
server.listen(PORT, '127.0.0.1', () => console.log(`proxy on 127.0.0.1:${PORT}`));
