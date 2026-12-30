const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
function compile(file, mocks) {
  const filename=path.resolve(__dirname,'..',file), loaded=new Module(filename,module);
  loaded.filename=filename; loaded.paths=module.paths;
  loaded.require=name=>Object.hasOwn(mocks,name)?mocks[name]:module.require(name);
  loaded._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
  return loaded.exports;
}
class BillingError extends Error { constructor(message,status=503){super(message);this.status=status;} }
const memberId='11111111-1111-4111-8111-111111111111';
const checkoutId='22222222-2222-4222-8222-222222222222';
const termsVersion='cgl-membership-terms-2026-11-20-recurring-v1';
function harness(options={}) {
  const calls={rpc:[],checkout:[],retire:[],lookup:[],sync:[],receipt:[],worker:[],after:[],audit:[]};
  const platform={
    verifyCglOrigin(request){if(request.headers.get('origin')&&request.headers.get('origin')!=='https://example.test')throw new BillingError('Wrong origin',403);},
    async getCglMemberIdentity(request){if(request.headers.get('authorization')!=='Bearer member')throw new BillingError('Sign in',401);return{id:memberId,memberId:options.noProfile?undefined:memberId,emailConfirmed:!options.unconfirmed,email:'own@example.invalid'};},
    cglApiFailure(error){return Response.json({error:error.message},{status:error.status??500});},
  };
  const square={
    CglSquareError:BillingError,
    async auditCglSquareCatalogMappings(plans){
      calls.audit.push(plans);
      if(options.auditError)throw new BillingError('private provider error');
      return {environment:'production',timezone:'Australia/Brisbane',merchantId:'private',mappings:plans};
    },
    getCglSquareReadiness:()=>({ready:options.ready!==false,configured:true,environment:options.environment??'sandbox',oneOffActionsEnabled:options.ready!==false,subscriptionActionsEnabled:options.subscriptionActionsEnabled===true}),
    getCglSquareOperationalReadiness:async()=>({ready:options.ready!==false,configured:true,environment:options.environment??'sandbox',oneOffActionsEnabled:options.ready!==false,subscriptionActionsEnabled:options.subscriptionActionsEnabled===true}),
    async createCglSquareCheckout(...args){calls.checkout.push(args);return'https://sandbox.square.link/test';},
    async retireStaleCglSquareCheckout(...args){calls.retire.push(args);return{state:'cancelled'};},
    async syncCglSquareMember(...args){calls.sync.push(args);return{status:'pending',checkouts:[{id:args[1],state:'pending'}]};},
    async receiveCglSquareWebhook(...args){calls.receipt.push(args);if(options.badSignature)throw new BillingError('Invalid signature',401);return options.testEvent?{eventId:'test-event',event_id:'test-event',test:true}:{eventId:'event',queued:true};},
    async processQueuedCglSquareEvents(...args){calls.worker.push(args);return{processed:0};},
  };
  const mocks={
    '@/lib/cgl-public-load':compile('lib/cgl-public-load.ts',{}),
    '@/lib/cgl-platform':platform,'@/lib/cgl-square':square,'@/lib/cgl-terms':{CGL_MEMBERSHIP_TERMS_VERSION:termsVersion},
    '@/lib/supabase-admin':{getSupabaseAdmin:()=>({
      async rpc(...args){
        calls.rpc.push(args);
        if(options.rpcFailure)return{error:{message:'Changed price'}};
        if(options.rpcResults?.length)return options.rpcResults.shift();
        return{data:options.intent??{id:checkoutId,member_id:memberId,amount_cents:2995,recurring:true,environment:options.environment??'sandbox',terms_snapshot:{terms_version:termsVersion}}};
      },
      from(table){
        const filters=[];
        const builder={
          select(){return builder;},
          eq(key,value){filters.push([key,value]);return builder;},
          async in(key,values){
            calls.lookup.push({table,filters,key,values});
            return options.catalogue?.[table]??{data:[],error:null};
          },
          async maybeSingle(){
            calls.lookup.push({table,filters});
            const saved=options.savedIntent??null;
            return {data:saved&&filters.every(([key,value])=>saved[key]===value)?saved:null,error:options.lookupError??null};
          },
        };
        return builder;
      },
    })},
    'next/server':{after(fn){calls.after.push(fn);}},
  };
  return{calls,checkout:compile('app/api/cgl/checkout/route.ts',mocks),guest:compile('app/api/cgl/guest-checkout/route.ts',mocks),sync:compile('app/api/cgl/billing/sync/route.ts',mocks),webhook:compile('app/api/cgl/square-webhook/route.ts',mocks),recovery:compile('app/api/cgl/billing/reconcile/route.ts',mocks)};
}
function post(pathname,body,headers={}){return new Request('https://example.test'+pathname,{method:'POST',headers:{authorization:'Bearer member','content-type':'application/json',...headers},body:JSON.stringify(body)});}
const purchase={planCode:'monthly',requestKey:checkoutId,termsAccepted:true,termsVersion,acceptedAmountCents:2995};
test('production quotes share a read-only Square verification until the price or mapping changes',async()=>{
  const plan={code:'monthly',active:true,price_cents:2995,auto_renew:true,config:{square_environment:'production',square_plan_variation_id:'private'}};
  const h=harness({environment:'production',subscriptionActionsEnabled:true,savedIntent:plan});
  const get=()=>h.checkout.GET(new Request('https://example.test/api/cgl/checkout?planCode=monthly'));
  const responses=await Promise.all([get(),get()]);
  for(const response of responses){
    assert.equal(response.status,200);
    const quote=await response.json();
    assert.equal(quote.providerVerified,true);
    assert.equal(quote.billingTimezone,'Australia/Brisbane');
    assert.doesNotMatch(JSON.stringify(quote),/private/);
  }
  assert.deepEqual(h.calls.audit,[[{code:'monthly',amountCents:2995,variationId:'private'}]]);
  plan.price_cents=3100;
  await get();
  assert.equal(h.calls.audit[1][0].amountCents,3100);
  plan.config.square_environment='sandbox';
  assert.equal((await get()).status,503);
  assert.equal(h.calls.checkout.length,0);
  assert.equal(h.calls.rpc.length,0);
});
test('one-off quotes verify the live location without a subscription; provider failures are not public',async()=>{
  const plan={code:'casual_season',active:true,price_cents:10000,auto_renew:false};
  const request=new Request('https://example.test/api/cgl/checkout?planCode=casual_season');
  for(const auditError of [true,false]){
    const h=harness({environment:'production',savedIntent:plan,auditError});
    const result=await h.checkout.GET(request);
    assert.equal(result.status,auditError?503:200);
    assert.doesNotMatch(await result.text(),/private/);
    assert.deepEqual(h.calls.audit,[[]]);
    assert.equal(h.calls.checkout.length,0);
  }
  const off=harness({environment:'production',savedIntent:plan,ready:false});
  assert.equal((await (await off.checkout.GET(request)).json()).providerVerified,false);
  assert.equal(off.calls.audit.length,0);
});
test('guest membership list requests all five active plans and only exposes open seasons',async()=>{
  const codes=['annual','monthly','weekly','casual_registration','casual_season'];
  const config={regulation:'hidden-gems-2027-v1',schedule_approved:true,entry_opens_at:'2020-01-01T00:00:00Z'};
  const h=harness({catalogue:{
    cgl_plans:{data:codes.map(code=>({code}))},
    cgl_seasons:{data:[
      {id:'open',name:'Season 1',config},
      {id:'not-approved',config:{...config,schedule_approved:false}},
      {id:'future',config:{...config,entry_opens_at:'2099-01-01T00:00:00Z'}},
      {id:'expired',config,ends_at:'2021-01-01T00:00:00Z'},
    ]},
  }});
  const [res,other]=await Promise.all([h.guest.GET(),h.guest.GET()]);
  assert.equal(h.calls.lookup.length,2);
  assert.equal(other.status,200);
  assert.match(res.headers.get('vercel-cdn-cache-control'),/s-maxage=30/);
  assert.equal(res.status,200);
  const body=await res.json();
  assert.deepEqual(body.plans.map(p=>p.code),codes);
  assert.deepEqual(body.seasons,[{id:'open',name:'Season 1'}]);
  assert.deepEqual(h.calls.lookup[0],{table:'cgl_plans',filters:[['active',true]],key:'code',values:codes});
  assert.deepEqual(h.calls.lookup[1].values,['registration','published','active']);
  assert.equal(h.calls.checkout.length,0);
});
test('a failed season query leaves ordinary plans available; pricing errors are not missing plans',async()=>{
  const error={message:'private database error'};
  const h=harness({catalogue:{cgl_plans:{data:[{code:'annual'}]},cgl_seasons:{error}}});
  const partial=await h.guest.GET();
  assert.equal(partial.headers.get('cache-control'),'no-store');
  const body=await partial.json();
  assert.equal(body.seasonError,true);
  assert.deepEqual(body.seasons,[]);
  assert.deepEqual(body.plans,[{code:'annual'}]);
  const down=harness({catalogue:{cgl_plans:{error}},lookupError:error});
  const request=new Request('https://example.test/api/cgl/checkout?planCode=annual');
  for(const response of [await down.guest.GET(),await down.checkout.GET(request)]){
    assert.equal(response.status,503);
    assert.doesNotMatch(await response.text(),/private database error/);
  }
  assert.equal((await h.checkout.GET(request)).status,404);
});
test('legacy guest purchase and unconfirmed accounts never open Square',async()=>{
  const h=harness({environment:'production'});
  const response=await h.guest.POST(post('/api/cgl/guest-checkout',{...purchase,email:'guest@example.test',sgtUsername:'Example'}));
  assert.equal(response.status,401);
  assert.equal(h.calls.rpc.length+h.calls.checkout.length,0);
  for(const [options,status] of [[{unconfirmed:true},403],[{noProfile:true},409]]) {
    const account=harness(options);
    for(const body of [purchase,{action:'resume',checkoutId}]){
      assert.equal((await account.checkout.POST(post('/api/cgl/checkout',body))).status,status);
      assert.equal(account.calls.rpc.length+account.calls.checkout.length,0);
    }
  }
});
test('all five member checkout requests work without any SGT identity or player lookup',async()=>{
  for(const [planCode,acceptedAmountCents] of Object.entries({annual:24900,monthly:2995,weekly:895,casual_registration:2900,casual_season:10000})){
    const h=harness({environment:'production',subscriptionActionsEnabled:true,intent:{id:checkoutId,member_id:memberId,
      amount_cents:acceptedAmountCents,plan_code:planCode,recurring:!planCode.startsWith('casual'),environment:'production',terms_snapshot:{terms_version:termsVersion}}});
    const result=await h.checkout.POST(post('/api/cgl/checkout',{...purchase,acceptedAmountCents,planCode,
      ...(planCode==='casual_season'?{seasonId:'33333333-3333-4333-8333-333333333333'}:{})}));
    assert.equal(result.status,200);
    assert.equal(h.calls.checkout.length,1);
    assert.deepEqual(h.calls.lookup,[]);
    assert.equal(h.calls.rpc[0][1].p_member_id,memberId);
  }
});
test('checkout rejects unauthenticated, cross-origin and client-account overrides before provider or database changes',async()=>{
  for(const [body,headers,status] of [[purchase,{authorization:'Bearer legacy-admin'},401],[purchase,{origin:'https://other.test'},403],[{...purchase,memberId:'other'}, {},400]]){
    const h=harness(); assert.equal((await h.checkout.POST(post('/api/cgl/checkout',body,headers))).status,status);
    assert.equal(h.calls.rpc.length,0);assert.equal(h.calls.checkout.length,0);
  }
});
test('only a confirmed owner can reuse a claimed guest link, without extending its expiry',async()=>{
  const {createHash,createHmac}=require('node:crypto');
  const saved=process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    process.env.SUPABASE_SERVICE_ROLE_KEY='fixture-key';
    const key=createHmac('sha256','fixture-key').update('cgl-guest-access:v1:'+checkoutId).digest('base64url');
    const intent={id:checkoutId,member_id:memberId,environment:'production',state:'pending',checkout_channel:'guest',
      terms_snapshot:{terms_version:termsVersion},request_key:checkoutId,guest_access_key_hash:createHash('sha256').update(key).digest('hex'),
      guest_access_expires_at:new Date(Date.now()+3600000).toISOString()};
    for(const [change,code] of [[{},200],[{guest_access_key_hash:'wrong'},409],[{guest_access_expires_at:'2020-01-01'},409]]){
      const h=harness({environment:'production',savedIntent:{...intent,...change}});
      const response=await h.checkout.POST(post('/api/cgl/checkout',{action:'resume',checkoutId}));
      assert.equal(response.status,code);
      assert.equal(h.calls.checkout.length,code===200?1:0);
      if(code===200)assert.equal(h.calls.checkout[0][1].guestAccessKey,key);
      assert.equal((await response.text()).includes(key),false);
    }
  } finally {
    if(saved==null)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=saved;
  }
});
test('checkout binds the verified account and confirmed price to one atomic prepare request',async()=>{
  const h=harness();assert.equal((await h.checkout.POST(post('/api/cgl/checkout',purchase))).status,200);
  assert.deepEqual(h.calls.rpc[0],['cgl_prepare_square_checkout',{p_member_id:memberId,p_plan_code:'monthly',p_season_id:null,p_request_key:checkoutId,p_accepted_amount_cents:2995}]);
  assert.equal(h.calls.checkout.length,1);
  const changed=harness({rpcFailure:true});assert.equal((await changed.checkout.POST(post('/api/cgl/checkout',purchase))).status,409);assert.equal(changed.calls.checkout.length,0);
});
test('only the $100 season pass carries a season into checkout',async()=>{
  const seasonId='33333333-3333-4333-8333-333333333333';
  const ordinary=harness();
  assert.equal((await ordinary.checkout.POST(post('/api/cgl/checkout',{...purchase,seasonId}))).status,200);
  assert.equal(ordinary.calls.rpc[0][1].p_season_id,null);

  const missing=harness();
  const seasonPass={planCode:'casual_season',requestKey:checkoutId,termsAccepted:true,termsVersion,acceptedAmountCents:10000};
  assert.equal((await missing.checkout.POST(post('/api/cgl/checkout',seasonPass))).status,400);
  assert.equal(missing.calls.rpc.length,0);

  const selected=harness({intent:{id:checkoutId,member_id:memberId,amount_cents:10000,recurring:false,environment:'sandbox',terms_snapshot:{terms_version:termsVersion}}});
  assert.equal((await selected.checkout.POST(post('/api/cgl/checkout',{...seasonPass,seasonId}))).status,200);
  assert.equal(selected.calls.rpc[0][1].p_season_id,seasonId);
});
test('production checkout uses the live RPC and opens recurring plans only after the recurring gate',async()=>{
  const oneOff={planCode:'casual_registration',requestKey:checkoutId,termsAccepted:true,termsVersion,acceptedAmountCents:2900};
  const live=harness({environment:'production',intent:{id:checkoutId,member_id:memberId,amount_cents:2900,recurring:false,environment:'production',terms_snapshot:{terms_version:termsVersion}}});
  assert.equal((await live.checkout.POST(post('/api/cgl/checkout',oneOff))).status,200);
  assert.deepEqual(live.calls.rpc[0],['cgl_prepare_square_live_checkout',{p_member_id:memberId,p_plan_code:'casual_registration',p_season_id:null,p_request_key:checkoutId,p_accepted_amount_cents:2900}]);
  const recurring=harness({environment:'production'});
  assert.equal((await recurring.checkout.POST(post('/api/cgl/checkout',purchase))).status,409);
  assert.equal(recurring.calls.rpc.length,0);assert.equal(recurring.calls.checkout.length,0);
  const enabled=harness({environment:'production',subscriptionActionsEnabled:true,intent:{id:checkoutId,member_id:memberId,amount_cents:2995,recurring:true,environment:'production',square_plan_variation_id:'variation-monthly',terms_snapshot:{terms_version:termsVersion}}});
  assert.equal((await enabled.checkout.POST(post('/api/cgl/checkout',purchase))).status,200);
  assert.deepEqual(enabled.calls.rpc[0],['cgl_prepare_square_live_checkout',{p_member_id:memberId,p_plan_code:'monthly',p_season_id:null,p_request_key:checkoutId,p_accepted_amount_cents:2995}]);
  assert.equal(enabled.calls.checkout.length,1);
});
test('a member can resume only their own pending checkout with the current accepted terms',async()=>{
  const savedIntent={id:checkoutId,member_id:memberId,membership_id:'33333333-3333-4333-8333-333333333333',environment:'production',plan_code:'casual_registration',season_id:null,amount_cents:2900,recurring:false,square_plan_variation_id:null,square_link_id:'link',square_order_id:'order',payment_link_url:'https://square.link/test',state:'pending',terms_snapshot:{terms_version:termsVersion}};
  const live=harness({environment:'production',savedIntent});
  const response=await live.checkout.POST(post('/api/cgl/checkout',{action:'resume',checkoutId}));
  assert.equal(response.status,200);assert.equal(live.calls.rpc.length,0);assert.equal(live.calls.checkout.length,1);
  assert.equal(live.calls.checkout[0][0].member_id,memberId);
  assert(live.calls.lookup[0].filters.some(([key,value])=>key==='member_id'&&value===memberId));

  const oldTerms=harness({environment:'production',savedIntent:{...savedIntent,terms_snapshot:{terms_version:'old-terms'}}});
  assert.equal((await oldTerms.checkout.POST(post('/api/cgl/checkout',{action:'resume',checkoutId}))).status,409);
  assert.equal(oldTerms.calls.checkout.length,0);assert.equal(oldTerms.calls.retire.length,1);

  const otherMember=harness({environment:'production',savedIntent:{...savedIntent,member_id:'44444444-4444-4444-8444-444444444444'}});
  assert.equal((await otherMember.checkout.POST(post('/api/cgl/checkout',{action:'resume',checkoutId}))).status,404);
  assert.equal(otherMember.calls.checkout.length,0);
});
test('a new purchase retires an old-terms pending intent and prepares a fresh checkout',async()=>{
  const stale={id:checkoutId,member_id:memberId,membership_id:'33333333-3333-4333-8333-333333333333',amount_cents:2900,recurring:false,environment:'production',plan_code:'casual_registration',season_id:null,terms_snapshot:{terms_version:'old-terms'}};
  const fresh={...stale,id:'55555555-5555-4555-8555-555555555555',membership_id:'66666666-6666-4666-8666-666666666666',terms_snapshot:{terms_version:termsVersion}};
  const h=harness({environment:'production',rpcResults:[{data:stale},{data:fresh}]});
  const oneOff={planCode:'casual_registration',requestKey:'77777777-7777-4777-8777-777777777777',termsAccepted:true,termsVersion,acceptedAmountCents:2900};
  const response=await h.checkout.POST(post('/api/cgl/checkout',oneOff));
  assert.equal(response.status,200);assert.equal(h.calls.retire.length,1);assert.equal(h.calls.rpc.length,2);assert.equal(h.calls.checkout.length,1);
  assert.equal(h.calls.checkout[0][0].id,fresh.id);
});
test('Sandbox checkout disabled flag, malformed JSON and actual body limits fail before preparation',async()=>{
  const off=harness({ready:false});assert.equal((await off.checkout.POST(post('/api/cgl/checkout',purchase))).status,503);assert.equal(off.calls.rpc.length,0);
  for(const text of ['{',JSON.stringify({...purchase,extra:'x'.repeat(5000)})]){
    const h=harness();const response=await h.checkout.POST(new Request('https://example.test/api/cgl/checkout',{method:'POST',headers:{authorization:'Bearer member'},body:text}));
    assert.ok([400,413].includes(response.status));assert.equal(h.calls.rpc.length,0);
  }
});
test('member payment refresh only forwards the authenticated member and validated own-checkout selector',async()=>{
  const h=harness();assert.equal((await h.sync.POST(post('/api/cgl/billing/sync',{checkoutId}))).status,200);assert.deepEqual(h.calls.sync,[[memberId,checkoutId]]);
  for(const value of [{checkoutId:'not-an-id'},{checkoutId,memberId:'other'}]){const rejected=harness();assert.equal((await rejected.sync.POST(post('/api/cgl/billing/sync',value))).status,400);assert.equal(rejected.calls.sync.length,0);}
});
test('webhook durably receives exact raw bytes before responding and defers provider work',async()=>{
  const h=harness();const raw='{ "event_id": "event" }';const response=await h.webhook.POST(new Request('https://example.test/api/cgl/square-webhook',{method:'POST',headers:{'x-square-hmacsha256-signature':'signature','square-environment':'sandbox'},body:raw}));
  assert.equal(response.status,200);assert.deepEqual(h.calls.receipt,[[raw,'signature','sandbox']]);assert.equal(h.calls.worker.length,0);assert.equal(h.calls.after.length,1);
  await h.calls.after[0]();assert.deepEqual(h.calls.worker,[[{eventId:'event',limit:1}]]);
  const testEvent=harness({testEvent:true});assert.equal((await testEvent.webhook.POST(post('/api/cgl/square-webhook',{}))).status,200);assert.equal(testEvent.calls.after.length,0);assert.equal(testEvent.calls.worker.length,0);
  const invalid=harness({badSignature:true});assert.equal((await invalid.webhook.POST(post('/api/cgl/square-webhook',{}))).status,401);assert.equal(invalid.calls.after.length,0);
});
test('recovery job rejects missing or incorrect secrets before processing any queue',async()=>{
  const saved=process.env.CRON_SECRET;process.env.CRON_SECRET='test-recovery-secret-with-at-least-32-characters';
  try{for(const token of ['', 'wrong']){const h=harness();const response=await h.recovery.GET(new Request('https://example.test/api/cgl/billing/reconcile',{headers:{authorization:'Bearer '+token}}));assert.equal(response.status,403);assert.equal(h.calls.worker.length,0);}}
  finally{if(saved===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=saved;}
});
test('member and admin production billing views exclude Sandbox and unrelated manual records',async()=>{
  const environmentRecord=(record,environment)=>record.environment===environment||record.metadata?.environment===environment||String(record.external_id??'').startsWith(`square:${environment}:`);
  const sandbox={id:'sandbox',member_id:memberId,environment:'sandbox',metadata:{environment:'sandbox'}};
  const production={id:'production',member_id:memberId,environment:'production',metadata:{environment:'production'}};
  const manual={id:'manual'};
  const billing={memberships:[sandbox],payments:[sandbox],checkouts:[sandbox,production],events:[sandbox,production],invoices:[sandbox,production],seasonEntitlements:[sandbox,production]};
  const platform={
    cglApiFailure(error){return Response.json({error:error.message},{status:error.status??500});},
    async getCglAdminActor(){return{id:'admin',role:'super_admin'};},
    async getCglAdminSnapshot(){return{status:'ready',memberships:[production,manual],payments:[production,manual],billing,sgt_tours:[],sgt_tournaments:[]};},
    async getCglMemberIdentity(){return{id:memberId};},
    async getCglMemberSnapshot(){return{status:'ready',memberships:[production,manual],payments:[production,manual],billing:{memberships:[sandbox],payments:[sandbox]}};},
    isCglSquareEnvironmentRecord:environmentRecord,
  };
  const square={getCglSquareOperationalReadiness:async()=>({environment:'production',livePaymentsEnabled:true,recurringEnabled:false,ready:true})};
  const records={cgl_square_checkout_intents:[sandbox,production],cgl_square_season_entitlements:[sandbox,production]};
  const database={getSupabaseAdmin:()=>({from(table){const filters=[];const builder={select(){return builder;},eq(key,value){filters.push([key,value]);return builder;},order(){return builder;},limit(){return builder;},then(resolve,reject){const data=(records[table]??[]).filter(row=>filters.every(([key,value])=>row[key]===value));return Promise.resolve({data,error:null}).then(resolve,reject);}};return builder;}})};
  const mocks={'@/lib/cgl-platform':platform,'@/lib/cgl-square':square,'@/lib/supabase-admin':database,
    '@/lib/cgl-summer-swing':compile('lib/cgl-summer-swing.ts',{}),
    '@/lib/cgl-round-email-delivery':{getCglRoundEmailStatus:async()=>({configured:false,enabled:false,installed:false,rounds:[]})}};
  mocks['@/lib/cgl-summer-swing-email']=compile('lib/cgl-summer-swing-email.ts',{
    './cgl-summer-swing':mocks['@/lib/cgl-summer-swing'],
    './cgl-round-email':compile('lib/cgl-round-email.ts',{}),
  });
  const admin=compile('app/api/cgl/admin/route.ts',mocks);
  const member=compile('app/api/cgl/member/route.ts',mocks);
  const adminBody=await (await admin.GET(new Request('https://example.test/api/cgl/admin'))).json();
  assert.equal(adminBody.round_email.enabled,false);
  assert.equal(adminBody.summer_swing_recap.matched,0);
  assert.match(adminBody.summer_swing_recap.draft.subject,/Week 1 recap/);
  const memberBody=await (await member.GET(new Request('https://example.test/api/cgl/member'))).json();
  for(const body of [adminBody,memberBody]){
    assert.deepEqual(body.billing.memberships.map(row=>row.id),['production']);
    assert.deepEqual(body.billing.payments.map(row=>row.id),['production']);
    assert.deepEqual(body.billing.checkouts.map(row=>row.id),['production']);
    assert.equal(JSON.stringify(body.billing).includes('sandbox'),false);
    assert.equal(JSON.stringify(body.billing).includes('manual'),false);
  }
});
