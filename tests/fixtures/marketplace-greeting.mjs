import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { getSql } from "@/lib/db";
import { enqueueGreetingForLiveDuplicate, enqueueMarketplaceGreeting } from "@/server/marketplace-greeting/service";
import { runMarketplaceGreetings } from "@/server/marketplace-greeting/worker";
import { ingestInboundMessage, ingestManualOutboundMessage } from "@/server/inbox/ingest";

const url=new URL(process.env.DATABASE_URL??"http://invalid");
assert.equal(url.pathname,"/strbx_greeting_test","Este arnés solo escribe en la base desechable strbx_greeting_test");
Object.assign(process.env,{APP_BASE_URL:"http://localhost:3000",BETTER_AUTH_SECRET:"greeting-fixture-secret-only",
  ENCRYPTION_KEY:Buffer.alloc(32).toString("base64"),META_WEBHOOK_VERIFY_TOKEN:"greeting-fixture-verify",
  WHATSAPP_TRANSPORT:"web",MARKETPLACE_GREETING:"on",AGENT_AUTO_REPLY_ALLOWLIST:"573247700307",BOT_API_KEY:"",BRAIN_DISPATCH_URL:""});
const db=getSql();
const org="org_greeting_fixture";
const text="Hola. ¿Sigue estando disponible?\nhttps://www.facebook.com/marketplace/item/123/";
const greeting="Hola\n¿En que plataforma tienes interés?";
const params=suffix=>({organizationId:org,conversationId:`cv_greeting_${suffix}`,messageId:`msg_initial_${suffix}`,type:"text",text});

async function chat(suffix,{group=false,age=0,initial=true}={}){
  const p=params(suffix);
  await db.query("insert into contact(id,organization_id,name,wa_identity,phone,is_group) values(?,?,?,?,?,?)",[`ct_greeting_${suffix}`,org,`Ficticio ${suffix}`,`fake_${suffix}@lid`,"573000000001",group]);
  await db.query("insert into conversation(id,organization_id,contact_id,whatsapp_web_account_id) values(?,?,?,?)",[p.conversationId,org,`ct_greeting_${suffix}`,"wa_greeting_original"]);
  if(initial)await db.query("insert into message(id,organization_id,conversation_id,wa_message_id,direction,type,text,wa_timestamp) values(?,?,?,?,'in','text',?,?)",[p.messageId,org,p.conversationId,`web:fixture:${suffix}`,text,new Date(Date.now()-age)]);
  return p;
}
async function due(){await db.query("update marketplace_greeting set next_attempt_at=? where organization_id=? and status='pending'",[new Date(Date.now()-1_000),org]);}
async function job(p){const [rows]=await db.query("select * from marketplace_greeting where organization_id=? and conversation_id=?",[org,p.conversationId]);return rows[0];}
async function calls(p){const [rows]=await db.query("select * from fixture_send_call where conversation_id=?",[p.conversationId]);return rows;}
async function workerProcess(){
  await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[fileURLToPath(import.meta.url),"--worker-once"],{env:process.env,stdio:["ignore","pipe","pipe"]});
    let errors="";child.stderr.on("data",chunk=>errors+=chunk);
    child.on("error",reject);child.on("exit",code=>code===0?resolve():reject(new Error(`worker fixture: ${errors}`)));
  });
}

