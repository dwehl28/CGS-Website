
const fs = require("node:fs");
const {spawnSync}=require("node:child_process");
const env={...process.env};
for(const file of [".env",".env.local",".env.development",".env.development.local",".env.production",".env.production.local"]){
  if(fs.existsSync(file))for(const key of Object.keys(require("node:util").parseEnv(fs.readFileSync(file,"utf8"))))env[key]="";
}
for(const key of Object.keys(env)) if(/SUPABASE|CGL_|SQUARE|RESEND|STRIPE|TOKEN|SECRET|VERCEL|_KEY$/.test(key))env[key]="";
Object.assign(env,{CGL_FIXTURE_PREVIEW:"1", NEXT_TELEMETRY_DISABLED:"1",NEXT_PUBLIC_CGL_REPORTS:process.argv.includes("--build")?"":"true"});
const args=process.argv.includes("--build")?["build"]:["dev","--hostname","127.0.0.1","--port","3217"];
const child=spawnSync(process.execPath,[require.resolve("next/dist/bin/next"),...args],{env,stdio:"inherit"});
if(child.error)throw child.error;
process.exitCode=child.status??1;
