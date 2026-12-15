import{initializeApp}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import{getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,GoogleAuthProvider,signInWithPopup,updateProfile,signOut,updatePassword,reauthenticateWithCredential,EmailAuthProvider,sendPasswordResetEmail,setPersistence,browserLocalPersistence,browserSessionPersistence}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import{initializeFirestore,persistentLocalCache,persistentMultipleTabManager,collection,addDoc,getDocs,getDocsFromCache,doc,setDoc,updateDoc,deleteDoc,serverTimestamp}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const app=initializeApp(window.PHARMACARE_FIREBASE_CONFIG),auth=getAuth(app);
let db;try{db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});}catch(e){db=initializeFirestore(app,{});}
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'Rs '+Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:2});
let user=null,cache={medicines:[],sales:[],payments:[],customers:[],suppliers:[],purchases:[],inventoryMovements:[],activityLogs:[],teamMembers:[],settings:[]};
let cacheLoaded=false,cacheAt=0,loadPromise=null;
const COLLECTIONS=Object.keys(cache);
async function fetchCollections(fromCacheOnly){
 await Promise.all(COLLECTIONS.map(async k=>{try{const s=fromCacheOnly?await getDocsFromCache(collection(db,k)):await getDocs(collection(db,k));cache[k]=s.docs.map(d=>({id:d.id,...d.data()}));}catch(e){if(!fromCacheOnly)console.warn(k,e);}}));}
async function loadAll(force=false){
 if(loadPromise)return loadPromise;
 if(cacheLoaded&&!force)return;
 loadPromise=(async()=>{
  // 1) Instant: show whatever Firestore has cached on this device.
  if(!cacheLoaded){await fetchCollections(true);
   if(COLLECTIONS.some(k=>cache[k].length)){cacheLoaded=true;cacheAt=0;}}
  // 2) Fresh data from server in background.
  await fetchCollections(false);cacheLoaded=true;cacheAt=Date.now();})();
 try{await loadPromise;}finally{loadPromise=null;}}
// Instant navigation: render from cache immediately on click. Background
// refresh only when data is older than 5 minutes, and never while the user
// is typing/filling a form (that used to wipe the manufactured date).
const userBusy=()=>{const a=document.activeElement;return a&&/INPUT|SELECT|TEXTAREA/.test(a.tagName)&&a.closest('#app');};
function page(render){
 const h=location.hash;
 if(cacheLoaded){render();
  if(Date.now()-cacheAt>300000&&!userBusy())loadAll(true).then(()=>{if(location.hash===h&&user&&!userBusy())render();});
  return;}
 // First load only: show the page shell instantly, fill in when data lands.
 document.body.className='app-body';$('#sidebar').hidden=false;$('#userMenu').hidden=false;
 document.querySelectorAll('#nav a').forEach(a=>a.classList.toggle('active',a.hash===h));
 $('#app').innerHTML='<section class="form-card"><p>Loading your pharmacy data…</p></section>';
 loadAll().then(()=>{if(user&&location.hash===h)render();});}
