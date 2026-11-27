// Publishes the site to Cloudflare from this computer. Two environments, two separate Workers:
//
//   npm run publish:test         build (open items allowed) -> arborview-site-test
//   npm run publish:production   production build (stops while OPEN-ITEMS.md has entries) -> arborview-site
//
// Add -- --dry-run to build and check without uploading.
import { spawnSync } from 'node:child_process';

const target = process.argv[2];
if (!['test', 'production'].includes(target)) {
  console.error('Usage: node scripts/publish.mjs test|production [--dry-run]');
  process.exit(1);
}
const dryRun = process.argv.includes('--dry-run');

const env = { ...process.env };
if (target === 'production') env.SITE_ENV = 'production';
else delete env.SITE_ENV;

// Commands here are fixed strings (no user input), so running them through the shell is safe
// and lets Windows find npm/npx.
function run(command) {
  const r = spawnSync(command, { stdio: 'inherit', env, shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

console.log(
  target === 'production'
    ? '\nProduction: building. Any open item stops the publish before anything is uploaded.\n'
    : '\nTest: building. Open items are listed but do not stop the publish.\n',
);
run('npm run build');
// The top level of wrangler.jsonc is the test environment; --env="" selects it explicitly.
run(`npx wrangler deploy ${target === 'production' ? '--env production' : '--env=""'}${dryRun ? ' --dry-run' : ''}`);
if (!dryRun) console.log(`\nPublished to ${target}. The address is the workers.dev link above${target === 'production' ? ' (and arborviewcapital.com once the domain is attached)' : ''}.\n`);
