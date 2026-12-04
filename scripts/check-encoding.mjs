import fs from 'node:fs';
import { execSync } from 'node:child_process';

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.ico',
  '.woff',
  '.woff2',
  '.pdf',
  '.zip',
]);

const args = new Set(process.argv.slice(2));
const stagedOnly = args.has('--staged');

const gitCommand = stagedOnly ? 'git diff --cached --name-only --diff-filter=ACMR' : 'git ls-files';

const output = execSync(gitCommand, { encoding: 'utf8' }).trim();
const files = output ? output.split(/\r?\n/).filter(Boolean) : [];

const decoder = new TextDecoder('utf-8', { fatal: true });
const failures = [];

for (const filePath of files) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    continue;
  }

  const lower = filePath.toLowerCase();
  if ([...BINARY_EXTENSIONS].some((ext) => lower.endsWith(ext))) {
    continue;
  }

  const buffer = fs.readFileSync(filePath);
  const reasons = [];

  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    reasons.push('contains UTF-8 BOM');
  }

  try {
    decoder.decode(buffer);
  } catch {
    reasons.push('not valid UTF-8');
  }

  if (buffer.includes(0x0d)) {
    reasons.push('contains CR/CRLF line endings (expected LF)');
  }

  if (reasons.length > 0) {
    failures.push(`${filePath}: ${reasons.join(', ')}`);
  }
}

if (failures.length > 0) {
  console.error('Encoding / line-ending check failed:');
  for (const failure of failures) {
    console.error(`  - ${failure}`);
  }
  process.exit(1);
}

console.log(
  `Encoding & LF check passed (${files.length} ${stagedOnly ? 'staged ' : ''}files verified).`,
);