try {
  if(process.argv.includes("--worker-once")) {
    await runMarketplaceGreetings();
  } else {
    await db.query("delete from organization where id in (?,?)",[org,"org_greeting_other"]);
    await db.query("create table if not exists fixture_send_call(id int primary key auto_increment,conversation_id varchar(191),line_id varchar(191),text mediumtext)");
    await db.query("delete from fixture_send_call where conversation_id like 'cv_greeting_%'");
    await db.query("insert into organization(id,name,slug) values(?,?,?),(?,?,?)",[org,"Ficticio","greeting-fixture","org_greeting_other","Otro ficticio","greeting-other"]);
    await db.query("insert into agent_profile(id,organization_id,name,enabled,role) values('agp_greeting_fixture',?,'Ficticio',false,'calificador')",[org]);
    await db.query("insert into quick_reply(id,organization_id,shortcut,body) values('qr_greeting_fixture',?,'saludo',?)",[org,greeting]);
    await db.query("insert into whatsapp_web_account(id,organization_id,label) values('wa_greeting_original',?,'Original'),('wa_greeting_other',?,'Otra')",[org,org]);
    await db.query("insert into pipeline_stage(id,organization_id,name,position,kind) values('stage_greeting_fixture',?,'Nuevo',0,'open')",[org]);

    const race=await chat("race",{initial:false});
    const incoming={organizationId:org,identity:{identity:"fake_race@lid",profileName:"Ficticio race",phone:null,waUserId:null,channel:"whatsapp"},
      whatsappWebAccountId:"wa_greeting_original",waMessageId:"web:fixture:race",type:"text",text,timestamp:String(Math.floor(Date.now()/1000))};
    await Promise.all(Array.from({length:12},()=>ingestInboundMessage(incoming)));
    const [count]=await db.query("select count(*) as n from marketplace_greeting where organization_id=? and conversation_id=?",[org,race.conversationId]);
    assert.equal(count[0].n,1,"Duplicar ingesta no crea más intenciones");
    await due();
    await Promise.all([workerProcess(),workerProcess()]);
    assert.equal((await calls(race)).length,1,"Dos procesos compiten por el mismo claim y solo uno envía");
    assert.equal((await calls(race))[0].line_id,"wa_greeting_original");
    assert.equal((await calls(race))[0].text,greeting);
    assert.equal((await job(race)).status,"sent");
    const [automatic]=await db.query("select ai_generated,origin from message where organization_id=? and id=?",[org,(await job(race)).outgoing_message_id]);
    assert.equal(automatic[0].ai_generated,1);assert.equal(automatic[0].origin,"template");

    const echo=await chat("echo");
    await db.query("insert into message(id,organization_id,conversation_id,wa_message_id,direction,type,text) values('msg_echo_fixture',?,?,?,'out','text',?)",[org,echo.conversationId,"web:fixture:echo-manual",text]);
    await ingestManualOutboundMessage({...incoming,identity:{...incoming.identity,identity:"fake_echo@lid",profileName:"Ficticio echo"},waMessageId:"web:fixture:echo-manual"});
    assert.equal(await job(echo),undefined,"Un echo saliente repetido no encola saludos");

    const paused=await chat("paused");await enqueueMarketplaceGreeting(paused);
    await db.query("update conversation set ai_enabled=false where organization_id=? and id=?",[org,paused.conversationId]);
    await due();await runMarketplaceGreetings();assert.equal((await calls(paused)).length,0);assert.equal((await job(paused)).status,"skipped");

    const human=await chat("human");await enqueueMarketplaceGreeting(human);
    await db.query("insert into message(id,organization_id,conversation_id,direction,type,text) values('msg_manual_fixture',?,?,'out','text','Respuesta manual')",[org,human.conversationId]);
    await due();await runMarketplaceGreetings();assert.equal((await calls(human)).length,0);assert.equal((await job(human)).status,"skipped");

    const changed=await chat("changed");await enqueueMarketplaceGreeting(changed);
    await db.query("update conversation set whatsapp_web_account_id='wa_greeting_other' where organization_id=? and id=?",[org,changed.conversationId]);
    await due();await runMarketplaceGreetings();assert.equal((await calls(changed)).length,0);assert.equal((await job(changed)).status,"needs_review");

    const restart=await chat("restart");await enqueueMarketplaceGreeting(restart);
    await db.query("update marketplace_greeting set status='sending',lease_until=? where organization_id=? and conversation_id=?",[new Date(Date.now()-1_000),org,restart.conversationId]);
    await runMarketplaceGreetings();assert.equal((await job(restart)).status,"needs_review");assert.equal((await calls(restart)).length,0);

    const uncertain=await chat("uncertain");await enqueueMarketplaceGreeting(uncertain);await due();await runMarketplaceGreetings();
    assert.equal((await job(uncertain)).status,"needs_review");assert.equal((await calls(uncertain)).length,1);
    await runMarketplaceGreetings();assert.equal((await calls(uncertain)).length,1,"No repite entregas inciertas");

    const offline=await chat("offline");await enqueueMarketplaceGreeting(offline);await due();await runMarketplaceGreetings();
    assert.equal((await job(offline)).status,"pending");assert.equal((await calls(offline)).length,0);
    await due();await runMarketplaceGreetings();assert.equal((await job(offline)).status,"sent");assert.equal((await calls(offline)).length,1);

    const updated=await chat("updated");await enqueueMarketplaceGreeting(updated);
    await db.query("update agent_profile set greeting='Saludo actualizado' where organization_id=?",[org]);
    await due();await runMarketplaceGreetings();assert.equal((await calls(updated))[0].text,"Saludo actualizado");

    const historical=await chat("historical");
    assert.equal(await enqueueMarketplaceGreeting({...historical,historicalSync:true}),false);
    assert.equal(await job(historical),undefined);
    assert.equal(await enqueueGreetingForLiveDuplicate({...historical,waMessageId:"web:fixture:historical"}),true);
    await due();await runMarketplaceGreetings();assert.equal((await calls(historical)).length,1);
    assert.equal(await enqueueMarketplaceGreeting(await chat("old",{age:16*60_000})),false);
    assert.equal(await enqueueMarketplaceGreeting(await chat("group",{group:true})),false);
    const isolated=await chat("isolated");assert.equal(await enqueueMarketplaceGreeting({...isolated,organizationId:"org_greeting_other"}),false);
    assert.equal(await job(isolated),undefined);
    console.log(JSON.stringify({ok:true,duplicateIngresses:12,competingWorkerProcesses:2,sendsForRace:1,
      brainConfigured:false,configuredQuickReply:true,originalLine:true,humanTakeover:true,pausedChat:true,
      restartNotResent:true,uncertainNotResent:true,offlineRetry:true,updatedTemplate:true,historicalSkipped:true,liveEventAfterHistory:true,groupsSkipped:true,tenantIsolation:true}));
  }
} finally { await db.end(); }
