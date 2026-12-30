const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function compile(relative, overrides = {}) {
  const filename = path.resolve(__dirname, "..", relative);
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (name) => Object.hasOwn(overrides, name) ? overrides[name] : module.require(name);
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  return loaded.exports;
}

const ui = compile("components/cgl/cgl-ui.ts");
function portalModule(react = React) {
  const Plain = ({ children, title }) => React.createElement("div", null, title, children);
  return compile("components/cgl/CglMemberPortal.tsx", {
    react,
    "next/link": { default: ({ children, ...props }) => React.createElement("a", props, children) },
    "next/image": { default: () => null },
    "@/lib/supabase-browser": { getSupabaseBrowserClient: () => null },
    "@/lib/cgl-engine": { annualRanking: () => ({ status: "pending_approval" }) },
    "./CglPublicExperience": { CglEmpty: Plain, CglHeading: Plain, CglPerformanceHighlights: Plain },
    "./cgl-ui": ui,
    "./CglReportHistory": { default: () => null },
    "./Cgl2027.module.css": { default: new Proxy({}, { get: (_, name) => String(name) }) },
  });
}
const portal = portalModule();
const render = (View, props) => renderToStaticMarkup(React.createElement(View, props));
const TEST_PAYMENT = "square:sandbox-payment";

const registerData = {
  status:"ready", role:"super_admin",
  members:[{id:"a",display_name:"Jordan Taylor",email:"jordan.taylor@example.test",sgt_username:"JT_Golf"},
    {id:"b",display_name:"Charlie Riley",email:"charlie@example.test"}],
  seasons:[{id:"season",name:"Hidden Gems Tour",status:"registration",config:{regulation:"hidden-gems-2027-v1",schedule_approved:true}}],
  weeks:[{id:"w",season_id:"season",name:"Round one",phase:"championship",status:"draft",config:{event_approved:false}}],
  plans:[{code:"casual_registration", name:"Casual Registration"},{code:"casual_season",name:"Season Pass"},{code:"weekly",name:"Weekly"}],
  memberships:[{id:"old",member_id:"a",plan_code:"weekly",state:"cancelled"},
    {id:"reg",member_id:"a",plan_code:"casual_registration",state:"active"},
    {id:"pass",member_id:"a",plan_code:"casual_season",state:"active"},
    {id:"attempt",member_id:"a",plan_code:"casual_registration",state:"pending"},
    {id:"exp",member_id:"b",plan_code:"weekly",state:"active",paid_through:"2020-01-01"}],
  credit_lots:[{member_id:"a",remaining_amount:10,expires_at:"2099-01-01"},
    {member_id:"a",remaining_amount:5,expires_at:"2099-02-01"},
    {member_id:"a",remaining_amount:20,expires_at:"2020-01-01"}],
};

test("register groups current plans, excludes expired lots and separates upcoming expiry", () => {
  const roster=ui.memberRoster(registerData,Date.parse("2098-12-10"));
  assert.equal(roster.length,2);
  assert.equal(roster[0].membership,"No current plan");
  assert.equal(roster[1].membership,"Casual Registration + Season Pass");
  assert.equal(roster[1].credits,15);
  assert.equal(roster[1].expiring,10);
  assert.equal(roster[1].status,"active");
});

function renderAdmin(tab, role="super_admin") {
  const Plain = ({children,title}) => React.createElement("div",null,title,children);
  const shared = {
    "./cgl-ui":ui, "@/lib/cgl-season-one":compile("lib/cgl-season-one.ts"),
    "./Cgl2027.module.css":{default:new Proxy({}, {get:(_,name)=>String(name)})},
    "./CglOperations.module.css":{default:new Proxy({}, {get:(_,name)=>String(name)})},
  };
  const state=[{...registerData,role},tab];
  const {default:Admin}=compile("components/cgl/CglAdminCentre.tsx",{
    ...shared, react:{...React,useEffect(){},useState(initial){return React.useState(state.length ? state.shift() : initial);}},
    "next/link":{default:Plain}, "@/components/ClubhouseAdminLogin":{default:Plain},
    "@/lib/supabase-browser":{}, "@/lib/cgl-engine":compile("lib/cgl-engine.ts"),
    "@/lib/cgl-round-email":{renderCglRoundEmail:()=>({html:"",subject:"Example"})},
    "./CglPublicExperience":{CglEmpty:Plain,CglHeading:Plain}, "./CglWeeklyAdmin":{default:Plain},
    "./CglReportAdmin":{default:Plain},"./CglMemberRegister":compile("components/cgl/CglMemberRegister.tsx",shared),
  });
  return render(Admin,{});
}

