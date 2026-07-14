import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const indexPath = resolve('docs/index.html');
if (!existsSync(indexPath)) {
  console.error('FAIL: docs/index.html was not produced by the build');
  process.exit(1);
}
const html = readFileSync(indexPath, 'utf8');
if (!html.includes('<div id="root">')) {
  console.error('FAIL: docs/index.html is missing the React root element');
  process.exit(1);
}
if (!html.match(/src="\.\/assets\/.*\.js"/)) {
  console.error('FAIL: docs/index.html does not reference a bundled JS asset with a relative path');
  process.exit(1);
}
console.log('OK: demo build present at docs/index.html');
