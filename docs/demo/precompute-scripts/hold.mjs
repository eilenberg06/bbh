// Writes the server's env to a file and waits until a stop file appears.
import { writeFileSync, existsSync, rmSync } from 'node:fs';
const D = process.env.DEMO;
rmSync(`${D}/stop`, { force: true });
const keys = ['BASE_URL', 'BRAND_URL', 'AUTH_COOKIE', 'DATA_DIR', 'SERVER_URL', 'SERVER_PID'];
writeFileSync(`${D}/server.env`, keys.map((k) => `export ${k}='${process.env[k]}'`).join('\n') + '\n');
console.log('server up', process.env.BASE_URL);
while (!existsSync(`${D}/stop`)) await new Promise((r) => setTimeout(r, 1000));
rmSync(`${D}/server.env`, { force: true });
