// Cloudflare Workers Builds deploy command: npm run deploy:staging
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
const cli = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const run = (...args) => execFileSync(cli,['--no-install','wrangler',...args],{stdio:'inherit',env:{...process.env,CI:'true'}});
const list = () => JSON.parse(execFileSync(cli,['--no-install','wrangler','d1','list','--json'],{encoding:'utf8',env:{...process.env,CI:'true'}}));
const config=readFileSync('wrangler.toml','utf8');
if(!/^SITE_URL\s*=\s*""\s*$/m.test(config))throw Error('This command is for noindex staging only.');
const db=list().find(x=>x.name==='bataoji');
if(!db)throw Error('The existing bataoji D1 database was not found in the selected Cloudflare account.');
const id=db?.uuid??db?.id;
if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id||''))throw Error('D1 ID not resolved');
const existing=config.match(/^database_id\s*=\s*"([^"]+)"\s*$/m)?.[1];
if(existing&&existing!=='REPLACE_WITH_D1_DATABASE_ID'&&existing!==id)throw Error('Configured database differs from the account database.');
const patched=existing?config.replace(/^database_id\s*=\s*"[^"]+"\s*$/m,'database_id = "'+id+'"'):config.replace(/^database_name\s*=\s*"bataoji"\s*$/m,'database_name = "bataoji"\ndatabase_id = "'+id+'"');
writeFileSync('wrangler.toml',patched);
run('d1','migrations','apply','bataoji','--remote');
run('deploy','--keep-vars');