const debounce=(fn,ms=120)=>{let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms);};}
// Date helpers: local dates (no UTC shift), friendly validation.
const isoLocal=d=>{const x=new Date(d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};
const todayISO=()=>isoLocal(new Date());
function datePairError(mfg,exp){
 if(mfg&&!/^\d{4}-\d{2}-\d{2}$/.test(mfg))return'Enter a valid manufacturing date.';
 if(exp&&!/^\d{4}-\d{2}-\d{2}$/.test(exp))return'Enter a valid expiry date.';
 if(mfg&&mfg>todayISO())return'Manufacturing date cannot be in the future.';
 if(mfg&&exp&&exp<=mfg)return'Expiry date must be after the manufacturing date.';
 return null;}
// Link a manufactured/expiry pair so the picker itself prevents wrong dates.
function linkDates(mfgEl,expEl){
 if(!mfgEl||!expEl)return;
 const sync=()=>{mfgEl.max=expEl.value||todayISO();expEl.min=mfgEl.value||'';};
 mfgEl.addEventListener('input',sync);expEl.addEventListener('input',sync);sync();}

// Strict validation: real e-mail only (no test/disposable), letters-only
// names, Pakistani mobile 03XXXXXXXXX, strong password. Account creation
// additionally requires the e-mail OTP code, proving ownership.
const BLOCKED_DOMAINS=new Set(['example.com','example.org','example.net','test.com','test.org','testing.com','fake.com','dummy.com','sample.com','invalid.com','mailinator.com','guerrillamail.com','guerrillamail.net','10minutemail.com','10minutemail.net','tempmail.com','temp-mail.org','throwaway.email','yopmail.com','getnada.com','nada.email','sharklasers.com','trashmail.com','dispostable.com','maildrop.cc','fakeinbox.com','mohmal.com','emailondeck.com','mintemail.com','mytemp.email','tempinbox.com','burnermail.io','inboxkitten.com']);
function emailError(v){const e=String(v||'').trim().toLowerCase();
 if(!e)return'Enter your email address.';
 if(e.length>254||e.includes(' ')||e.includes('..')||!/^[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(e))return'Enter a valid email address, for example name@gmail.com.';
 const[local,domain]=e.split('@');
 if(BLOCKED_DOMAINS.has(domain)||/\.(test|invalid|example|local)$/.test(domain)||['test','fake','demo','dummy','sample','asdf','abc'].includes(local))return'Use your real email address. Test or temporary emails are not accepted.';
 return null;}
function nameError(v,label){const n=String(v||'').trim();
 if(!n)return'Enter your '+label+'.';
 if(!/^[A-Za-z][A-Za-z '\-]*$/.test(n))return label[0].toUpperCase()+label.slice(1)+' can only contain letters.';
 if(n.replace(/[^A-Za-z]/g,'').length<3)return'Enter your real '+label+'.';
 if(['test','fake','demo','asdf','abc','xyz'].includes(n.toLowerCase()))return'Enter your real '+label+'.';
 return null;}
function mobileError(v){const d=String(v||'').replace(/[\s\-()]/g,'');
 if(!d)return'Enter your mobile number.';
 if(!/^(03\d{9}|\+923\d{9}|923\d{9})$/.test(d))return'Enter a valid Pakistani mobile number, for example 03XXXXXXXXX.';
 return null;}
function passwordError(v){const p=String(v||'');
 if(!p)return'Enter a password.';
 if(p.includes(' '))return'Password cannot contain spaces.';
 if(p.length<8)return'Password must be at least 8 characters.';
 if(!/[A-Za-z]/.test(p))return'Password must contain at least one letter.';
 if(!/\d/.test(p))return'Password must contain at least one number.';
 return null;}

// Friendly messages only: raw Firebase errors/codes are never shown.
function friendlyAuthError(err){
 const code=String(err?.code||'').replace(/^auth\//,'');
 const M={'email-already-in-use':'This email is already registered. Please sign in instead.','credential-already-in-use':'This email is already registered. Please sign in instead.','account-exists-with-different-credential':'An account already exists with this email using a different sign-in method. Please sign in instead.','wrong-password':'Wrong email or password. Please try again.','invalid-credential':'Wrong email or password. Please try again.','user-not-found':'No account found with this email. Please create an account first.','invalid-email':'Enter a valid email address, for example name@gmail.com.','missing-email':'Enter your email address.','weak-password':'Password is too weak. Use at least 8 characters with a letter and a number.','user-disabled':'This account has been disabled. Please contact support.','too-many-requests':'Too many attempts. Please wait a while and try again.','network-request-failed':'No internet connection. Check your connection and try again.','popup-closed-by-user':'Google sign-in was cancelled. Please try again.','cancelled-popup-request':'Google sign-in was cancelled. Please try again.','popup-blocked':'Your browser blocked the Google sign-in window. Allow popups for this site and try again.','unauthorized-domain':'Google sign-in is not allowed from this website address yet. Please use email sign-in for now.','operation-not-allowed':'This sign-in method is not switched on yet. Please contact support.','requires-recent-login':'For your safety, please sign in again to continue.','invalid-verification-code':'The code you entered is wrong. Please try again.','code-expired':'This code has expired. Please request a new code.'};
 if(M[code])return M[code];
 const m=String(err?.message||'');
 if(err instanceof TypeError||/failed to fetch|network/i.test(m))return'Could not connect. Check your internet connection and try again.';
 if(/firebase|auth\//i.test(m))return'Something went wrong. Please try again.';
 return m||'Something went wrong. Please try again.';}
const googleBtn=`<button type="button" class="pauth-google" id="googleBtn"><img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="18" alt=""> Continue with Google</button>`;
async function google(){try{const r=await signInWithPopup(auth,new GoogleAuthProvider());await setDoc(doc(db,'users',r.user.uid),{email:r.user.email,name:r.user.displayName||'',provider:'google'},{merge:true});location.hash='#/dashboard';}catch(e){alert(friendlyAuthError(e));}}
const pauthLogo=`<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b9cf5"/><stop offset="1" stop-color="#12a9b0"/></linearGradient><linearGradient id="d" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7fe3f0"/><stop offset="1" stop-color="#19b3c4"/></linearGradient>
 <symbol id="logo2" viewBox="0 0 110 96"><defs><filter id="bl" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter><linearGradient id="e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6cc4ff"/><stop offset=".55" stop-color="#2f8cf0"/><stop offset="1" stop-color="#0fa7ae"/></linearGradient><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cfe3ea"/></linearGradient><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cec8f"/><stop offset="1" stop-color="#2ea055"/></linearGradient></defs><ellipse cx="62" cy="92" rx="30" ry="4" fill="#06424c" opacity=".3" filter="url(#bl)"/><g stroke="url(#d)" stroke-width="4.5" stroke-linecap="round" fill="none"><path d="M6 42h22M2 52h26M8 62h20"/></g><path d="M44 38V28a14 14 0 0 1 28 0v10" fill="none" stroke="#1c68c8" stroke-width="8" stroke-linecap="round"/><path d="M43 36V28a14 14 0 0 1 28 0v8" fill="none" stroke="#6cc4ff" stroke-width="2.5" stroke-linecap="round" opacity=".8"/><rect x="30" y="34" width="62" height="56" rx="17" fill="url(#e)"/><path d="M36 50a14 14 0 0 1 14-14h10c-9 10-12 30-9 48H47a17 17 0 0 1-11-8z" fill="#fff" opacity=".28"/><ellipse cx="46" cy="42" rx="6" ry="3" fill="#fff" opacity=".5" transform="rotate(-25 46 42)"/><path d="M34 80c4 8 10 10 20 10h24c8 0 12-4 14-10-10 5-20 6-30 6s-20-1-28-6z" fill="#0a8f9a" opacity=".35"/><circle cx="44" cy="40" r="3" fill="#fff"/><circle cx="72" cy="40" r="3" fill="#fff"/><g transform="rotate(-35 62 64)"><rect x="38" y="58" width="48" height="20" rx="10" fill="#06424c" opacity=".3" filter="url(#bl)"/><rect x="38" y="54" width="48" height="20" rx="10" fill="url(#f)"/><path d="M62 54h14a10 10 0 0 1 0 20H62z" fill="url(#g)"/><rect x="43" y="56.5" width="38" height="4" rx="2" fill="#fff" opacity=".75"/></g><path d="M74 86c10 0 15-7 14-17-10 1-15 8-14 17z" fill="url(#g)"/><path d="M76 84c3-5 6-9 10-12" stroke="#fff" stroke-opacity=".6" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M100 12l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#7fe3f0"/><path d="M14 28l1.5 3.5 3.5 1.5-3.5 1.5L14 38l-1.5-3.500L9 33l3.500-1.500z" fill="#7fe3f0"/></symbol></defs></svg>`;
const pauthBrand=`<aside class="pauth-brand"><div class="pauth-cap c1"></div><div class="pauth-cap c2"></div><div class="pauth-cap c3"></div>
 <div class="pauth-logo-card"><svg class="pauth-logo" viewBox="0 0 110 96" aria-hidden="true"><use href="#logo2"/></svg><div class="pauth-wordmark">PharmaCare</div><div class="pauth-tagline"><span></span>Care Delivered<span></span></div></div>
 <p>Your medicines, delivered fast and safely right to your door.</p>
 <ul><li><b>✓</b>Genuine medicines</li><li><b>✓</b>Fast home delivery</li><li><b>✓</b>Secure &amp; private</li></ul></aside>`;
function authPage(mode){
 document.body.className='auth-body';$('#sidebar').hidden=true;$('#userMenu').hidden=true;
 const reg=mode==='register';
 const field=(label,inner)=>`<div class="pauth-field"><label>${label}</label><div class="pauth-in">${inner}</div></div>`;
 const pw=(name)=>`<input type="password" name="${name}" required minlength="8" placeholder="••••••••" autocomplete="${reg?'new-password':'current-password'}"><button type="button" class="pauth-eye" aria-label="Show password"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>`;
 $('#app').innerHTML=`${pauthLogo}<main class="pauth-card">${pauthBrand}<section class="pauth-side">
  <div class="pauth-tabs ${reg?'reg':''}"><i></i><a href="#/login" class="${reg?'':'on'}">Login</a><a href="#/register" class="${reg?'on':''}">Register</a></div>
  <form id="authForm" novalidate>
   <h1>${reg?'Create Account':'Welcome Back'}</h1>
   <p class="pauth-sub">${reg?'Register to get your medicines delivered fast and safely':"Login to your account and let's deliver care to you"}</p>
   ${reg?`<div class="pauth-grid">${field('First name','<input name="first" required autocomplete="given-name">')}${field('Second name','<input name="second" required autocomplete="family-name">')}
   ${field('Email Address','<input type="email" name="email" required placeholder="name@gmail.com" autocomplete="email">')}${field('Mobile number','<input type="tel" name="mobile" required placeholder="03XXXXXXXXX" autocomplete="tel">')}
   ${field('Password',pw('password'))}${field('Confirm Password',pw('confirm'))}</div>`
   :`${field('Email Address','<input type="email" name="email" required placeholder="name@gmail.com" autocomplete="email">')}${field('Password',pw('password'))}
   <div class="pauth-opts"><label class="pauth-chk"><input type="checkbox" name="remember" checked> Remember me</label><a href="#" id="forgotLink">Forgot Password?</a></div>`}
   ${reg?`<div id="otpRow" class="pauth-otp" hidden>
     <label for="otpInput">Email OTP</label>
     <p class="pauth-otp-hint">We sent a 6-digit code to your email from <strong>PharmaCare</strong>. Enter it below to verify your account.</p>
     <div class="pauth-in"><input id="otpInput" name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="------"></div>
     <p class="pauth-resend">Didn't get the code? <button type="button" id="resendOtp" disabled>Resend OTP</button> <span id="otpTimer"></span></p>
    </div>
    <label class="pauth-chk pauth-terms"><input type="checkbox" name="terms"> <span>I agree to the <a href="#" data-legal>Terms of Services</a> and <a href="#" data-legal>Privacy Policy</a></span></label>`:''}
   <p id="msg" class="pauth-msg" role="alert"></p>
   <button class="pauth-btn" id="authSubmit">${reg?'Register':'Login'}</button>
   <div class="pauth-or">Or</div>
   ${googleBtn}
   <p class="pauth-foot">${reg?'I already have an account? <a href="#/login">Login</a>':"I don't have an account? <a href=\"#/register\">Register</a>"}</p>
  </form></section></main>`;
 document.querySelectorAll('.pauth-eye').forEach(b=>b.onclick=()=>{const i=b.previousElementSibling;i.type=i.type==='password'?'text':'password';b.setAttribute('aria-label',i.type==='password'?'Show password':'Hide password');i.focus();});
 document.querySelectorAll('[data-legal]').forEach(a=>a.onclick=e=>e.preventDefault());
 $('#googleBtn').onclick=google;let otpToken='',cooldown=null;
 const msg=$('#msg'),submit=$('#authSubmit');
 const showMsg=(t,ok)=>{msg.textContent=t;msg.classList.toggle('ok',!!ok);};
 const startCooldown=()=>{let left=60;const btn=$('#resendOtp'),timer=$('#otpTimer');if(!btn)return;
  clearInterval(cooldown);btn.disabled=true;
  const tick=()=>{timer.textContent=left>0?`(${left}s)`:'';btn.disabled=left>0;if(left--<=0)clearInterval(cooldown);};tick();cooldown=setInterval(tick,1000);};
 const sendOtp=async(email)=>{const r=await fetch(window.PHARMACARE_OTP_BACKEND_URL+'/send-email-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(/firebase|auth\//i.test(j.error||'')?'Could not send the OTP. Please try again.':(j.error||'Could not send the OTP. Please try again.'));
  otpToken=j.token;$('#otpRow').hidden=false;submit.textContent='Verify OTP & Create Account';startCooldown();
  showMsg('OTP sent to your email (PharmaCare). Please enter the 6-digit code.',true);$('#otpInput').focus();};
 const forgot=$('#forgotLink');
 if(forgot)forgot.onclick=async e=>{e.preventDefault();const email=document.querySelector('[name=email]').value.trim().toLowerCase();
  const eErr=emailError(email);if(eErr){showMsg(eErr);return;}
  try{await sendPasswordResetEmail(auth,email);showMsg('Password reset email sent. Please check your inbox.',true);}
  catch(err){showMsg(friendlyAuthError(err));}};
 const resend=$('#resendOtp');
 if(resend)resend.onclick=async()=>{const email=document.querySelector('[name=email]').value.trim().toLowerCase();
  try{resend.disabled=true;await sendOtp(email);}catch(err){showMsg(friendlyAuthError(err));resend.disabled=false;}};
 $('#authForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);showMsg('');
  submit.disabled=true;const orig=submit.textContent;
  try{
   const eErr=emailError(f.get('email'));if(eErr)throw new Error(eErr);
   const email=String(f.get('email')).trim().toLowerCase();
   if(!reg){if(!f.get('password'))throw new Error('Enter your password.');
    await setPersistence(auth,f.get('remember')?browserLocalPersistence:browserSessionPersistence).catch(()=>{});
    submit.textContent='Logging in…';await signInWithEmailAndPassword(auth,email,f.get('password'));}
   else{const err=nameError(f.get('first'),'first name')||nameError(f.get('second'),'second name')||mobileError(f.get('mobile'))||passwordError(f.get('password'));if(err)throw new Error(err);
    if(f.get('password')!==f.get('confirm'))throw new Error('Passwords do not match.');
    if(!f.get('terms'))throw new Error('Please accept the Terms of Services and Privacy Policy.');
    if(!otpToken){submit.textContent='Sending OTP…';await sendOtp(email);return;}
    const code=String(f.get('otp')||'').trim();
    if(!/^\d{6}$/.test(code))throw new Error('Enter the 6-digit OTP sent to your email.');
    submit.textContent='Verifying…';
    const v=await fetch(window.PHARMACARE_OTP_BACKEND_URL+'/verify-email-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,code,token:otpToken})});
    if(!v.ok)throw new Error('The OTP you entered is wrong or expired. Please try again or resend a new code.');
    const r=await createUserWithEmailAndPassword(auth,email,f.get('password'));
    await updateProfile(r.user,{displayName:f.get('first')+' '+f.get('second')});
    await setDoc(doc(db,'users',r.user.uid),{firstName:f.get('first'),secondName:f.get('second'),mobile:f.get('mobile'),email:f.get('email'),provider:'email-otp',createdAt:serverTimestamp()});
   }
   location.hash='#/dashboard';
  }catch(err){const c=String(err?.code||'');if(c.includes('email-already-in-use')||c.includes('credential-already-in-use')){msg.classList.remove('ok');msg.innerHTML='This email is already registered. <a href="#/login">Please sign in instead.</a>';}else showMsg(friendlyAuthError(err));}
  finally{submit.disabled=false;submit.textContent=otpToken&&reg?'Verify OTP & Create Account':orig;}};
}
function shell(title,html){document.body.className='app-body';$('#sidebar').hidden=false;$('#userMenu').hidden=false;
 $('#userName').textContent=user.displayName||'PharmaCare user';$('#userEmail').textContent=user.email;
 document.querySelectorAll('#nav a').forEach(a=>a.classList.toggle('active',a.hash===location.hash));
 $('#app').innerHTML=`<div class="page-heading"><h1>${title}</h1></div>${html}`;}

const settingsObj=()=>cache.settings.find(x=>x.id==='pharmacy')||{};
const dateOf=v=>{try{const d=v?.toDate?v.toDate():new Date(v);return isNaN(d)?null:d;}catch{return null;}};
const batchesOf=m=>Array.isArray(m.batches)&&m.batches.length?m.batches:[{batchNumber:m.batchNumber||'',manufacturingDate:m.manufacturingDate||'',expiryDate:m.expiryDate||'',unitCost:Number(m.purchasePrice||0),quantity:Number(m.quantity||0)}];
const saleCost=s=>(s.items||[]).reduce((a,i)=>a+Number(i.qty||0)*Number(i.unitCost??i.purchasePrice??0),0);
const saleProfit=s=>Number(s.subtotal??s.total??0)-Number(s.discount||0)-saleCost(s);
async function imageData(file,maxMB){if(!file||!file.size)return'';if(file.size>maxMB*1048576)throw new Error('Image must be under '+maxMB+' MB.');
 return await new Promise((res,rej)=>{const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{const c=document.createElement('canvas'),sc=Math.min(1,600/Math.max(img.width,img.height));c.width=img.width*sc;c.height=img.height*sc;c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);res(c.toDataURL('image/jpeg',.82));};img.onerror=rej;img.src=url;});}
function dashboard(){
 const now=new Date(),active=cache.medicines.filter(m=>m.isActive!==false);
 const inMonth=s=>{const d=dateOf(s.createdAt);return d&&d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear();};
 const today=s=>{const d=dateOf(s.createdAt);return d&&d.toDateString()===now.toDateString();};
 const low=active.filter(m=>Number(m.quantity)<=Number(m.lowStockThreshold??10));
 const exp=active.filter(m=>batchesOf(m).some(b=>b.expiryDate&&new Date(b.expiryDate)<now));
 const near=active.filter(m=>batchesOf(m).some(b=>b.expiryDate&&new Date(b.expiryDate)>=now&&new Date(b.expiryDate)<new Date(Date.now()+90*864e5)));
 const top={};cache.sales.forEach(s=>(s.items||[]).forEach(i=>{top[i.name]=top[i.name]||{units:0,total:0};top[i.name].units+=Number(i.qty||0);top[i.name].total+=Number(i.qty||0)*Number(i.unitPrice||0);}));
 const cards=[['Total medicines',active.length],['Stock units',active.reduce((a,m)=>a+Number(m.quantity||0),0)],["Today's revenue",money(cache.sales.filter(today).reduce((a,s)=>a+Number(s.total||0)-Number(s.taxAmount||0),0))],['Monthly revenue',money(cache.sales.filter(inMonth).reduce((a,s)=>a+Number(s.total||0)-Number(s.taxAmount||0),0))],['Estimated profit',money(cache.sales.filter(inMonth).reduce((a,s)=>a+saleProfit(s),0))],['Low-stock medicines',low.length],['Medicines with expired stock',exp.length],['Near-expiry medicines',near.length],['Active suppliers',cache.suppliers.filter(x=>x.isActive!==false).length],['Customers',cache.customers.length]];
 shell('Dashboard',`<p>Better care starts with a clear view.</p><section class="card-grid dashboard-stats">${cards.map(c=>`<article class="card stat-card"><div class="stat-content"><span>${c[0]}</span><strong>${c[1]}</strong></div></article>`).join('')}</section>
 <section class="form-card"><h2>Recent sales</h2><table><thead><tr><th>Invoice</th><th>Customer</th><th>Cashier</th><th>Date</th><th>Total</th></tr></thead><tbody>${cache.sales.slice(0,10).map(s=>`<tr><td>${esc(String(s.id).slice(0,8))}</td><td>${esc(s.customerName)}</td><td>${esc(s.cashier||'')}</td><td>${fmtDate(s.createdAt)}</td><td>${money(s.total)}</td></tr>`).join('')||'<tr><td colspan="5">No sale yet</td></tr>'}</tbody></table></section>
 <section class="form-card"><h2>Low-stock alerts</h2><table><thead><tr><th>Medicine</th><th>Stock</th><th>Threshold</th></tr></thead><tbody>${low.map(m=>`<tr><td>${esc(m.name)}</td><td>${esc(m.quantity)} ${esc(m.unit||'')}</td><td>${esc(m.lowStockThreshold??10)}</td></tr>`).join('')||'<tr><td colspan="3">No low-stock alerts</td></tr>'}</tbody></table></section>
 <section class="form-card"><h2>Expiry alerts</h2><table><thead><tr><th>Medicine</th><th>Batch</th><th>Expiry</th><th>Stock</th></tr></thead><tbody>${active.flatMap(m=>batchesOf(m).filter(b=>b.expiryDate&&new Date(b.expiryDate)<new Date(Date.now()+90*864e5)).map(b=>`<tr><td>${esc(m.name)}</td><td>${esc(b.batchNumber)}</td><td>${esc(b.expiryDate)}</td><td>${esc(b.quantity)}</td></tr>`)).join('')||'<tr><td colspan="4">No expiry alerts</td></tr>'}</tbody></table></section>
 <section class="form-card"><h2>Top-selling medicines</h2><table><thead><tr><th>Medicine</th><th>Units sold</th><th>Revenue</th></tr></thead><tbody>${Object.entries(top).sort((a,b)=>b[1].units-a[1].units).slice(0,10).map(([n,v])=>`<tr><td>${esc(n)}</td><td>${v.units}</td><td>${money(v.total)}</td></tr>`).join('')||'<tr><td colspan="3">No sale yet</td></tr>'}</tbody></table></section>
 <section class="form-card"><h2>Weekly sales</h2><table><thead><tr><th>Date</th><th>Revenue</th></tr></thead><tbody>${[...Array(7)].map((_,i)=>{const d=new Date(Date.now()-(6-i)*864e5);return `<tr><td>${d.toLocaleDateString('en-PK')}</td><td>${money(cache.sales.filter(s=>dateOf(s.createdAt)?.toDateString()===d.toDateString()).reduce((a,s)=>a+Number(s.total||0),0))}</td></tr>`;}).join('')}</tbody></table></section>`);
}
function medicines(editId=''){
 const e=cache.medicines.find(m=>m.id===editId)||{},cats=['Tablets','Capsules','Syrups','Injections','Other'];
 shell('Medicines',`<section class="form-card"><h2>${editId?'Edit medicine':'Add medicine'} — Medicine management</h2><form id="medForm" class="form-grid">
 <p><label>Name</label><input name="name" required maxlength="150" value="${esc(e.name||'')}"></p>
 <p><label>Generic name</label><input name="genericName" value="${esc(e.genericName||'')}"></p>
 <p><label>Brand name</label><input name="brandName" value="${esc(e.brandName||'')}"></p>
 <p><label>Category</label><select name="category"><option value="">Uncategorized</option>${cats.map(c=>`<option ${e.category===c?'selected':''}>${c}</option>`).join('')}</select></p>
 <p><label>SKU</label><input name="sku" placeholder="Leave blank to generate automatically" value="${esc(e.sku||'')}"></p>
 <p><label>Barcode</label><input name="barcode" value="${esc(e.barcode||'')}"></p>
 <p><label>Medicine image (JPEG, PNG, or WebP; max 3 MB)</label><input type="file" name="image" accept="image/jpeg,image/png,image/webp">${e.imageData?`<img class="medicine-thumbnail" src="${e.imageData}" width="80">`:''}</p>
 <p><label>Description</label><textarea name="description" rows="3">${esc(e.description||'')}</textarea></p>
 <p><label>Unit</label><input name="unit" required value="${esc(e.unit||'unit')}"></p>
 <p><label>Purchase price per unit (kitne ki aayi)</label><input type="number" step="0.01" min="0" name="purchasePrice" required value="${esc(e.purchasePrice??0)}"></p>
 <p><label>Selling price per unit (kitne ki sale karni hai)</label><input type="number" step="0.01" min="0" name="unitPrice" required value="${esc(e.unitPrice??0)}"></p>
 <p><label>Low-stock threshold</label><input type="number" min="0" name="lowStockThreshold" required value="${esc(e.lowStockThreshold??10)}"></p>
 ${editId?`<p><label>Stock units</label><input value="${esc(e.quantity)}" readonly></p><p><label>Earliest batch expiry</label><input value="${esc(e.expiryDate||'Not set')}" readonly></p>`:`<p><label>Initial stock units</label><input type="number" min="0" name="quantity" value="0"></p>
 <p><label>Initial batch number</label><input name="batchNumber"></p>
 <p><label>Manufacturing date (optional)</label><input type="date" name="manufacturingDate" id="medMfg" max="${todayISO()}" value="${todayISO()}"></p>
 <p><label>Expiry date (optional)</label><input type="date" name="expiryDate" id="medExp"></p>`}
 <p><button class="button">${editId?'Save medicine':'Add medicine'}</button> ${editId?'<button type="button" id="cancelEdit">Cancel</button>':''}</p><p id="medMsg" class="error"></p></form></section>
 <section class="form-card"><p><label>Search name, generic, brand, barcode, or SKU</label><input id="medSearch" list="medSuggestions" autocomplete="off"><datalist id="medSuggestions">${cache.medicines.map(m=>`<option value="${esc(m.name)}">`).join('')}</datalist></p>
 <p><label>Category filter</label><select id="catFilter"><option value="">All categories</option>${cats.map(c=>`<option>${c}</option>`).join('')}</select></p>
 <div class="table-scroll"><table><thead><tr><th>Medicine</th><th>Category</th><th>SKU / barcode</th><th>Unit cost</th><th>Price</th><th>Profit/unit</th><th>Quantity</th><th>Stock</th><th>Batch</th><th>Manufactured</th><th>Earliest expiry</th><th>Actions</th></tr></thead><tbody id="medRows"></tbody></table></div></section>`);
 const render=()=>{const q=$('#medSearch').value.toLowerCase(),cat=$('#catFilter').value;
  $('#medRows').innerHTML=cache.medicines.filter(m=>(!cat||m.category===cat)&&[m.name,m.genericName,m.brandName,m.barcode,m.sku].join(' ').toLowerCase().includes(q)).map(m=>{const b=batchesOf(m)[0]||{};return `<tr><td>${m.imageData?`<img src="${m.imageData}" width="36"> `:''}${esc(m.name)}<br><small>${esc(m.genericName||'')} ${esc(m.brandName||'')}</small></td><td>${esc(m.category||'Uncategorized')}</td><td>${esc(m.sku)}<br>${esc(m.barcode||'')}</td><td>${money(m.purchasePrice)}</td><td>${money(m.unitPrice)}</td><td>${money(Number(m.unitPrice||0)-Number(m.purchasePrice||0))}</td><td>${esc(m.quantity)} ${esc(m.unit||'')}</td><td>${m.isActive===false?'Inactive':Number(m.quantity)<=Number(m.lowStockThreshold??10)?'Low stock':'In stock'}</td><td>${esc(b.batchNumber||m.batchNumber||'')}</td><td>${esc(b.manufacturingDate||m.manufacturingDate||'')}</td><td>${esc(b.expiryDate||m.expiryDate||'')}</td><td><button data-edit="${m.id}">Edit</button> <button data-deact="${m.id}">${m.isActive===false?'Activate':'Deactivate'}</button> <button data-del="${m.id}">Delete</button></td></tr>`;}).join('')||'<tr><td colspan="12">No medicine found</td></tr>';
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>medicines(b.dataset.edit));
  document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{const gone=cache.medicines.find(m=>m.id===b.dataset.del);cache.medicines=cache.medicines.filter(m=>m.id!==b.dataset.del);render();deleteDoc(doc(db,'medicines',b.dataset.del)).catch(()=>{cache.medicines.push(gone);render();alert('Could not delete. Check your connection and try again.');});});
  document.querySelectorAll('[data-deact]').forEach(b=>b.onclick=()=>{const m=cache.medicines.find(x=>x.id===b.dataset.deact);m.isActive=m.isActive===false;render();updateDoc(doc(db,'medicines',m.id),{isActive:m.isActive}).catch(()=>{m.isActive=!m.isActive;render();});});};
 render();$('#medSearch').oninput=debounce(render);$('#catFilter').onchange=render;
 const ce=$('#cancelEdit');if(ce)ce.onclick=()=>medicines();
 linkDates($('#medMfg'),$('#medExp'));
 $('#medForm').onsubmit=async ev=>{ev.preventDefault();const f=new FormData(ev.target);
  try{const o={name:f.get('name'),genericName:f.get('genericName'),brandName:f.get('brandName'),category:f.get('category'),sku:f.get('sku')||('MED-'+Date.now().toString(36).toUpperCase()),barcode:f.get('barcode'),description:f.get('description'),unit:f.get('unit'),purchasePrice:Number(f.get('purchasePrice')),unitPrice:Number(f.get('unitPrice')),lowStockThreshold:Number(f.get('lowStockThreshold'))};
  if(cache.medicines.some(m=>m.id!==editId&&((o.barcode&&m.barcode===o.barcode)||m.sku===o.sku)))throw new Error('SKU or barcode already exists.');
  const img=await imageData(f.get('image'),3);if(img)o.imageData=img;
  if(editId){await updateDoc(doc(db,'medicines',editId),o);Object.assign(e,o);logActivity('Medicine updated',o.name);}
  else{const dErr=datePairError(f.get('manufacturingDate'),f.get('expiryDate'));if(dErr)throw new Error(dErr);
   o.quantity=Number(f.get('quantity')||0);o.batchNumber=f.get('batchNumber');o.manufacturingDate=f.get('manufacturingDate');o.expiryDate=f.get('expiryDate');o.isActive=true;
   o.batches=[{batchNumber:o.batchNumber,manufacturingDate:o.manufacturingDate,expiryDate:o.expiryDate,unitCost:o.purchasePrice,quantity:o.quantity}];
   const ref=await addDoc(collection(db,'medicines'),{...o,createdAt:serverTimestamp()});cache.medicines.push({id:ref.id,...o});logActivity('Medicine added',o.name);}
  medicines();}catch(err){$('#medMsg').textContent=err.message;}};}
function sales(){let items=[];const st=settingsObj(),taxRate=Number(st.taxRate||0);
 shell('Sales & billing',`<section class="form-card pos-card"><h2>Create a bill</h2><form id="saleForm" class="form-grid">
 <p><label>Customer record (optional)</label><select name="customerId"><option value="">Walk-in customer</option>${cache.customers.map(c=>`<option value="${c.id}">${esc(c.name)}${c.phone?' · '+esc(c.phone):''}</option>`).join('')}</select></p>
 <p><label>Walk-in name (optional)</label><input name="customer" value="Walk-in"></p>
 <p><label>Search medicine or scan barcode</label><input id="saleMed" list="saleSuggestions" autocomplete="off" placeholder="Type a medicine name or scan its barcode"><datalist id="saleSuggestions">${cache.medicines.filter(m=>m.isActive!==false).flatMap(m=>[`<option value="${esc(m.name)}">`,m.barcode?`<option value="${esc(m.barcode)}">`:'']).join('')}</datalist></p>
 <p><label>Quantity</label><input type="number" id="saleQty" value="1" min="1"></p>
 <p><button type="button" class="button" id="addItem">Add line</button></p>
 <div id="items" class="form-grid-full"></div>
 <p><label>Discount amount</label><input type="number" step="0.01" min="0" name="discount" id="discount" value="0"></p>
 <p><label>Payment method</label><select name="method"><option>Cash</option><option>Card</option><option>Easypaisa</option><option>JazzCash</option><option>Mobile</option></select></p>
 <p>Subtotal: <span id="subTotal">${money(0)}</span><br>Tax (${taxRate}%): <span id="taxAmt">${money(0)}</span><br><strong>Total: <span id="saleTotal">${money(0)}</span></strong></p>
 <p><button class="button">Complete sale</button></p></form></section><div id="billArea"></div>
 <section class="form-card"><h2>Recent sales</h2><table><thead><tr><th>Invoice</th><th>Customer</th><th>Cashier</th><th>Date</th><th>Discount</th><th>Tax</th><th>Profit</th><th>Method</th><th>Total</th></tr></thead><tbody>
 ${cache.sales.slice(0,100).map(s=>`<tr><td>${esc(String(s.id).slice(0,8))}</td><td>${esc(s.customerName)}</td><td>${esc(s.cashier||'')}</td><td>${fmtDate(s.createdAt)}</td><td>${money(s.discount)}</td><td>${money(s.taxAmount)}</td><td>${money(saleProfit(s))}</td><td>${esc(s.paymentMethod)}</td><td>${money(s.total)}</td></tr>`).join('')||'<tr><td colspan="9">No sale yet</td></tr>'}</tbody></table></section>`);
 const totals=()=>{const sub=items.reduce((a,i)=>a+i.qty*i.unitPrice,0),disc=Math.min(sub,Number($('#discount').value||0)),tax=(sub-disc)*taxRate/100;return{sub,disc,tax,total:sub-disc+tax};};
 const draw=()=>{const t=totals();$('#items').innerHTML=items.length?`<table><thead><tr><th>Medicine</th><th>Quantity</th><th>Unit price</th><th>Line total</th><th></th></tr></thead><tbody>${items.map((i,x)=>`<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td>${money(i.unitPrice)}</td><td>${money(i.qty*i.unitPrice)}</td><td><button type="button" data-x="${x}">Remove</button></td></tr>`).join('')}</tbody></table>`:'';
  $('#subTotal').textContent=money(t.sub);$('#taxAmt').textContent=money(t.tax);$('#saleTotal').textContent=money(t.total);
  document.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>{items.splice(b.dataset.x,1);draw();});};
 $('#discount').oninput=debounce(draw,60);
 $('#addItem').onclick=()=>{const v=$('#saleMed').value,m=cache.medicines.find(x=>x.isActive!==false&&(x.name===v||x.barcode===v));if(!m)return alert('Select medicine from suggestions');
  const qty=Number($('#saleQty').value);if(qty>Number(m.quantity))return alert('Only '+m.quantity+' in stock');
  items.push({medicineId:m.id,name:m.name,qty,unitPrice:Number(m.unitPrice),unitCost:Number(m.purchasePrice||0)});draw();};
 $('#saleForm').onsubmit=async e=>{e.preventDefault();if(!items.length)return alert('Add at least one item');
  const f=new FormData(e.target),t=totals(),method=f.get('method'),cust=cache.customers.find(c=>c.id===f.get('customerId')),customer=cust?cust.name:(f.get('customer')||'Walk-in');
  const saleObj={customerId:f.get('customerId')||'',customerName:customer,items,subtotal:t.sub,discount:t.disc,taxRate,taxAmount:t.tax,total:t.total,paymentMethod:method,cashier:user.displayName||user.email,createdBy:user.uid,createdAt:serverTimestamp()};
  const sale=await addDoc(collection(db,'sales'),saleObj);
  const pay=await addDoc(collection(db,'payments'),{saleId:sale.id,customerName:customer,method,amount:t.total,createdAt:serverTimestamp()});
  await Promise.all(items.map(async i=>{const m=cache.medicines.find(x=>x.id===i.medicineId);if(!m)return;m.quantity=Math.max(0,Number(m.quantity)-i.qty);
   const mv={medicineId:m.id,medicineName:m.name,change:-i.qty,type:'sale',batch:'',reason:'Sale '+sale.id.slice(0,8),reference:'sale:'+sale.id,staff:user.email,createdAt:serverTimestamp()};
   const[,r]=await Promise.all([updateDoc(doc(db,'medicines',m.id),{quantity:m.quantity}),addDoc(collection(db,'inventoryMovements'),mv)]);
   cache.inventoryMovements.unshift({id:r.id,...mv,createdAt:new Date()});}));
  cache.sales.unshift({id:sale.id,...saleObj,createdAt:new Date()});cache.payments.unshift({id:pay.id,saleId:sale.id,customerName:customer,method,amount:t.total});
  logActivity('Sale completed',customer+' '+money(t.total));
  $('#billArea').innerHTML=`<section class="bill" id="billPrint">${st.logoData?`<img src="${st.logoData}" width="70">`:''}<h2 contenteditable="true">${esc(st.pharmacyName||'PharmaCare')}</h2>
   <p contenteditable="true">${esc(st.address||'')} ${esc(st.phone||'')}</p>
   <p>Invoice: ${sale.id.slice(0,8)}<br>Customer: <span contenteditable="true">${esc(customer)}</span><br>Payment: <span contenteditable="true">${esc(method)}</span></p>
   <table><thead><tr><th>Medicine</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody>${items.map(i=>`<tr><td contenteditable="true">${esc(i.name)}</td><td contenteditable="true">${i.qty}</td><td contenteditable="true">${money(i.unitPrice)}</td><td>${money(i.qty*i.unitPrice)}</td></tr>`).join('')}</tbody></table>
   <p>Subtotal: ${money(t.sub)}<br>Discount: ${money(t.disc)}<br>Tax: ${money(t.tax)}<br><strong>Grand total: <span contenteditable="true">${money(t.total)}</span></strong></p>
   <p contenteditable="true">${esc(st.invoiceFooter||'Thank you for your visit.')}</p></section><p><button class="button" onclick="window.print()">Print invoice</button></p>`;
  items=[];draw();};}
function customersPage(editId=''){const e=cache.customers.find(c=>c.id===editId)||{};
 shell('Customers',`<section class="form-card"><h2>${editId?'Edit customer':'Customer records'}</h2><form id="custForm" class="form-grid">
 <p><label>Name</label><input name="name" required value="${esc(e.name||'')}"></p><p><label>Phone</label><input name="phone" value="${esc(e.phone||'')}"></p>
 <p><label>Email</label><input type="email" name="email" value="${esc(e.email||'')}"></p><p><label>Address</label><input name="address" value="${esc(e.address||'')}"></p>
 <p><button class="button">${editId?'Save customer':'Add customer'}</button></p></form></section>
 <section class="form-card"><p><label>Search customers</label><input id="custSearch" placeholder="Search name, phone, or email"></p>
 <table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Address</th><th>Purchases</th><th>Total spent</th><th>Actions</th></tr></thead><tbody id="custRows"></tbody></table></section>
 ${editId?`<section class="form-card"><h2>Purchase history</h2><table><thead><tr><th>Invoice</th><th>Date</th><th>Customer name on sale</th><th>Total</th></tr></thead><tbody>${cache.sales.filter(s=>s.customerId===editId||s.customerName===e.name).map(s=>`<tr><td>${esc(String(s.id).slice(0,8))}</td><td>${fmtDate(s.createdAt)}</td><td>${esc(s.customerName)}</td><td>${money(s.total)}</td></tr>`).join('')||'<tr><td colspan="4">No purchase yet</td></tr>'}</tbody></table></section>`:''}`);
 const render=()=>{const q=$('#custSearch').value.toLowerCase();$('#custRows').innerHTML=cache.customers.filter(c=>[c.name,c.phone,c.email].join(' ').toLowerCase().includes(q)).map(c=>{const ss=cache.sales.filter(s=>s.customerId===c.id||s.customerName===c.name);return `<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td>${esc(c.address)}</td><td>${ss.length}</td><td>${money(ss.reduce((a,s)=>a+Number(s.total||0),0))}</td><td><button data-edit="${c.id}">Edit</button> <button data-del="${c.id}">Delete</button></td></tr>`;}).join('')||'<tr><td colspan="7">No customer found</td></tr>';
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>customersPage(b.dataset.edit));
  document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{const gone=cache.customers.find(c=>c.id===b.dataset.del);cache.customers=cache.customers.filter(c=>c.id!==b.dataset.del);render();deleteDoc(doc(db,'customers',b.dataset.del)).catch(()=>{cache.customers.push(gone);render();alert('Could not delete. Check your connection and try again.');});});};
 render();$('#custSearch').oninput=debounce(render);
 $('#custForm').onsubmit=async ev=>{ev.preventDefault();const f=new FormData(ev.target),o={name:f.get('name'),phone:f.get('phone'),email:f.get('email'),address:f.get('address')};
  if(editId){await updateDoc(doc(db,'customers',editId),o);Object.assign(e,o);}else{const r=await addDoc(collection(db,'customers'),{...o,createdAt:serverTimestamp()});cache.customers.push({id:r.id,...o});}
  logActivity(editId?'Customer updated':'Customer added',o.name);customersPage();};}
function suppliersPage(editId=''){const e=cache.suppliers.find(c=>c.id===editId)||{};
 shell('Suppliers',`<section class="form-card"><h2>${editId?'Edit supplier':'Supplier management'}</h2><form id="supForm" class="form-grid">
 <p><label>Supplier name</label><input name="name" required value="${esc(e.name||'')}"></p>
 <p><label>Contact person</label><input name="contactPerson" value="${esc(e.contactPerson||e.contact||'')}"></p>
 <p><label>Phone</label><input name="phone" value="${esc(e.phone||'')}"></p><p><label>Email</label><input type="email" name="email" value="${esc(e.email||'')}"></p>
 <p><label>Address</label><input name="address" value="${esc(e.address||'')}"></p>
 <p><button class="button">${editId?'Save supplier':'Add supplier'}</button></p></form></section>
 <section class="form-card"><p><label>Search suppliers</label><input id="supSearch" placeholder="Search name, contact, phone, or email"></p>
 <table><thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>Email</th><th>Address</th><th>Status</th><th>Actions</th></tr></thead><tbody id="supRows"></tbody></table></section>`);
 const render=()=>{const q=$('#supSearch').value.toLowerCase();$('#supRows').innerHTML=cache.suppliers.filter(c=>[c.name,c.contactPerson,c.contact,c.phone,c.email].join(' ').toLowerCase().includes(q)).map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.contactPerson||c.contact)}</td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td>${esc(c.address)}</td><td>${c.isActive===false?'Inactive':'Active'}</td><td><button data-edit="${c.id}">Edit</button> <button data-deact="${c.id}">${c.isActive===false?'Activate':'Deactivate'}</button> <button data-del="${c.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="7">No supplier found</td></tr>';
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>suppliersPage(b.dataset.edit));
  document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{const gone=cache.suppliers.find(c=>c.id===b.dataset.del);cache.suppliers=cache.suppliers.filter(c=>c.id!==b.dataset.del);render();deleteDoc(doc(db,'suppliers',b.dataset.del)).catch(()=>{cache.suppliers.push(gone);render();alert('Could not delete. Check your connection and try again.');});});
  document.querySelectorAll('[data-deact]').forEach(b=>b.onclick=()=>{const c=cache.suppliers.find(x=>x.id===b.dataset.deact);c.isActive=c.isActive===false;render();updateDoc(doc(db,'suppliers',c.id),{isActive:c.isActive}).catch(()=>{c.isActive=!c.isActive;render();});});};
 render();$('#supSearch').oninput=debounce(render);
 $('#supForm').onsubmit=async ev=>{ev.preventDefault();const f=new FormData(ev.target),o={name:f.get('name'),contactPerson:f.get('contactPerson'),contact:f.get('contactPerson'),phone:f.get('phone'),email:f.get('email'),address:f.get('address')};
  if(editId){await updateDoc(doc(db,'suppliers',editId),o);Object.assign(e,o);}else{o.isActive=true;const r=await addDoc(collection(db,'suppliers'),{...o,createdAt:serverTimestamp()});cache.suppliers.push({id:r.id,...o});}
  logActivity(editId?'Supplier updated':'Supplier added',o.name);suppliersPage();};}