test("admin views show plans, credit rules and approved schedules without a repeat approval form", () => {
  for (const page of ["Overview","Members","Credits"]) {
    const html=renderAdmin(page);
    assert.match(html,/Casual Registration \+ Season Pass/);
    if (page==="Credits") {
      assert.match(html,/15 credits/);
      assert.match(html,/Export ledger/);
      assert.match(html,/Round prizes/);
    }
  }
  const tour=renderAdmin("Hidden Gems");
  assert.match(tour,/Schedule approved/);
  assert.match(tour,/Awaiting SGT verification/);
  assert.doesNotMatch(tour,/Approve the season schedule|Before opening|Database ID/);
  assert.doesNotMatch(renderAdmin("Overview","results_admin"),/Manage members|Credits available|jordan.taylor/);
});

test("secondary admin tools render inside their task groups", () => {
  for (const tab of ["Fixtures","SGT sync","Results","Rewards shop","Prizes","Gifts","Finance","Messages","Settings","Audit log"])
    assert.match(renderAdmin(tab), /CGL administration/);
});

test("membership directory keeps submitted details separate from verified SGT and pending separate from paid", () => {
  const directory=ui.membershipDirectory({
    members:[{id:"1",account_id:"account",email:"member@example.test",sgt_username:"Linked",sgt_verified_at:"2026-10-01",
      metadata:{membership_contact:{name:"Test Member",sgt_username:"New handle"}}},{id:"2",email:"legacy@example.test"}],
    plans:[{code:"casual_season",name:"Season Pass"}],seasons:[{id:"open",name:"Hidden Gems"}],
    memberships:[{id:"a",member_id:"1",plan_code:"casual_registration",state:"active"},
      {id:"b",member_id:"1",plan_code:"casual_season",state:"pending"},
      {id:"test",member_id:"2",metadata:{environment:"sandbox"}}],
    square_checkout_intents:[{membership_id:"b",season_id:"open",amount_cents:10000,environment:"production"}],
  });
  assert.deepEqual(directory.map(r=>r.status),["active","pending","Profile only"]);
  assert.equal(directory[1].submitted_SGT,"New handle");
  assert.equal(directory[1].verified_SGT,"Linked");
  assert.equal(directory[1].name,"Test Member");
  assert.equal(directory[1].season,"Hidden Gems");
  assert.equal(directory[1].membership,"Season Pass");
  assert.equal(directory[1].plan_price,"$100");
});

test("compact membership options preserve prices and distinguish recurring from one-off billing", () => {
  for (const [interval, price, expected] of [
    ["annual", 24900, "Annual · $249/year"],
    ["monthly", 2995, "Monthly · $29.95/month"],
    ["weekly", 895, "Weekly · $8.95/week"],
    ["casual_registration", 2900, "Registration · $29 once"],
    ["casual_season", 10000, "Season Pass · $100 once"],
  ]) {
    const name = interval[0].toUpperCase() + interval.slice(1) + " membership";
    assert.equal(ui.membershipOption({ code: interval, name, price_cents: price, billing_interval: interval }), expected);
  }
});

test("only the $100 Season Pass requires a season", () => {
  for (const plan of ["annual", "monthly", "weekly", "casual_registration"])
    assert.equal(portal.cglPlanRequiresSeason(plan), false);
  assert.equal(portal.cglPlanRequiresSeason("casual_season"), true);
});

test("only pending checkouts accepted under the current terms can be resumed", () => {
  const readiness = { expectedTermsVersion: "current-terms" };
  assert.equal(portal.cglCheckoutTermsAreCurrent({ terms_snapshot: { terms_version: "current-terms" } }, readiness), true);
  assert.equal(portal.cglCheckoutTermsAreCurrent({ terms_snapshot: { terms_version: "old-terms" } }, readiness), false);
  assert.equal(portal.cglCheckoutTermsAreCurrent({}, readiness), false);
});

