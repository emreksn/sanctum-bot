const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
try { process.exit(Date.now() - fs.statSync(path.join(os.tmpdir(), 'sanctum-bot-health')).mtimeMs < 60000 ? 0 : 1); }
catch { process.exit(1); }
