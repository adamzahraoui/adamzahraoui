import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.PORT ?? 4173);
const directory = new URL('./', import.meta.url);

const styles = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #0b1220;
    color: #f0f6fc;
    font: 16px/1.5 system-ui, sans-serif;
  }
  header { padding: 24px clamp(18px, 4vw, 48px); }
  h1 { font-size: 22px; margin: 0; }
  main {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 860px), 1fr));
    gap: 16px;
    padding: 0 16px 16px;
  }
  section { border-radius: 12px; padding: 16px; min-width: 0; }
  .dark { background: #0d1117; color: #f0f6fc; color-scheme: dark; }
  .light { background: #fff; color: #1f2328; color-scheme: light; }
  h2 { max-width: 842px; margin: 0 auto 12px; font-size: 14px; }
  article { max-width: 842px; margin: auto; }
  p { margin: 0 0 12px; }
  img { max-width: 100%; height: auto; vertical-align: middle; }
  a { display: inline; }
`;

function preview(readme) {
  function panel(theme) {
    const markup = readme.replace(/<source\b[^>]*>/g, '')
      .replace(/-dark\.svg/g, `-${theme}.svg`);
    return `<section class="${theme}"><h2>${theme === 'dark' ? 'Dark' : 'Light'} theme</h2><article>${markup}</article></section>`;
  }
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Neon profile preview</title>
<style>${styles}</style>
<header><h1>Neon profile preview</h1></header>
<main>${panel('dark')}${panel('light')}</main>
</html>`;
}

createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/') {
      const readme = await readFile(new URL('../README.md', directory), 'utf8');
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(preview(readme));
    } else if (/^\/profile\/cards\/[a-z0-9-]+\.svg$/.test(pathname)) {
      const svg = await readFile(new URL(pathname.slice('/profile/'.length), directory));
      response.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      response.end(svg);
    } else {
      response.writeHead(404).end('Not found');
    }
  } catch (error) {
    if (error.code === 'ENOENT') {
      response.writeHead(404).end('Generated file missing. Run npm run render.');
    } else {
      console.error(error);
      response.writeHead(500).end('Preview error');
    }
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Preview at http://localhost:${port}/`);
});