test("Sandbox billing is visibly TEST, includes confirmed dates and never promises a receipt or real eligibility", () => {
  const html = render(portal.CglSandboxBilling, {
    ready: true, busy: false, syncing: false, message: "", onRefresh() {},
    billing: {
      readiness: { configured: true },
      memberships: [{ id: "test-sub", plan_code: "monthly", state: "active", paid_through: "2027-02-01T00:00:00Z", next_billing_at: "2027-02-01T00:00:00Z" }],
      payments: [{ id: "payment", external_id: TEST_PAYMENT, amount_cents: 2995, state: "completed", paid_at: "2027-01-01T00:00:00Z" }],
      checkouts: [{ id: "checkout", state: "completed", plan_code: "monthly", amount_cents: 2995 }],
    },
  });
  assert.match(html, /TEST · Square Sandbox/);
  assert.match(html, /Test paid-through/);
  assert.match(html, /Next test payment/);
  assert.match(html, /1 Feb 2027/);
  assert.match(html, /\$29\.95/);
  assert.match(html, /TEST · completed/);
  assert.match(html, /square:sandbox-payment/);
  assert.match(html, /do not activate a real membership, competition access, gifts or rewards/);
  assert.match(html, /does not send receipt emails/);
});

test("failed Sandbox payment offers review help without promising card replacement or changing real competition access", () => {
  const html = render(portal.CglSandboxBilling, {
    ready: true, busy: false, syncing: false, message: "Pending check", onRefresh() {},
    billing: { readiness: { configured: false }, memberships: [{ id: "failed", state: "past_due", plan_code: "weekly" }] },
  });
  assert.match(html, /Your test payment needs attention/);
  assert.match(html, /does not change real competition eligibility/);
  assert.match(html, /replacement-card flow is not yet available/);
  assert.match(html, /role="status"/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>.*Refresh Square test payments/);
});

test("recurring quote discloses the exact amount and correct interval; one-off quotes never suggest automatic renewal", () => {
  for (const [billingInterval, label] of [["annual", "year"], ["monthly", "month"], ["weekly", "week"]]) {
    const html = render(portal.CglSquareQuoteSummary, { quote: { amountCents: 2995, recurring: true, billingInterval, purchaseEnabled: true, termsVersion: "test-terms", readiness: { ready: true } } });
    assert.match(html, new RegExp(`Automatic test renewal: \\$29\\.95 every ${label}`));
    assert.doesNotMatch(html, /does not automatically renew/);
    assert.doesNotMatch(html, /payment confirmation is unavailable/);
  }
  const html = render(portal.CglSquareQuoteSummary, { quote: { amountCents: 2900, recurring: false, purchaseEnabled: false, termsVersion: "test-terms", readiness: { ready: false } } });
  assert.match(html, /Initial test charge: \$29/);
  assert.match(html, /Currency: AUD/);
  assert.match(html, /One-off test payment. This purchase does not automatically renew/);
  assert.match(html, /payment confirmation is unavailable/);
  assert.match(html, /required=""[^>]*name="terms"/);
});

test("checkout recovery keys survive refresh but are isolated by account, plan and season", () => {
  const saved = new Map();
  const storage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  const scope = portal.cglCheckoutStorageKey("account-a", "casual_season", "season-a");
  const key = portal.getCglCheckoutRequestKey(storage, scope);
  assert.equal(portal.getCglCheckoutRequestKey(storage, scope), key);
  for (const alternative of [
    portal.cglCheckoutStorageKey("account-b", "casual_season", "season-a"),
    portal.cglCheckoutStorageKey("account-a", "casual_season", "season-b"),
    portal.cglCheckoutStorageKey("account-a", "annual"),
  ]) assert.notEqual(portal.getCglCheckoutRequestKey(storage, alternative), key);
  const unavailable = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  assert.equal(portal.getCglCheckoutRequestKey(unavailable, scope, key), key);
  saved.set(scope, "invalid");
  assert.notEqual(portal.getCglCheckoutRequestKey(storage, scope), "invalid");
});

test("join page requires a CGS account, then lets a new buyer review without an SGT link or extra profile step", () => {
  function html(session) {
    let i=0;
    const state=[session,true,{status:"ready", joined:false,plans:[{code:"casual_registration",price_cents:2900}],
      billing:{environment:"production",readiness:{subscriptionActionsEnabled:true}}}];
    const {default:Portal}=portalModule({...React,useEffect(){},useState(initial){
      return React.useState(i<state.length?state[i++]:initial);
    }});
    return render(Portal,{join:true});
  }
  const loggedOut=html(null);
  assert.match(loggedOut,/Create CGS account/);
  assert.match(loggedOut,/Sign in/);
  assert.doesNotMatch(loggedOut,/Review payment/);
  const signedIn=html({user:{id:"new-account",email:"buyer@example.test"}});
  assert.match(signedIn,/buyer@example.test/);
  assert.match(signedIn,/SGT username \(optional\)/);
  assert.match(signedIn,/name="sgtUsername"[^>]*>/);
  assert.doesNotMatch(signedIn,/name="sgtUsername"[^>]*required|Create my CGL profile|Request cancellation/);
  assert.match(signedIn,/<button(?![^>]*disabled)[^>]*>Review payment/);
});

