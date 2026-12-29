// First import of every test that reads the server's code: nobody is asked anything, and what it writes goes to a folder of its own.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.PRISM_OFFLINE = '1';
process.env.PRISM_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-test-'));
process.on('exit', () => fs.rmSync(process.env.PRISM_DATA, { recursive: true, force: true }));
