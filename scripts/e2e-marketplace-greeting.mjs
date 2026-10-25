// Compila un arnés de BD real con transporte ficticio; nunca envía a WhatsApp.
import path from "node:path";
import { spawnSync } from "node:child_process";
import { build } from "esbuild";

const root = process.cwd();
const output = path.join(root, ".tmp-marketplace-greeting-e2e.mjs");
await build({ entryPoints: ["tests/fixtures/marketplace-greeting.mjs"], bundle: true,
  platform: "node", format: "esm", outfile: output, alias: { "@": path.join(root, "src") },
  banner: { js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);" },
  plugins: [{ name: "greeting-fixture", setup(builder) {
    builder.onResolve({filter:/^@\/server\/inbox\/send$/},()=>({path:"sender",namespace:"fixture"}));
    builder.onResolve({filter:/^whatsapp-web\.js$/},()=>({path:"whatsapp",namespace:"fixture"}));
    builder.onResolve({filter:/^\.\/worker$/},args=>args.importer.replaceAll("\\","/").endsWith("/marketplace-greeting/service.ts")
      ? {path:"wake",namespace:"fixture"} : undefined);
    builder.onLoad({filter:/.*/,namespace:"fixture"},args=>({resolveDir:root,loader:"js",contents:args.path==="wake"
      ? "export function wakeMarketplaceGreetingWorker(){}"
      : args.path==="whatsapp" ? "export class Client {constructor(){throw new Error('WhatsApp is disabled in this fixture')}};export class LocalAuth{};export class MessageMedia{};"
      : `import {randomUUID} from 'node:crypto';import {getSql} from '@/lib/db';
         export class SendError extends Error {constructor(code,message){super(message);this.code=code}}
         export async function sendText(input){
           const db=getSql();
           const [rows]=await db.query('select attempts from marketplace_greeting where organization_id=? and conversation_id=?',[input.organizationId,input.conversationId]);
           if(input.conversationId.endsWith('_offline') && rows[0].attempts===1)throw new SendError('not_connected','offline fixture');
           await db.query('insert into fixture_send_call(conversation_id,line_id,text) values(?,?,?)',[input.conversationId,input.expectedWhatsappWebAccountId,input.text]);
           const id='msg_'+randomUUID();
           await db.query('insert into message(id,organization_id,conversation_id,direction,type,text,status,origin,ai_generated) values(?,?,?,?,?,?,?,?,?)',[id,input.organizationId,input.conversationId,'out','text',input.text,'sent','template',input.aiGenerated]);
           if(input.conversationId.endsWith('_uncertain'))throw new SendError('whatsapp_web_error','uncertain fixture');
           return {messageId:id};
         }` }));
  } }],
});
if (process.argv.includes("--bundle-only")) {
  console.log(output);
} else {
  const result=spawnSync(process.execPath,[output],{env:process.env,stdio:"inherit"});
  process.exitCode=result.status??1;
}