test("the actual checkout form saves buyer details before review and only redirects to approved Square hosts", async () => {
  const original = { fetch: global.fetch, window: global.window, FormData: global.FormData };
  const findCheckout = (node) => {
    if (!node || typeof node !== "object") return null;
    if (node.type === "form" && node.props.onSubmit?.name === "checkout") return node;
    for (const child of React.Children.toArray(node.props?.children)) {
      const match = findCheckout(child);
      if (match) return match;
    }
    return null;
  };
  try {
    for (const [url, accepted] of [
      [null, false],
      ["https://sandbox.square.link/u/test-only", true],
      ["https://square.link/u/test-only", true],
      ["https://sandbox.square.link.evil.example/u/test-only", false],
      ["https://evil-sandbox.square.link/u/test-only", false],
      ["http://sandbox.square.link/u/test-only", false],
    ]) {
      let stateIndex = 0;
      const redirected = [], changed = [];
      const state = [
        { user: { id: "fixture-account" }, access_token: "fixture-token" }, true,
        { status: "ready", joined: !!url }, "Membership", "login", false, "", false, null,
        url && { planCode: "monthly", amountCents: 2995, recurring: true, billingInterval: "monthly", purchaseEnabled: true, termsVersion: "test-terms", readiness: { ready: true } },
      ];
      const { default: Portal } = portalModule({
        ...React, useEffect() {}, useCallback(callback) { return callback; },
        useRef(initial) { return { current: initial ?? "fixture-account" }; },
        useState(initial) { const index = stateIndex++; return [index < state.length ? state[index] : initial, (value) => changed.push(value)]; },
      });
      const saved = new Map();
      global.window = { sessionStorage: { getItem: (key) => saved.get(key), setItem: (key, value) => saved.set(key, value) }, location: { assign: (value) => redirected.push(value) } };
      global.FormData = class { constructor(form) { this.values = form; } get(key) { return this.values[key] ?? null; } };
      const requests = [];
      global.fetch = async (path, options) => {
        requests.push(path);
        assert.equal(options.headers.Authorization, "Bearer fixture-token");
        if (path === "/api/cgl/member") {
          assert.deepEqual(JSON.parse(options.body), {action:"save_membership_details",displayName:"New Buyer",sgtUsername:"Unmatched"});
          return {ok:true};
        }
        if (!url) return {ok:true, json:async () => ({planCode:"monthly",amountCents:2995})};
        assert.equal(JSON.parse(options.body).acceptedAmountCents, 2995);
        assert.equal(JSON.parse(options.body).termsVersion, "test-terms");
        return { ok: true, json: async () => ({ url }) };
      };
      const form = findCheckout(Portal({join:true}));
      assert.ok(form, "real member checkout form exists");
      await form.props.onSubmit({ preventDefault() {}, currentTarget: { plan: "monthly", terms: "on", displayName:"New Buyer", sgtUsername:"Unmatched" } });
      assert.deepEqual(redirected, accepted ? [url] : []);
      if (!url) {
        assert.deepEqual(requests, ["/api/cgl/member","/api/cgl/checkout?planCode=monthly"]);
        assert.ok(changed.some(value => value?.amountCents === 2995));
      } else if (!accepted) assert.ok(changed.includes("Square returned an unexpected checkout address."));
    }
  } finally {
    Object.assign(global, original);
  }
});

