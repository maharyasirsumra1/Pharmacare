import{initializeApp}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import{getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,GoogleAuthProvider,signInWithPopup,updateProfile,signOut,updatePassword,reauthenticateWithCredential,EmailAuthProvider}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import{getFirestore,collection,addDoc,getDocs,doc,setDoc,updateDoc,deleteDoc,serverTimestamp,query,orderBy}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const app=initializeApp(window.PHARMACARE_FIREBASE_CONFIG),auth=getAuth(app),db=getFirestore(app);
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'Rs '+Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:2});
let user=null,cache={medicines:[],sales:[],payments:[],customers:[],suppliers:[],purchases:[],inventoryMovements:[],activityLogs:[],teamMembers:[],settings:[]};
let cacheLoaded=false,cacheAt=0,loadPromise=null;
async function loadAll(force=false){
 if(loadPromise)return loadPromise;
 if(cacheLoaded&&!force)return;
 loadPromise=(async()=>{await Promise.all(Object.keys(cache).map(async k=>{try{const s=await getDocs(collection(db,k));cache[k]=s.docs.map(d=>({id:d.id,...d.data()}));}catch(e){console.warn(k,e);}}));cacheLoaded=true;cacheAt=Date.now();})();
 try{await loadPromise;}finally{loadPromise=null;}}
