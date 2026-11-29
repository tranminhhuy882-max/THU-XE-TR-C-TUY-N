import { ensureCarIllustrationAssets } from '../services/carIllustrationAssets.js';
try { console.log(JSON.stringify(await ensureCarIllustrationAssets())); }
catch (error) { console.error('Could not prepare illustrations:', error.name, error.code || ''); process.exitCode = 1; }