test("a completed Sandbox membership never replaces real membership status or the real payment history", () => {
  let stateIndex = 0;
  const snapshot = {
    status: "ready", joined: true, member: { sgt_username: "FixturePlayer" }, memberships: [], payments: [], seasons: [],
    billing: { environment: "sandbox", livePaymentsEnabled: false, cancellationPolicyApproved: false, readiness: { configured: true },
      memberships: [{ id: "test-membership", plan_code: "annual", state: "active", paid_through: "2028-01-01T00:00:00Z" }],
      payments: [{ id: "test-payment", external_id: TEST_PAYMENT, amount_cents: 24900, state: "completed" }] },
  };
  const state = [{ user: { id: "fixture-account" }, access_token: "fixture-token" }, true, snapshot, "Membership"];
  const { default: Portal } = portalModule({
    ...React,
    useEffect() {},
    useState(initial) {
      const current = stateIndex++;
      return React.useState(current < state.length ? state[current] : initial);
    },
  });
  const html = render(Portal, {});
  assert.match(html, /No paid CGL membership is recorded/);
  assert.match(html, /TEST payment history/);
  assert.match(html, /No payments recorded/);
  assert.equal(html.split(TEST_PAYMENT).length - 1, 1);
  assert.match(html, /confirmed cancellation policy has not yet been published/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Review cancellation<\/button>/);
  assert.doesNotMatch(html, /name="season"/);
  assert.match(html, /can be purchased at any time and is not linked to a specific season/);
});

test("the season picker appears only when the $100 Season Pass is selected", () => {
  let stateIndex = 0;
  const snapshot = {
    status: "ready",
    joined: true,
    memberships: [],
    payments: [],
    seasons: [{ id: "33333333-3333-4333-8333-333333333333", name: "Season One" }],
    plans: [{ code: "casual_season", name: "Season Pass", price_cents: 10000, billing_interval: "once" }],
    billing: { environment: "production", readiness: { ready: true } },
  };
  const state = [{ user: { id: "fixture-account" }, access_token: "fixture-token" }, true, snapshot, "Membership"];
  const { default: Portal } = portalModule({
    ...React,
    useEffect() {},
    useState(initial) {
      const current = stateIndex++;
      const value = current < state.length
        ? state[current]
        : initial === "casual_registration"
          ? "casual_season"
          : initial;
      return React.useState(value);
    },
  });
  const html = render(Portal, {});
  assert.match(html, /Season for the \$100 Season Pass/);
  assert.match(html, /required=""[^>]*name="season"/);
  assert.match(html, /only purchase linked to a specific season/);
});

test("checkout return checks require a UUID, stop after confirmation and poll pending payments at most six times", async () => {
  const original = { fetch: global.fetch, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  const checkoutId = "11111111-1111-4111-8111-111111111111";
  async function run(value, completed) {
    let stateIndex = 0;
    const effects = [], timers = [], requests = [], changes = [];
    const snapshot = { status: "ready", joined: true, billing: { checkouts: [{ id: checkoutId, state: completed ? "completed" : "pending" }] } };
    const state = [{ user: { id: "fixture-account" }, access_token: "fixture-token" }, true, snapshot, "Membership"];
    const { default: Portal } = portalModule({
      ...React,
      useEffect(effect) { effects.push(effect); },
      useCallback(callback) { return callback; },
      useRef(initial) { return { current: initial }; },
      useState(initial) {
        const current = stateIndex++;
        return [current < state.length ? state[current] : initial, (value) => changes.push(value)];
      },
    });
    global.window = { location: { search: `?checkout=${encodeURIComponent(value)}` } };
    global.setTimeout = (callback, delay) => { timers.push({ callback, delay }); return timers.length; };
    global.clearTimeout = () => {};
    global.fetch = async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => url === "/api/cgl/member" ? snapshot : { status: "checked" } };
    };
    render(Portal, {});
    const cleanup = effects[1]();
    let executed = 0;
    while (timers.length) {
      assert.ok(++executed <= 6, "return checking must not schedule an unbounded loop");
      const timer = timers.shift();
      assert.equal(timer.delay, executed === 1 ? 0 : 3000);
      timer.callback();
      await new Promise(setImmediate);
    }
    cleanup?.();
    return { requests, changes };
  }
  try {
    const invalid = await run("not-a-checkout", false);
    assert.equal(invalid.requests.length, 0);
    const pending = await run(checkoutId, false);
    const checks = pending.requests.filter(({ url }) => url === "/api/cgl/billing/sync");
    assert.equal(checks.length, 6);
    assert.ok(checks.every(({ options }) => options.method === "POST" && options.headers.Authorization === "Bearer fixture-token" && JSON.parse(options.body).checkoutId === checkoutId));
    assert.ok(pending.changes.some((value) => typeof value === "string" && value.includes("still pending")));
    const confirmed = await run(checkoutId, true);
    assert.equal(confirmed.requests.filter(({ url }) => url === "/api/cgl/billing/sync").length, 1);
    assert.ok(confirmed.changes.some((value) => typeof value === "string" && value.includes("does not activate a real membership")));
  } finally {
    Object.assign(global, original);
  }
});