// Instant navigation: render from cache immediately; fetch once, then
// refresh in background only when data is older than 60s.
function page(render){
 if(cacheLoaded){render();
  if(Date.now()-cacheAt>60000){const h=location.hash;loadAll(true).then(()=>{if(location.hash===h&&user)render();});}
  return;}
 $('#app').innerHTML='<section class="form-card"><p>Loading…</p></section>';
 loadAll().then(()=>{if(user)render();});}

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
const googleBtn=`<button type="button" class="button google-btn" id="googleBtn"><img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="18" alt=""> Continue with Google</button>`;
async function google(){try{const r=await signInWithPopup(auth,new GoogleAuthProvider());await setDoc(doc(db,'users',r.user.uid),{email:r.user.email,name:r.user.displayName||'',provider:'google'},{merge:true});location.hash='#/dashboard';}catch(e){alert(friendlyAuthError(e));}}
function authPage(mode){
 document.body.className='auth-body';$('#sidebar').hidden=true;$('#userMenu').hidden=true;
 const reg=mode==='register';
 $('#app').innerHTML=`<section class="auth-card"><h1>${reg?'Create account':'Welcome back'}</h1>
 <form id="authForm">${reg?`<p><label>First name</label><input name="first" required></p><p><label>Second name</label><input name="second" required></p>`:''}
 <p><label>Email</label><input type="email" name="email" required placeholder="name@gmail.com"></p>
 ${reg?`<p><label>Mobile number</label><input type="tel" name="mobile" required placeholder="03XXXXXXXXX"></p>`:''}
 <p><label>Password</label><input type="password" name="password" required minlength="8"></p>
 ${reg?`<p id="otpRow" hidden><label>Email OTP</label><input name="otp" inputmode="numeric" maxlength="6"></p>`:''}
 <button class="button auth-submit">${reg?'Create account':'Sign in'}</button>${googleBtn}
 <p id="msg" class="error"></p><p>${reg?'Already have an account? <a href="#/login">Sign in</a>':'New here? <a href="#/register">Create account</a>'}</p></form></section>`;
 $('#googleBtn').onclick=google;let otpToken='';
 $('#authForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),msg=$('#msg');
  try{
   const eErr=emailError(f.get('email'));if(eErr)throw new Error(eErr);
   if(!reg){if(!f.get('password'))throw new Error('Enter your password.');await signInWithEmailAndPassword(auth,String(f.get('email')).trim().toLowerCase(),f.get('password'));}
   else{const err=nameError(f.get('first'),'first name')||nameError(f.get('second'),'second name')||mobileError(f.get('mobile'))||passwordError(f.get('password'));if(err)throw new Error(err);
    if(!otpToken){const r=await fetch(window.PHARMACARE_OTP_BACKEND_URL+'/send-email-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:String(f.get('email')).trim().toLowerCase()})});
      const j=await r.json();if(!r.ok)throw new Error(/firebase|auth\//i.test(j.error||'')?'Could not send the OTP. Please try again.':(j.error||'Could not send the OTP. Please try again.'));otpToken=j.token;$('#otpRow').hidden=false;msg.textContent='OTP sent to your email (PharmaCare)';return;}
    const v=await fetch(window.PHARMACARE_OTP_BACKEND_URL+'/verify-email-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:String(f.get('email')).trim().toLowerCase(),code:f.get('otp'),token:otpToken})});
    if(!v.ok)throw new Error('Invalid OTP');
    const r=await createUserWithEmailAndPassword(auth,String(f.get('email')).trim().toLowerCase(),f.get('password'));
    await updateProfile(r.user,{displayName:f.get('first')+' '+f.get('second')});
    await setDoc(doc(db,'users',r.user.uid),{firstName:f.get('first'),secondName:f.get('second'),mobile:f.get('mobile'),email:f.get('email'),provider:'email-otp',createdAt:serverTimestamp()});
   }
   location.hash='#/dashboard';
  }catch(err){const c=String(err?.code||'');if(c.includes('email-already-in-use')||c.includes('credential-already-in-use')){msg.innerHTML='This email is already registered. <a href="#/login">Please sign in instead.</a>';}else msg.textContent=friendlyAuthError(err);}};
}
function shell(title,html){document.body.className='app-body';$('#sidebar').hidden=false;$('#userMenu').hidden=false;
 $('#userName').textContent=user.displayName||'PharmaCare user';$('#userEmail').textContent=user.email;
 document.querySelectorAll('#nav a').forEach(a=>a.classList.toggle('active',a.hash===location.hash));
 $('#app').innerHTML=`<div class="page-heading"><h1>${title}</h1></div>${html}`;}
function dashboard(){const total=cache.payments.reduce((s,p)=>s+Number(p.amount||0),0);
 shell('Dashboard',`<section class="card-grid dashboard-stats">
 <article class="card stat-card"><div class="stat-content"><span>Medicines</span><strong>${cache.medicines.length}</strong></div></article>
 <article class="card stat-card"><div class="stat-content"><span>Sales</span><strong>${cache.sales.length}</strong></div></article>
 <article class="card stat-card"><div class="stat-content"><span>Customers</span><strong>${cache.customers.length}</strong></div></article>
 <article class="card stat-card"><div class="stat-content"><span>Total received</span><strong>${money(total)}</strong></div></article></section>
 ${cache.medicines.length?'':'<section class="form-card"><p>No medicines yet.</p><button class="button" id="seed">Add sample medicines</button></section>'}`);
 const seed=$('#seed');if(seed)seed.onclick=async()=>{for(const m of[{name:'Panadol Extra',sku:'PAN-001',unit:'tablet',unitPrice:5,quantity:500},{name:'Augmentin 625mg',sku:'AUG-625',unit:'tablet',unitPrice:35,quantity:200}]){const ref=await addDoc(collection(db,'medicines'),{...m,createdAt:serverTimestamp()});cache.medicines.push({id:ref.id,...m});}dashboard();};}
function medicines(){
 shell('Medicines',`<section class="form-card"><h2>Add medicine</h2><form id="medForm" class="form-grid">
 <p><label>Name</label><input name="name" required></p><p><label>SKU</label><input name="sku"></p>
 <p><label>Unit price</label><input type="number" step="0.01" name="unitPrice" required></p><p><label>Quantity</label><input type="number" name="quantity" required></p>
 <p><button class="button">Add medicine</button></p></form></section>
 <section class="form-card"><p><label>Search medicine</label><input id="medSearch" list="medSuggestions" autocomplete="off" placeholder="Type medicine name…"><datalist id="medSuggestions">${cache.medicines.map(m=>`<option value="${esc(m.name)}">`).join('')}</datalist></p>
 <table><thead><tr><th>Name</th><th>SKU</th><th>Price</th><th>Qty</th><th></th></tr></thead><tbody id="medRows"></tbody></table></section>`);
 const render=q=>{$('#medRows').innerHTML=cache.medicines.filter(m=>m.name.toLowerCase().includes(q.toLowerCase())).map(m=>`<tr><td>${esc(m.name)}</td><td>${esc(m.sku)}</td><td>${money(m.unitPrice)}</td><td>${esc(m.quantity)}</td><td><button data-del="${m.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="5">No medicine found</td></tr>';
  document.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{await deleteDoc(doc(db,'medicines',b.dataset.del));cache.medicines=cache.medicines.filter(m=>m.id!==b.dataset.del);medicines();});};
 render('');$('#medSearch').oninput=e=>render(e.target.value);
 $('#medForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const o={name:f.get('name'),sku:f.get('sku'),unitPrice:Number(f.get('unitPrice')),quantity:Number(f.get('quantity'))};const ref=await addDoc(collection(db,'medicines'),{...o,createdAt:serverTimestamp()});cache.medicines.push({id:ref.id,...o});medicines();};}
function sales(){let items=[];
 shell('Sales & billing',`<section class="form-card pos-card"><form id="saleForm">
 <p><label>Customer name</label><input name="customer" value="Walk-in"></p>
 <p><label>Medicine</label><input id="saleMed" list="saleSuggestions" autocomplete="off" placeholder="Search medicine…"><datalist id="saleSuggestions">${cache.medicines.map(m=>`<option value="${esc(m.name)}">`).join('')}</datalist></p>
 <p><label>Quantity</label><input type="number" id="saleQty" value="1" min="1"></p>
 <p><button type="button" class="button" id="addItem">Add item</button></p>
 <div id="items"></div>
 <p><label>Payment method</label><select name="method"><option>Cash</option><option>Card</option><option>Easypaisa</option><option>JazzCash</option></select></p>
 <p><strong>Total: <span id="saleTotal">${money(0)}</span></strong></p>
 <button class="button">Save sale &amp; make bill</button></form></section><div id="billArea"></div>
 <section class="form-card"><h2>Recent sales</h2><table><thead><tr><th>Customer</th><th>Total</th><th>Method</th></tr></thead><tbody>
 ${cache.sales.map(s=>`<tr><td>${esc(s.customerName)}</td><td>${money(s.total)}</td><td>${esc(s.paymentMethod)}</td></tr>`).join('')}</tbody></table></section>`);
 const draw=()=>{$('#items').innerHTML=items.map((i,x)=>`<p>${esc(i.name)} × ${i.qty} = ${money(i.qty*i.unitPrice)} <button type="button" data-x="${x}">×</button></p>`).join('');
  $('#saleTotal').textContent=money(items.reduce((s,i)=>s+i.qty*i.unitPrice,0));
  document.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>{items.splice(b.dataset.x,1);draw();});};
 $('#addItem').onclick=()=>{const m=cache.medicines.find(x=>x.name===$('#saleMed').value);if(!m)return alert('Select medicine from suggestions');
  items.push({name:m.name,qty:Number($('#saleQty').value),unitPrice:Number(m.unitPrice)});draw();};
 $('#saleForm').onsubmit=async e=>{e.preventDefault();if(!items.length)return alert('Add at least one item');
  const f=new FormData(e.target),total=items.reduce((s,i)=>s+i.qty*i.unitPrice,0),method=f.get('method'),customer=f.get('customer');
  const sale=await addDoc(collection(db,'sales'),{customerName:customer,items,total,paymentMethod:method,createdBy:user.uid,createdAt:serverTimestamp()});
  const pay=await addDoc(collection(db,'payments'),{saleId:sale.id,customerName:customer,method,amount:total,createdAt:serverTimestamp()});cache.sales.unshift({id:sale.id,customerName:customer,items:[...items],total,paymentMethod:method});cache.payments.unshift({id:pay.id,saleId:sale.id,customerName:customer,method,amount:total});
  $('#billArea').innerHTML=`<section class="bill" id="billPrint"><h2 contenteditable="true">PharmaCare</h2>
   <p>Invoice: ${sale.id}<br>Customer: <span contenteditable="true">${esc(customer)}</span><br>Payment: <span contenteditable="true">${esc(method)}</span></p>
   <table><thead><tr><th>Medicine</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody>
   ${items.map(i=>`<tr><td contenteditable="true">${esc(i.name)}</td><td contenteditable="true">${i.qty}</td><td contenteditable="true">${money(i.unitPrice)}</td><td>${money(i.qty*i.unitPrice)}</td></tr>`).join('')}
   </tbody></table><p><strong>Grand total: <span contenteditable="true">${money(total)}</span></strong></p>
   <p class="muted">Bill edit karke print kar sakte hain.</p></section><p><button class="button" onclick="window.print()">Print bill</button></p>`;
  items=[];draw();};}
function simpleList(kind,title,fields){
 shell(title,`<section class="form-card"><h2>Add ${title.slice(0,-1).toLowerCase()}</h2><form id="addForm" class="form-grid">
 ${fields.map(f=>`<p><label>${f.label}</label><input name="${f.name}" ${f.type?`type="${f.type}"`:''}></p>`).join('')}
 <p><button class="button">Add</button></p></form></section>
 <section class="form-card"><table><thead><tr>${fields.map(f=>`<th>${f.label}</th>`).join('')}</tr></thead><tbody>
 ${cache[kind].map(r=>`<tr>${fields.map(f=>`<td>${esc(r[f.name])}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${fields.length}">No record yet</td></tr>`}
 </tbody></table></section>`);
 $('#addForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),o={createdAt:serverTimestamp()};fields.forEach(x=>o[x.name]=f.get(x.name));const ref=await addDoc(collection(db,kind),o);cache[kind].push({id:ref.id,...o});simpleList(kind,title,fields);};}
function wallet(){const methods=['Cash','Card','Easypaisa','JazzCash'];
 shell('Wallet',`<section class="card-grid">${methods.map(m=>{const rows=cache.payments.filter(p=>p.method===m);
  return `<div class="card">${m}<strong>${money(rows.reduce((s,p)=>s+Number(p.amount||0),0))}</strong><small>${rows.length} payments</small></div>`;}).join('')}</section>
 <section class="form-card"><h2>Recent payments</h2><table><thead><tr><th>Customer</th><th>Method</th><th>Amount</th></tr></thead><tbody>
 ${cache.payments.map(p=>`<tr><td>${esc(p.customerName||'Walk-in')}</td><td>${esc(p.method)}</td><td>${money(p.amount)}</td></tr>`).join('')||'<tr><td colspan="3">No payment yet</td></tr>'}
 </tbody></table></section>`);}
function reports(){const byMethod={};cache.payments.forEach(p=>byMethod[p.method]=(byMethod[p.method]||0)+Number(p.amount||0));
 shell('Reports',`<section class="card-grid"><div class="card">Total sales<strong>${cache.sales.length}</strong></div>
 <div class="card">Total received<strong>${money(cache.payments.reduce((s,p)=>s+Number(p.amount||0),0))}</strong></div>
 <div class="card">Medicines<strong>${cache.medicines.length}</strong></div></section>
 <section class="form-card"><h2>Payment by method</h2><table><tbody>${Object.entries(byMethod).map(([m,v])=>`<tr><td>${esc(m)}</td><td>${money(v)}</td></tr>`).join('')||'<tr><td>No payment yet</td></tr>'}</tbody></table></section>`);}

async function logActivity(action,details){try{const o={action,details,staff:user?.email||'',createdAt:serverTimestamp()};const r=await addDoc(collection(db,'activityLogs'),o);cache.activityLogs.unshift({id:r.id,...o,createdAt:new Date()});}catch(e){console.warn(e);}}
const fmtDate=v=>{try{const d=v?.toDate?v.toDate():new Date(v);return isNaN(d)?'':d.toLocaleString('en-PK');}catch{return'';}};
function inventory(){
 shell('Inventory',`<section class="form-card"><h2>Adjust inventory</h2><form id="invForm" class="form-grid">
 <p><label>Medicine</label><select name="medicine">${cache.medicines.map(m=>`<option value="${m.id}">${esc(m.name)} (qty ${esc(m.quantity)})</option>`).join('')}</select></p>
 <p><label>Quantity change (+ or -)</label><input type="number" name="change" required></p>
 <p><label>Batch number</label><input name="batch"></p>
 <p><label>Expiry date (optional)</label><input type="date" name="expiry"></p>
 <p><label>Reason</label><input name="reason" placeholder="Stock received / damaged / correction"></p>
 <p><button class="button">Adjust inventory</button></p></form></section>
 <section class="form-card"><h2>Current inventory</h2><p><label>Search inventory</label><input id="invSearch" placeholder="Medicine, SKU or batch…"></p>
 <table><thead><tr><th>Medicine</th><th>SKU</th><th>Stock</th><th>Status</th></tr></thead><tbody id="invRows"></tbody></table></section>
 <section class="form-card"><h2>Recent stock movements</h2><table><thead><tr><th>Date</th><th>Medicine</th><th>Change</th><th>Batch</th><th>Reason</th><th>Staff</th></tr></thead><tbody>
 ${cache.inventoryMovements.map(r=>`<tr><td>${fmtDate(r.createdAt)}</td><td>${esc(r.medicineName)}</td><td>${esc(r.change)}</td><td>${esc(r.batch)}</td><td>${esc(r.reason)}</td><td>${esc(r.staff)}</td></tr>`).join('')||'<tr><td colspan="6">No stock movement yet</td></tr>'}
 </tbody></table></section>`);
 const render=q=>{$('#invRows').innerHTML=cache.medicines.filter(m=>(m.name+' '+(m.sku||'')).toLowerCase().includes(q.toLowerCase())).map(m=>`<tr><td>${esc(m.name)}</td><td>${esc(m.sku)}</td><td>${esc(m.quantity)}</td><td>${Number(m.quantity)<=10?'Low stock':'In stock'}</td></tr>`).join('')||'<tr><td colspan="4">No medicine found</td></tr>';};
 render('');$('#invSearch').oninput=e=>render(e.target.value);
 $('#invForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),m=cache.medicines.find(x=>x.id===f.get('medicine'));if(!m)return alert('Add a medicine first');
  const change=Number(f.get('change')),qty=Math.max(0,Number(m.quantity||0)+change);
  await updateDoc(doc(db,'medicines',m.id),{quantity:qty});m.quantity=qty;
  const o={medicineId:m.id,medicineName:m.name,change,batch:f.get('batch'),expiry:f.get('expiry'),reason:f.get('reason'),staff:user.email,createdAt:serverTimestamp()};
  const r=await addDoc(collection(db,'inventoryMovements'),o);cache.inventoryMovements.unshift({id:r.id,...o,createdAt:new Date()});
  logActivity('Inventory adjusted',m.name+' '+(change>0?'+':'')+change);inventory();};}
function purchases(){
 shell('Purchases',`<section class="form-card"><h2>Record purchase</h2><form id="purForm" class="form-grid">
 <p><label>Supplier</label><select name="supplier">${cache.suppliers.map(s=>`<option>${esc(s.name)}</option>`).join('')||'<option value="">Add supplier first</option>'}</select></p>
 <p><label>Medicine</label><select name="medicine">${cache.medicines.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></p>
 <p><label>Quantity</label><input type="number" name="quantity" min="1" required></p>
 <p><label>Unit cost</label><input type="number" step="0.01" name="unitCost" required></p>
 <p><label>Batch no.</label><input name="batch"></p>
 <p><label>Expiry</label><input type="date" name="expiry"></p>
 <p><button class="button">Record purchase</button></p></form></section>
 <section class="form-card"><h2>Recent purchases</h2><table><thead><tr><th>Date</th><th>Supplier</th><th>Medicine</th><th>Qty</th><th>Unit cost</th><th>Total</th><th>Recorded by</th></tr></thead><tbody>
 ${cache.purchases.map(r=>`<tr><td>${fmtDate(r.createdAt)}</td><td>${esc(r.supplier)}</td><td>${esc(r.medicineName)}</td><td>${esc(r.quantity)}</td><td>${money(r.unitCost)}</td><td>${money(r.total)}</td><td>${esc(r.recordedBy)}</td></tr>`).join('')||'<tr><td colspan="7">No purchase yet</td></tr>'}
 </tbody></table></section>`);
 $('#purForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),m=cache.medicines.find(x=>x.id===f.get('medicine'));if(!m)return alert('Add a medicine first');
  const qty=Number(f.get('quantity')),cost=Number(f.get('unitCost'));
  const o={supplier:f.get('supplier'),medicineId:m.id,medicineName:m.name,quantity:qty,unitCost:cost,total:qty*cost,batch:f.get('batch'),expiry:f.get('expiry'),recordedBy:user.email,createdAt:serverTimestamp()};
  const r=await addDoc(collection(db,'purchases'),o);cache.purchases.unshift({id:r.id,...o,createdAt:new Date()});
  const newQty=Number(m.quantity||0)+qty;await updateDoc(doc(db,'medicines',m.id),{quantity:newQty});m.quantity=newQty;
  logActivity('Purchase recorded',m.name+' x'+qty+' from '+o.supplier);purchases();};}
function notifications(){
 const low=cache.medicines.filter(m=>Number(m.quantity)<=10);
 const soon=cache.inventoryMovements.filter(r=>r.expiry&&new Date(r.expiry)<new Date(Date.now()+90*864e5));
 shell('Notifications',`<section class="form-card"><h2>Low-stock alerts</h2>
 ${low.map(m=>`<p><strong>${esc(m.name)}</strong> — only ${esc(m.quantity)} left in stock.</p>`).join('')||'<p>No low-stock alerts. You are all caught up.</p>'}</section>
 <section class="form-card"><h2>Expiry alerts</h2>
 ${soon.map(r=>`<p><strong>${esc(r.medicineName)}</strong> batch ${esc(r.batch)} expires ${esc(r.expiry)}.</p>`).join('')||'<p>No expiry alerts within 90 days.</p>'}</section>`);}
function usersPage(){
 shell('Team & access',`<section class="form-card"><h2>User management</h2><p>Build your trusted team. Team members sign up with their work email, then add them here with their access role.</p>
 <form id="teamForm" class="form-grid">
 <p><label>Full name</label><input name="name" required></p>
 <p><label>Work email</label><input type="email" name="email" required></p>
 <p><label>Access role</label><select name="role"><option>Admin</option><option>Pharmacist</option><option>Cashier</option><option>Manager</option></select></p>
 <p><button class="button">Add team member</button></p></form></section>
 <section class="form-card"><h2>Team members</h2><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>
 <tr><td>${esc(user.displayName||'You')}</td><td>${esc(user.email)}</td><td>Admin</td><td>Active</td><td></td></tr>
 ${cache.teamMembers.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(r.email)}</td><td>${esc(r.role)}</td><td>Active</td><td><button data-del="${r.id}">Remove</button></td></tr>`).join('')}
 </tbody></table></section>`);
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{await deleteDoc(doc(db,'teamMembers',b.dataset.del));cache.teamMembers=cache.teamMembers.filter(r=>r.id!==b.dataset.del);usersPage();});
 $('#teamForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const err=emailError(f.get('email'));if(err)return alert(err);
  const o={name:f.get('name'),email:String(f.get('email')).trim().toLowerCase(),role:f.get('role'),createdAt:serverTimestamp()};
  const r=await addDoc(collection(db,'teamMembers'),o);cache.teamMembers.push({id:r.id,...o});logActivity('Team member added',o.email+' ('+o.role+')');usersPage();};}
function settingsPage(){
 const s=cache.settings.find(x=>x.id==='pharmacy')||{};
 shell('Settings',`<section class="form-card"><h2>Pharmacy settings</h2><form id="setForm" class="form-grid">
 <p><label>Pharmacy name</label><input name="pharmacyName" value="${esc(s.pharmacyName||'PharmaCare')}"></p>
 <p><label>Address</label><input name="address" value="${esc(s.address||'')}"></p>
 <p><label>Phone</label><input name="phone" value="${esc(s.phone||'')}"></p>
 <p><label>Currency code</label><input name="currency" value="${esc(s.currency||'PKR')}"></p>
 <p><label>Sales tax rate (%)</label><input type="number" step="0.01" name="taxRate" value="${esc(s.taxRate||0)}"></p>
 <p><label>Receipt format</label><select name="receiptFormat"><option ${s.receiptFormat==='Thermal'?'selected':''}>Thermal</option><option ${s.receiptFormat==='A4'?'selected':''}>A4</option></select></p>
 <p><label>Invoice footer</label><input name="invoiceFooter" value="${esc(s.invoiceFooter||'Thank you for your visit.')}"></p>
 <p><button class="button">Save settings</button></p><p id="setMsg"></p></form></section>`);
 $('#setForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),o={};
  ['pharmacyName','address','phone','currency','taxRate','receiptFormat','invoiceFooter'].forEach(k=>o[k]=f.get(k));
  await setDoc(doc(db,'settings','pharmacy'),{...o,updatedAt:serverTimestamp()},{merge:true});
  cache.settings=[{id:'pharmacy',...o}];logActivity('Settings updated',o.pharmacyName);$('#setMsg').textContent='Settings saved.';};}
function activityPage(){
 shell('Activity log',`<section class="form-card"><table><thead><tr><th>Date and time</th><th>Action</th><th>Details</th><th>Staff member</th></tr></thead><tbody>
 ${cache.activityLogs.map(r=>`<tr><td>${fmtDate(r.createdAt)}</td><td>${esc(r.action)}</td><td>${esc(r.details)}</td><td>${esc(r.staff)}</td></tr>`).join('')||'<tr><td colspan="4">No activity yet</td></tr>'}
 </tbody></table></section>`);}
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
 else if(h==='#/customers')page(()=>simpleList('customers','Customers',[{name:'name',label:'Name'},{name:'phone',label:'Phone'},{name:'email',label:'Email',type:'email'}]));
 else if(h==='#/suppliers')page(()=>simpleList('suppliers','Suppliers',[{name:'name',label:'Name'},{name:'contact',label:'Contact person'},{name:'phone',label:'Phone'}]));
 else page(dashboard);}
$('#logoutBtn').onclick=async()=>{cacheLoaded=false;cacheAt=0;Object.keys(cache).forEach(k=>cache[k]=[]);await signOut(auth);location.hash='#/login';};
addEventListener('hashchange',route);
onAuthStateChanged(auth,u=>{user=u;route();});
