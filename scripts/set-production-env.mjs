import { spawn } from 'node:child_process';

// Run only after `vercel link`. Values travel over stdin, never command-line args.
process.loadEnvFile('.env');
const key = process.env.GEMINI_API_KEY?.trim();
if (!key) throw new Error('Add GEMINI_API_KEY to your local .env first.');
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
async function setVariable(name, value, secret) {
  const args = ['--yes','vercel@latest','env','add',name,'--environment','production','--yes','--force',secret ? '--sensitive' : '--no-sensitive'];
  const child = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', args, { shell: process.platform === 'win32', stdio:['pipe','pipe','pipe'] });
  let output = '';
  child.stdout.on('data',chunk=>{output+=chunk;}); child.stderr.on('data',chunk=>{output+=chunk;});
  child.stdin.on('error',()=>{}); child.stdin.end(value);
  const code = await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve);});
  process.stdout.write(output.replaceAll(key,'[redacted]'));
  if (code !== 0) throw new Error(`Could not set ${name}.`);
}
await setVariable('GEMINI_API_KEY',key,true);
await setVariable('GEMINI_MODEL',model,false);
console.log('Production Gemini configuration uploaded. Deploy to apply it.');
