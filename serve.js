/* Minimal static server for local preview:  node serve.js  */
const http = require('http'), fs = require('fs'), path = require('path');
const dir = __dirname, port = 8137;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

http.createServer((req, res) => {
  let f = decodeURIComponent(req.url.split('?')[0]);
  if (f === '/') f = '/index.html';
  const p = path.join(dir, path.normalize(f).replace(/^(\.\.[/\\])+/, ''));
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
    res.end(buf);
  });
}).listen(port, () => console.log('serving ' + dir + ' on http://localhost:' + port));