function wallet(){const methods=['Cash','Card','Easypaisa','JazzCash','Mobile'];
 shell('Wallet',`<section class="card-grid">${methods.map(m=>{const rows=cache.payments.filter(p=>p.method===m);
  return `<div class="card">${m}<strong>${money(rows.reduce((s,p)=>s+Number(p.amount||0),0))}</strong><small>${rows.length} payments</small></div>`;}).join('')}</section>
 <section class="form-card"><h2>Recent payments</h2><table><thead><tr><th>Customer</th><th>Method</th><th>Amount</th><th>Date</th></tr></thead><tbody>
 ${cache.payments.slice(0,100).map(p=>`<tr><td>${esc(p.customerName||'Walk-in')}</td><td>${esc(p.method)}</td><td>${money(p.amount)}</td><td>${fmtDate(p.createdAt)}</td></tr>`).join('')||'<tr><td colspan="4">No payment yet</td></tr>'}
 </tbody></table></section>`);}
function reports(){
 const end=new Date(),start=new Date(Date.now()-29*864e5),iso=isoLocal;
 shell('Reports',`<section class="form-card"><form id="repForm" class="form-grid">
 <p><label>Start date</label><input type="date" name="start" value="${iso(start)}" required></p>
 <p><label>End date</label><input type="date" name="end" value="${iso(end)}" required></p>
 <p><button class="button">Run reports</button> <button type="button" class="button secondary" onclick="window.print()">Print / save as PDF</button></p></form>
 <p id="exports"></p></section><div id="repBody"></div>`);
 const run=()=>{const f=new FormData($('#repForm'));if(f.get('start')&&f.get('end')&&f.get('start')>f.get('end')){$('#repBody').innerHTML='<section class="form-card"><p>Start date must be before the end date.</p></section>';return;}
  const from=new Date(f.get('start')+'T00:00:00'),to=new Date(f.get('end')+'T23:59:59');
  const inR=x=>{const d=dateOf(x.createdAt);return d&&d>=from&&d<=to;};
  const salesR=cache.sales.filter(inR),purR=cache.purchases.filter(inR);
  const group=(rows,key)=>{const g={};rows.forEach(r=>{const d=dateOf(r.createdAt);if(!d)return;const k=key(d);g[k]=g[k]||{n:0,total:0,cost:0,profit:0};g[k].n++;g[k].total+=Number(r.total||0);g[k].cost+=saleCost(r);g[k].profit+=saleProfit(r);});return Object.entries(g).sort();};
  const daily=group(salesR,d=>iso(d)),weekly=group(salesR,d=>{const w=new Date(d);w.setDate(d.getDate()-d.getDay());return iso(w);}),monthly=group(salesR,d=>iso(d).slice(0,7)),yearly=group(salesR,d=>String(d.getFullYear()));
  const top={};salesR.forEach(s=>(s.items||[]).forEach(i=>{top[i.name]=top[i.name]||{units:0,total:0};top[i.name].units+=Number(i.qty||0);top[i.name].total+=Number(i.qty||0)*Number(i.unitPrice||0);}));
  const bySup={};purR.forEach(p=>{bySup[p.supplier]=bySup[p.supplier]||{n:0,total:0};bySup[p.supplier].n++;bySup[p.supplier].total+=Number(p.total||0);});
  const byMethod={};cache.payments.filter(inR).forEach(p=>byMethod[p.method]=(byMethod[p.method]||0)+Number(p.amount||0));
  const tbl=(title,heads,rows)=>`<section class="form-card"><h2>${title}</h2><div class="table-scroll"><table><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')||`<tr><td colspan="${heads.length}">No data in this period</td></tr>`}</tbody></table></div></section>`;
  $('#repBody').innerHTML=`<section class="card-grid"><div class="card">Total sales<strong>${salesR.length}</strong></div>
   <div class="card">Total collected<strong>${money(salesR.reduce((a,s)=>a+Number(s.total||0),0))}</strong></div>
   <div class="card">Estimated cost<strong>${money(salesR.reduce((a,s)=>a+saleCost(s),0))}</strong></div>
   <div class="card">Estimated profit<strong>${money(salesR.reduce((a,s)=>a+saleProfit(s),0))}</strong></div>
   <div class="card">Purchases<strong>${money(purR.reduce((a,p)=>a+Number(p.total||0),0))}</strong></div></section>`
   +tbl('Daily sales',['Date','Transactions','Total sales'],daily.map(([k,v])=>`<tr><td>${k}</td><td>${v.n}</td><td>${money(v.total)}</td></tr>`))
   +tbl('Weekly sales',['Week','Transactions','Total collected'],weekly.map(([k,v])=>`<tr><td>${k}</td><td>${v.n}</td><td>${money(v.total)}</td></tr>`))
   +tbl('Monthly sales',['Month','Transactions','Total sales'],monthly.map(([k,v])=>`<tr><td>${k}</td><td>${v.n}</td><td>${money(v.total)}</td></tr>`))
   +tbl('Yearly sales',['Year','Transactions','Total collected'],yearly.map(([k,v])=>`<tr><td>${k}</td><td>${v.n}</td><td>${money(v.total)}</td></tr>`))
   +tbl('Estimated profit by day',['Date','Invoices','Net sales','Estimated cost','Estimated profit'],daily.map(([k,v])=>`<tr><td>${k}</td><td>${v.n}</td><td>${money(v.total)}</td><td>${money(v.cost)}</td><td>${money(v.profit)}</td></tr>`))
   +tbl('Top-selling medicines',['Medicine','Units sold','Sales total'],Object.entries(top).sort((a,b)=>b[1].units-a[1].units).map(([n,v])=>`<tr><td>${esc(n)}</td><td>${v.units}</td><td>${money(v.total)}</td></tr>`))
   +tbl('Purchases by supplier',['Supplier','Purchases','Total spend'],Object.entries(bySup).map(([n,v])=>`<tr><td>${esc(n)}</td><td>${v.n}</td><td>${money(v.total)}</td></tr>`))
   +tbl('Payment by method',['Method','Total'],Object.entries(byMethod).map(([n,v])=>`<tr><td>${esc(n)}</td><td>${money(v)}</td></tr>`))
   +tbl('Expired and near-expiry batches (within 90 days)',['Medicine','Batch','Quantity','Expiry date','Status'],cache.medicines.flatMap(m=>batchesOf(m).filter(b=>b.expiryDate&&new Date(b.expiryDate)<new Date(Date.now()+90*864e5)).map(b=>`<tr><td>${esc(m.name)}</td><td>${esc(b.batchNumber)}</td><td>${esc(b.quantity)}</td><td>${esc(b.expiryDate)}</td><td>${new Date(b.expiryDate)<new Date()?'Expired':'Near expiry'}</td></tr>`)));
  const csv=(name,rows)=>{const blob=new Blob([rows.map(r=>r.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\n')],{type:'text/csv'});return `<a class="button secondary" download="${name}.csv" href="${URL.createObjectURL(blob)}">${name} Excel / CSV</a> `;};
  $('#exports').innerHTML=csv('Sales',[['Invoice','Customer','Date','Subtotal','Discount','Tax','Total','Method'],...salesR.map(s=>[s.id,s.customerName,fmtDate(s.createdAt),s.subtotal,s.discount,s.taxAmount,s.total,s.paymentMethod])])
   +csv('Purchases',[['Supplier','Medicine','Qty','Unit cost','Total','Date'],...purR.map(p=>[p.supplier,p.medicineName||(p.items||[]).map(i=>i.medicineName).join('; '),p.quantity,p.unitCost,p.total,fmtDate(p.createdAt)])])
   +csv('Profit',[['Date','Invoices','Net sales','Estimated cost','Estimated profit'],...daily.map(([k,v])=>[k,v.n,v.total,v.cost,v.profit])])
   +csv('Inventory',[['Medicine','SKU','Barcode','Category','Purchase price','Selling price','Quantity','Expiry'],...cache.medicines.map(m=>[m.name,m.sku,m.barcode,m.category,m.purchasePrice,m.unitPrice,m.quantity,m.expiryDate])]);};
 run();$('#repForm').onsubmit=e=>{e.preventDefault();run();};}

async function logActivity(action,details){try{const o={action,details,staff:user?.email||'',createdAt:serverTimestamp()};const r=await addDoc(collection(db,'activityLogs'),o);cache.activityLogs.unshift({id:r.id,...o,createdAt:new Date()});}catch(e){console.warn(e);}}
const fmtDate=v=>{try{const d=v?.toDate?v.toDate():new Date(v);return isNaN(d)?'':d.toLocaleString('en-PK');}catch{return'';}};
function inventory(){
 shell('Inventory',`<section class="form-card"><h2>Adjust inventory</h2><form id="invForm" class="form-grid">
 <p><label>Medicine</label><select name="medicine" id="invMed">${cache.medicines.map(m=>`<option value="${m.id}">${esc(m.name)} (qty ${esc(m.quantity)})</option>`).join('')}</select></p>
 <p><label>Quantity change (+ or -)</label><input type="number" name="change" required></p>
 <p><label>Existing batch (for reductions)</label><select name="existingBatch" id="invBatch"></select></p>
 <p><label>New batch number (for additions)</label><input name="batch"></p>
 <p><label>Manufacturing date (optional)</label><input type="date" name="manufacturing" id="invMfg" max="${todayISO()}"></p>
 <p><label>Expiry date (optional)</label><input type="date" name="expiry" id="invExp"></p>
 <p><label>Reason</label><input name="reason" placeholder="Stock received / damaged / correction"></p>
 <p><button class="button">Save adjustment</button></p></form></section>
 <section class="form-card"><h2>Current inventory</h2><p><label>Search inventory by medicine, SKU, barcode, or batch</label><input id="invSearch" placeholder="Search medicine, SKU, barcode, or batch"></p>
 <div class="table-scroll"><table><thead><tr><th>Medicine</th><th>SKU / barcode</th><th>Batch</th><th>Batch units</th><th>Medicine total</th><th>Unit cost</th><th>Selling price</th><th>Manufactured</th><th>Expires</th><th>Status</th></tr></thead><tbody id="invRows"></tbody></table></div></section>
 <section class="form-card"><h2>Recent stock movements</h2><div class="table-scroll"><table><thead><tr><th>Date</th><th>Medicine</th><th>Type</th><th>Change</th><th>Batch</th><th>Reference</th><th>Reason</th><th>Staff</th></tr></thead><tbody>
 ${cache.inventoryMovements.slice(0,100).map(r=>`<tr><td>${fmtDate(r.createdAt)}</td><td>${esc(r.medicineName)}</td><td>${esc(r.type||'adjustment')}</td><td>${esc(r.change)}</td><td>${esc(r.batch)}</td><td>${esc(r.reference||'')}</td><td>${esc(r.reason)}</td><td>${esc(r.staff)}</td></tr>`).join('')||'<tr><td colspan="8">No stock movement yet</td></tr>'}
 </tbody></table></div></section>`);
 const fillBatches=()=>{const m=cache.medicines.find(x=>x.id===$('#invMed').value);$('#invBatch').innerHTML='<option value="">Create new batch for addition</option>'+(m?batchesOf(m).map(b=>`<option value="${esc(b.batchNumber)}">${esc(b.batchNumber||'No batch')} — ${esc(b.quantity)} units, expires ${esc(b.expiryDate||'—')}</option>`).join(''):'');};
 fillBatches();$('#invMed').onchange=fillBatches;linkDates($('#invMfg'),$('#invExp'));
 const render=q=>{$('#invRows').innerHTML=cache.medicines.flatMap(m=>batchesOf(m).map(b=>({m,b}))).filter(({m,b})=>[m.name,m.sku,m.barcode,b.batchNumber].join(' ').toLowerCase().includes(q.toLowerCase())).map(({m,b})=>`<tr><td>${esc(m.name)}</td><td>${esc(m.sku)}<br>${esc(m.barcode||'')}</td><td>${esc(b.batchNumber)}</td><td>${esc(b.quantity)}</td><td>${esc(m.quantity)}</td><td>${money(b.unitCost??m.purchasePrice)}</td><td>${money(m.unitPrice)}</td><td>${esc(b.manufacturingDate||'')}</td><td>${esc(b.expiryDate||'')}</td><td>${b.expiryDate&&new Date(b.expiryDate)<new Date()?'Expired':Number(m.quantity)<=Number(m.lowStockThreshold??10)?'Low stock':'In stock'}</td></tr>`).join('')||'<tr><td colspan="10">No medicine found</td></tr>';};
 render('');$('#invSearch').oninput=debounce(e=>render(e.target.value));
 $('#invForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),m=cache.medicines.find(x=>x.id===f.get('medicine'));if(!m)return alert('Add a medicine first');
  const dErr=datePairError(f.get('manufacturing'),f.get('expiry'));if(dErr)return alert(dErr);
  const change=Number(f.get('change')),qty=Math.max(0,Number(m.quantity||0)+change);
  let batches=batchesOf(m).map(b=>({...b}));const batchNo=f.get('batch')||f.get('existingBatch')||m.batchNumber||'';
  let b=batches.find(x=>x.batchNumber===batchNo);
  if(!b){b={batchNumber:batchNo,manufacturingDate:f.get('manufacturing'),expiryDate:f.get('expiry'),unitCost:Number(m.purchasePrice||0),quantity:0};batches.push(b);}
  b.quantity=Math.max(0,Number(b.quantity||0)+change);if(f.get('manufacturing'))b.manufacturingDate=f.get('manufacturing');if(f.get('expiry'))b.expiryDate=f.get('expiry');
  await updateDoc(doc(db,'medicines',m.id),{quantity:qty,batches,expiryDate:b.expiryDate||m.expiryDate||'',manufacturingDate:b.manufacturingDate||m.manufacturingDate||'',batchNumber:batchNo});
  m.quantity=qty;m.batches=batches;
  const o={medicineId:m.id,medicineName:m.name,change,type:'adjustment',batch:batchNo,manufacturing:f.get('manufacturing'),expiry:f.get('expiry'),reason:f.get('reason'),reference:'manual',staff:user.email,createdAt:serverTimestamp()};
  const r=await addDoc(collection(db,'inventoryMovements'),o);cache.inventoryMovements.unshift({id:r.id,...o,createdAt:new Date()});
  logActivity('Inventory adjusted',m.name+' '+(change>0?'+':'')+change);inventory();};}
function purchases(){let lines=[{manufacturing:todayISO()}];
 const lineRow=(l,x)=>`<tr><td><select data-f="medicineId" data-x="${x}"><option value="">Select medicine</option>${cache.medicines.map(m=>`<option value="${m.id}" ${l.medicineId===m.id?'selected':''}>${esc(m.name)} (purchase ${money(m.purchasePrice)}, selling ${money(m.unitPrice)})</option>`).join('')}</select></td>
 <td><input type="number" min="1" data-f="quantity" data-x="${x}" value="${esc(l.quantity||1)}"></td>
 <td><input type="number" step="0.01" min="0" data-f="unitCost" data-x="${x}" value="${esc(l.unitCost??'')}"></td>
 <td><input data-f="batch" data-x="${x}" value="${esc(l.batch||'')}"></td>
 <td><input type="date" data-f="manufacturing" data-x="${x}" max="${todayISO()}" value="${esc(l.manufacturing||'')}"></td>
 <td><input type="date" data-f="expiry" data-x="${x}" min="${esc(l.manufacturing||'')}" value="${esc(l.expiry||'')}"></td>
 <td><button type="button" data-remove="${x}">Remove</button></td></tr>`;
 shell('Purchases',`<section class="form-card"><h2>Record purchase — Purchase management</h2><form id="purForm">
 <p><label>Supplier</label><select name="supplier" required><option value="">Select supplier</option>${cache.suppliers.filter(s=>s.isActive!==false).map(s=>`<option>${esc(s.name)}</option>`).join('')}</select></p>
 <div class="table-scroll"><table class="line-items"><thead><tr><th>Medicine</th><th>Quantity</th><th>Unit cost</th><th>Batch no.</th><th>Manufactured</th><th>Expiry</th><th></th></tr></thead><tbody id="purLines"></tbody></table></div>
 <p><button type="button" class="button secondary" id="addLine">Add line</button></p>
 <p><strong>Total: <span id="purTotal">${money(0)}</span></strong></p>
 <p><button class="button">Record purchase</button></p></form></section>
 <section class="form-card"><h2>Recent purchases</h2><div class="table-scroll"><table><thead><tr><th>Purchase</th><th>Supplier</th><th>Recorded by</th><th>Line items</th><th>Date</th><th>Total</th></tr></thead><tbody>
 ${cache.purchases.slice(0,100).map(r=>`<tr><td>${esc(String(r.id).slice(0,8))}</td><td>${esc(r.supplier)}</td><td>${esc(r.recordedBy)}</td><td>${esc((r.items||[{medicineName:r.medicineName,quantity:r.quantity}]).map(i=>i.medicineName+' x'+i.quantity).join(', '))}</td><td>${fmtDate(r.createdAt)}</td><td>${money(r.total)}</td></tr>`).join('')||'<tr><td colspan="6">No purchase yet</td></tr>'}
 </tbody></table></div></section>`);
 const total=()=>{$('#purTotal').textContent=money(lines.reduce((a,l)=>a+Number(l.quantity||1)*Number(l.unitCost||0),0));};
 const syncLine=el=>{const l=lines[el.dataset.x];if(!l)return;l[el.dataset.f]=el.value;
  if(el.dataset.f==='medicineId'){const m=cache.medicines.find(x=>x.id===el.value);
   if(m&&!l.unitCost){l.unitCost=m.purchasePrice;const c=document.querySelector(`[data-f="unitCost"][data-x="${el.dataset.x}"]`);if(c)c.value=m.purchasePrice;}}
  if(el.dataset.f==='manufacturing'){const x=document.querySelector(`[data-f="expiry"][data-x="${el.dataset.x}"]`);if(x)x.min=el.value||'';}
  if(el.dataset.f==='expiry'){const x=document.querySelector(`[data-f="manufacturing"][data-x="${el.dataset.x}"]`);if(x)x.max=el.value||todayISO();}
  total();};
 const draw=()=>{$('#purLines').innerHTML=lines.map(lineRow).join('');
  // Update state on input WITHOUT re-rendering: re-rendering closed the
  // date picker and made every click feel slow.
  document.querySelectorAll('[data-f]').forEach(el=>{el.addEventListener('input',()=>syncLine(el));el.addEventListener('change',()=>syncLine(el));});
  document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{lines.splice(b.dataset.remove,1);if(!lines.length)lines=[{manufacturing:todayISO()}];draw();});
  total();};
 draw();$('#addLine').onclick=()=>{lines.push({manufacturing:todayISO()});draw();const rows=document.querySelectorAll('#purLines [data-f="medicineId"]');rows[rows.length-1]?.focus();};
 $('#purForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);
  const items=lines.filter(l=>l.medicineId).map(l=>{const m=cache.medicines.find(x=>x.id===l.medicineId);return{medicineId:l.medicineId,medicineName:m.name,quantity:Number(l.quantity||1),unitCost:Number(l.unitCost||0),batch:l.batch||'',manufacturing:l.manufacturing||'',expiry:l.expiry||'',lineTotal:Number(l.quantity||1)*Number(l.unitCost||0)};});
  if(!items.length)return alert('Add at least one medicine line');
  for(const i of items){const dErr=datePairError(i.manufacturing,i.expiry);if(dErr)return alert(i.medicineName+': '+dErr);}
  const btn=e.target.querySelector('button:not([type=button])');if(btn){btn.disabled=true;btn.textContent='Saving…';}
  const total=items.reduce((a,i)=>a+i.lineTotal,0);
  const o={supplier:f.get('supplier'),items,medicineName:items[0].medicineName,quantity:items.reduce((a,i)=>a+i.quantity,0),unitCost:items[0].unitCost,total,recordedBy:user.email,createdAt:serverTimestamp()};
  const r=await addDoc(collection(db,'purchases'),o);cache.purchases.unshift({id:r.id,...o,createdAt:new Date()});
  for(const i of items){const m=cache.medicines.find(x=>x.id===i.medicineId);const batches=batchesOf(m).map(b=>({...b}));
   let b=batches.find(x=>x.batchNumber===i.batch&&i.batch);if(!b){b={batchNumber:i.batch,manufacturingDate:i.manufacturing,expiryDate:i.expiry,unitCost:i.unitCost,quantity:0};batches.push(b);}
   b.quantity=Number(b.quantity||0)+i.quantity;b.unitCost=i.unitCost;if(i.expiry)b.expiryDate=i.expiry;if(i.manufacturing)b.manufacturingDate=i.manufacturing;
   m.quantity=Number(m.quantity||0)+i.quantity;m.batches=batches;m.purchasePrice=i.unitCost;m.expiryDate=i.expiry||m.expiryDate;m.batchNumber=i.batch||m.batchNumber;
   await updateDoc(doc(db,'medicines',m.id),{quantity:m.quantity,batches,purchasePrice:i.unitCost,expiryDate:m.expiryDate||'',manufacturingDate:i.manufacturing||m.manufacturingDate||'',batchNumber:m.batchNumber||''});
   const mv={medicineId:m.id,medicineName:m.name,change:i.quantity,type:'purchase',batch:i.batch,expiry:i.expiry,reason:'Purchase from '+o.supplier,reference:'purchase:'+r.id,staff:user.email,createdAt:serverTimestamp()};
   const mr=await addDoc(collection(db,'inventoryMovements'),mv);cache.inventoryMovements.unshift({id:mr.id,...mv,createdAt:new Date()});}
  logActivity('Purchase recorded',items.map(i=>i.medicineName+' x'+i.quantity).join(', ')+' from '+o.supplier);purchases();};}
function notifications(){
 const low=cache.medicines.filter(m=>m.isActive!==false&&Number(m.quantity)<=Number(m.lowStockThreshold??10));
 const batches=cache.medicines.flatMap(m=>batchesOf(m).filter(b=>b.expiryDate).map(b=>({m,b})));
 const expired=batches.filter(x=>new Date(x.b.expiryDate)<new Date());
 const near=batches.filter(x=>new Date(x.b.expiryDate)>=new Date()&&new Date(x.b.expiryDate)<new Date(Date.now()+90*864e5));
 shell('Notifications',`${!low.length&&!expired.length&&!near.length?'<section class="form-card"><p>You’re all caught up.</p></section>':''}
 <section class="form-card"><h2>Low-stock alerts</h2>${low.map(m=>`<p><strong>${esc(m.name)}</strong> — only ${esc(m.quantity)} ${esc(m.unit||'')} left (threshold ${esc(m.lowStockThreshold??10)}).</p>`).join('')||'<p>No low-stock alerts.</p>'}</section>
 <section class="form-card"><h2>Expired stock alerts</h2>${expired.map(x=>`<p><strong>${esc(x.m.name)}</strong> batch ${esc(x.b.batchNumber)} expired ${esc(x.b.expiryDate)} — remove from sale.</p>`).join('')||'<p>No expired stock.</p>'}</section>
 <section class="form-card"><h2>Expiry alerts</h2>${near.map(x=>`<p><strong>${esc(x.m.name)}</strong> batch ${esc(x.b.batchNumber)} expires ${esc(x.b.expiryDate)}.</p>`).join('')||'<p>No expiry alerts within 90 days.</p>'}</section>`);}
function usersPage(editId=''){const e=cache.teamMembers.find(r=>r.id===editId)||{};
 shell('Team & access',`<section class="form-card"><h2>User management</h2><p>Build your trusted team. Team members sign up with their work email, then add them here with their access role.</p>
 <form id="teamForm" class="form-grid">
 <p><label>Full name</label><input name="name" required placeholder="Staff member name" value="${esc(e.name||'')}"></p>
 <p><label>Work email</label><input type="email" name="email" required placeholder="name@pharmacy.com" value="${esc(e.email||'')}"></p>
 <p><label>Access role</label><select name="role">${['Admin','Pharmacist','Cashier','Manager'].map(r=>`<option ${e.role===r?'selected':''}>${r}</option>`).join('')}</select></p>
 <p><label>Status</label><select name="status"><option ${e.status!=='Inactive'?'selected':''}>Active</option><option ${e.status==='Inactive'?'selected':''}>Inactive</option></select></p>
 <p><button class="button">${editId?'Save team member':'Add team member'}</button></p></form></section>
 <section class="form-card"><h2>Team members</h2><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead><tbody>
 <tr><td>${esc(user.displayName||'You')}</td><td>${esc(user.email)}</td><td>Admin</td><td>Active</td><td></td><td></td></tr>
 ${cache.teamMembers.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(r.email)}</td><td>${esc(r.role)}</td><td>${esc(r.status||'Active')}</td><td>${fmtDate(r.createdAt)}</td><td><button data-edit="${r.id}">Edit</button> <button data-del="${r.id}">Remove</button></td></tr>`).join('')}
 </tbody></table></section>`);
 document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>usersPage(b.dataset.edit));
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{const gone=cache.teamMembers.find(r=>r.id===b.dataset.del);cache.teamMembers=cache.teamMembers.filter(r=>r.id!==b.dataset.del);usersPage();deleteDoc(doc(db,'teamMembers',b.dataset.del)).catch(()=>{cache.teamMembers.push(gone);usersPage();alert('Could not remove. Check your connection and try again.');});});
 $('#teamForm').onsubmit=async ev=>{ev.preventDefault();const f=new FormData(ev.target);const err=emailError(f.get('email'));if(err)return alert(err);
  const o={name:f.get('name'),email:String(f.get('email')).trim().toLowerCase(),role:f.get('role'),status:f.get('status')};
  if(editId){await updateDoc(doc(db,'teamMembers',editId),o);Object.assign(e,o);}
  else{const r=await addDoc(collection(db,'teamMembers'),{...o,createdAt:serverTimestamp()});cache.teamMembers.push({id:r.id,...o,createdAt:new Date()});}
  logActivity(editId?'Team member updated':'Team member added',o.email+' ('+o.role+')');usersPage();};}
function settingsPage(){
 const s=settingsObj();
 shell('Settings',`<section class="form-card"><h2>Pharmacy settings</h2><form id="setForm" class="form-grid">
 <p><label>Pharmacy name</label><input name="pharmacyName" required value="${esc(s.pharmacyName||'PharmaCare')}"></p>
 <p><label>Phone</label><input name="phone" value="${esc(s.phone||'')}"></p>
 <p><label>Address</label><input name="address" value="${esc(s.address||'')}"></p>
 <p><label>Currency code</label><input name="currency" maxlength="3" required value="${esc(s.currency||'PKR')}"></p>
 <p><label>Sales tax rate (%)</label><input type="number" step="0.01" min="0" max="100" name="taxRate" value="${esc(s.taxRate||0)}"><small class="muted">Applied after discounts and saved with each invoice. Enter 0 to disable tax.</small></p>
 <p><label>Receipt format</label><select name="receiptFormat"><option value="standard" ${s.receiptFormat!=='compact'?'selected':''}>Standard</option><option value="compact" ${s.receiptFormat==='compact'?'selected':''}>Compact</option></select></p>
 <p><label>Invoice footer</label><input name="invoiceFooter" value="${esc(s.invoiceFooter||'Thank you for choosing PharmaCare.')}"></p>
 <p><label>Pharmacy logo (JPEG, PNG, or WebP; max 2 MB)</label><input type="file" name="logo" accept="image/jpeg,image/png,image/webp">${s.logoData?`<img src="${s.logoData}" width="80">`:''}</p>
 <p><button class="button">Save settings</button></p><p id="setMsg"></p></form></section>`);
 $('#setForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),o={};
  ['pharmacyName','address','phone','currency','taxRate','receiptFormat','invoiceFooter'].forEach(k=>o[k]=f.get(k));
  try{const logo=await imageData(f.get('logo'),2);if(logo)o.logoData=logo;else if(s.logoData)o.logoData=s.logoData;
  await setDoc(doc(db,'settings','pharmacy'),{...o,updatedAt:serverTimestamp()},{merge:true});
  cache.settings=[{id:'pharmacy',...o}];logActivity('Settings updated',o.pharmacyName);$('#setMsg').textContent='Settings saved.';}
  catch(err){$('#setMsg').textContent=err.message;}};}
function activityPage(){
 shell('Activity log',`<section class="form-card"><p><label>Search activity</label><input id="actSearch" placeholder="Action, details, or staff…"></p>
 <table><thead><tr><th>Date and time</th><th>Action</th><th>Record</th><th>Details</th><th>Staff member</th></tr></thead><tbody id="actRows"></tbody></table></section>`);
 const render=()=>{const q=$('#actSearch').value.toLowerCase();
  $('#actRows').innerHTML=cache.activityLogs.slice(0,300).filter(r=>[r.action,r.details,r.staff].join(' ').toLowerCase().includes(q)).map(r=>`<tr><td>${fmtDate(r.createdAt)}</td><td>${esc(r.action)}</td><td>${esc(r.record||'')}</td><td>${esc(r.details)}</td><td>${esc(r.staff)}</td></tr>`).join('')||'<tr><td colspan="5">No activity yet</td></tr>';};
 render();$('#actSearch').oninput=debounce(render);}
function changePasswordPage(){
 shell('Change password',`<section class="form-card"><h2>Set a new password</h2><form id="pwForm">
 <p><label>Current password</label><input type="password" name="current" required></p>
 <p><label>New password</label><input type="password" name="next" required minlength="8"></p>
 <p><label>Confirm new password</label><input type="password" name="confirm" required minlength="8"></p>
 <p><button class="button">Change password</button></p><p id="pwMsg"></p></form></section>`);
 $('#pwForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),msg=$('#pwMsg');
  try{const err=passwordError(f.get('next'));if(err)throw new Error(err);
   if(f.get('next')!==f.get('confirm'))throw new Error('New password and confirm password do not match.');
   await reauthenticateWithCredential(user,EmailAuthProvider.credential(user.email,f.get('current')));
   await updatePassword(user,f.get('next'));logActivity('Password changed',user.email);
   msg.textContent='Password changed successfully.';e.target.reset();
  }catch(err){msg.textContent=friendlyAuthError(err);}};}
function route(){const h=location.hash||'#/dashboard';
 if(!user){authPage(h==='#/register'?'register':'login');return;}
 if(h==='#/login'||h==='#/register')location.hash='#/dashboard';
 else if(h==='#/medicines')page(medicines);else if(h==='#/sales')page(sales);else if(h==='#/wallet')page(wallet);
 else if(h==='#/reports')page(reports);
 else if(h==='#/inventory')page(inventory);else if(h==='#/purchases')page(purchases);
 else if(h==='#/notifications')page(notifications);else if(h==='#/users')page(usersPage);
 else if(h==='#/settings')page(settingsPage);else if(h==='#/activity')page(activityPage);
 else if(h==='#/change-password')page(changePasswordPage);
 else if(h==='#/customers')page(customersPage);
 else if(h==='#/suppliers')page(suppliersPage);
 else page(dashboard);}
$('#logoutBtn').onclick=async()=>{cacheLoaded=false;cacheAt=0;Object.keys(cache).forEach(k=>cache[k]=[]);await signOut(auth);location.hash='#/login';};
addEventListener('hashchange',route);
document.querySelectorAll('#nav a').forEach(a=>a.addEventListener('click',()=>{document.querySelectorAll('#nav a').forEach(x=>x.classList.toggle('active',x===a));}));
onAuthStateChanged(auth,u=>{user=u;route();});
