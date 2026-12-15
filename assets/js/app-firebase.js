import{initializeApp}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import{getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,GoogleAuthProvider,signInWithPopup,updateProfile,signOut}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import{getFirestore,collection,addDoc,getDocs,doc,setDoc,updateDoc,deleteDoc,serverTimestamp,query,orderBy}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const app=initializeApp(window.PHARMACARE_FIREBASE_CONFIG),auth=getAuth(app),db=getFirestore(app);
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'Rs '+Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:2});
let user=null,cache={medicines:[],sales:[],payments:[],customers:[],suppliers:[]};
async function loadAll(){for(const k of Object.keys(cache)){try{const s=await getDocs(collection(db,k));cache[k]=s.docs.map(d=>({id:d.id,...d.data()}));}catch(e){cache[k]=[];console.warn(k,e);}}}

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
const googleBtn=`<button type="button" class="button google-btn" id="googleBtn"><img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="18" alt=""> Continue with Google</button>`;
async function google(){try{const r=await signInWithPopup(auth,new GoogleAuthProvider());await setDoc(doc(db,'users',r.user.uid),{email:r.user.email,name:r.user.displayName||'',provider:'google'},{merge:true});location.hash='#/dashboard';}catch(e){alert(e.message);}}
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
      const j=await r.json();if(!r.ok)throw new Error(j.error||'OTP send failed');otpToken=j.token;$('#otpRow').hidden=false;msg.textContent='OTP sent to your email (PharmaCare)';return;}
    const v=await fetch(window.PHARMACARE_OTP_BACKEND_URL+'/verify-email-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:String(f.get('email')).trim().toLowerCase(),code:f.get('otp'),token:otpToken})});
    if(!v.ok)throw new Error('Invalid OTP');
    const r=await createUserWithEmailAndPassword(auth,String(f.get('email')).trim().toLowerCase(),f.get('password'));
    await updateProfile(r.user,{displayName:f.get('first')+' '+f.get('second')});
    await setDoc(doc(db,'users',r.user.uid),{firstName:f.get('first'),secondName:f.get('second'),mobile:f.get('mobile'),email:f.get('email'),provider:'email-otp',createdAt:serverTimestamp()});
   }
   location.hash='#/dashboard';
  }catch(err){msg.textContent=err.message;}};
}
function shell(title,html){document.body.className='app-body';$('#sidebar').hidden=false;$('#userMenu').hidden=false;
 $('#userName').textContent=user.displayName||'PharmaCare user';$('#userEmail').textContent=user.email;
 document.querySelectorAll('#nav a').forEach(a=>a.classList.toggle('active',a.hash===location.hash));
 $('#app').innerHTML=`<div class="page-heading"><h1>${title}</h1></div>${html}`;}
async function dashboard(){await loadAll();const total=cache.payments.reduce((s,p)=>s+Number(p.amount||0),0);
 shell('Dashboard',`<section class="card-grid dashboard-stats">
 <article class="card stat-card"><div class="stat-content"><span>Medicines</span><strong>${cache.medicines.length}</strong></div></article>
 <article class="card stat-card"><div class="stat-content"><span>Sales</span><strong>${cache.sales.length}</strong></div></article>
 <article class="card stat-card"><div class="stat-content"><span>Customers</span><strong>${cache.customers.length}</strong></div></article>
 <article class="card stat-card"><div class="stat-content"><span>Total received</span><strong>${money(total)}</strong></div></article></section>
 ${cache.medicines.length?'':'<section class="form-card"><p>No medicines yet.</p><button class="button" id="seed">Add sample medicines</button></section>'}`);
 const seed=$('#seed');if(seed)seed.onclick=async()=>{for(const m of[{name:'Panadol Extra',sku:'PAN-001',unit:'tablet',unitPrice:5,quantity:500},{name:'Augmentin 625mg',sku:'AUG-625',unit:'tablet',unitPrice:35,quantity:200}])await addDoc(collection(db,'medicines'),{...m,createdAt:serverTimestamp()});dashboard();};}
async function medicines(){await loadAll();
 shell('Medicines',`<section class="form-card"><h2>Add medicine</h2><form id="medForm" class="form-grid">
 <p><label>Name</label><input name="name" required></p><p><label>SKU</label><input name="sku"></p>
 <p><label>Unit price</label><input type="number" step="0.01" name="unitPrice" required></p><p><label>Quantity</label><input type="number" name="quantity" required></p>
 <p><button class="button">Add medicine</button></p></form></section>
 <section class="form-card"><p><label>Search medicine</label><input id="medSearch" list="medSuggestions" autocomplete="off" placeholder="Type medicine name…"><datalist id="medSuggestions">${cache.medicines.map(m=>`<option value="${esc(m.name)}">`).join('')}</datalist></p>
 <table><thead><tr><th>Name</th><th>SKU</th><th>Price</th><th>Qty</th><th></th></tr></thead><tbody id="medRows"></tbody></table></section>`);
 const render=q=>{$('#medRows').innerHTML=cache.medicines.filter(m=>m.name.toLowerCase().includes(q.toLowerCase())).map(m=>`<tr><td>${esc(m.name)}</td><td>${esc(m.sku)}</td><td>${money(m.unitPrice)}</td><td>${esc(m.quantity)}</td><td><button data-del="${m.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="5">No medicine found</td></tr>';
  document.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{await deleteDoc(doc(db,'medicines',b.dataset.del));medicines();});};
 render('');$('#medSearch').oninput=e=>render(e.target.value);
 $('#medForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);await addDoc(collection(db,'medicines'),{name:f.get('name'),sku:f.get('sku'),unitPrice:Number(f.get('unitPrice')),quantity:Number(f.get('quantity')),createdAt:serverTimestamp()});medicines();};}
async function sales(){await loadAll();let items=[];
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
  await addDoc(collection(db,'payments'),{saleId:sale.id,customerName:customer,method,amount:total,createdAt:serverTimestamp()});
  $('#billArea').innerHTML=`<section class="bill" id="billPrint"><h2 contenteditable="true">PharmaCare</h2>
   <p>Invoice: ${sale.id}<br>Customer: <span contenteditable="true">${esc(customer)}</span><br>Payment: <span contenteditable="true">${esc(method)}</span></p>
   <table><thead><tr><th>Medicine</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody>
   ${items.map(i=>`<tr><td contenteditable="true">${esc(i.name)}</td><td contenteditable="true">${i.qty}</td><td contenteditable="true">${money(i.unitPrice)}</td><td>${money(i.qty*i.unitPrice)}</td></tr>`).join('')}
   </tbody></table><p><strong>Grand total: <span contenteditable="true">${money(total)}</span></strong></p>
   <p class="muted">Bill edit karke print kar sakte hain.</p></section><p><button class="button" onclick="window.print()">Print bill</button></p>`;
  items=[];draw();};}
async function simpleList(kind,title,fields){await loadAll();
 shell(title,`<section class="form-card"><h2>Add ${title.slice(0,-1).toLowerCase()}</h2><form id="addForm" class="form-grid">
 ${fields.map(f=>`<p><label>${f.label}</label><input name="${f.name}" ${f.type?`type="${f.type}"`:''}></p>`).join('')}
 <p><button class="button">Add</button></p></form></section>
 <section class="form-card"><table><thead><tr>${fields.map(f=>`<th>${f.label}</th>`).join('')}</tr></thead><tbody>
 ${cache[kind].map(r=>`<tr>${fields.map(f=>`<td>${esc(r[f.name])}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${fields.length}">No record yet</td></tr>`}
 </tbody></table></section>`);
 $('#addForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),o={createdAt:serverTimestamp()};fields.forEach(x=>o[x.name]=f.get(x.name));await addDoc(collection(db,kind),o);simpleList(kind,title,fields);};}
async function wallet(){await loadAll();const methods=['Cash','Card','Easypaisa','JazzCash'];
 shell('Wallet',`<section class="card-grid">${methods.map(m=>{const rows=cache.payments.filter(p=>p.method===m);
  return `<div class="card">${m}<strong>${money(rows.reduce((s,p)=>s+Number(p.amount||0),0))}</strong><small>${rows.length} payments</small></div>`;}).join('')}</section>
 <section class="form-card"><h2>Recent payments</h2><table><thead><tr><th>Customer</th><th>Method</th><th>Amount</th></tr></thead><tbody>
 ${cache.payments.map(p=>`<tr><td>${esc(p.customerName||'Walk-in')}</td><td>${esc(p.method)}</td><td>${money(p.amount)}</td></tr>`).join('')||'<tr><td colspan="3">No payment yet</td></tr>'}
 </tbody></table></section>`);}
async function reports(){await loadAll();const byMethod={};cache.payments.forEach(p=>byMethod[p.method]=(byMethod[p.method]||0)+Number(p.amount||0));
 shell('Reports',`<section class="card-grid"><div class="card">Total sales<strong>${cache.sales.length}</strong></div>
 <div class="card">Total received<strong>${money(cache.payments.reduce((s,p)=>s+Number(p.amount||0),0))}</strong></div>
 <div class="card">Medicines<strong>${cache.medicines.length}</strong></div></section>
 <section class="form-card"><h2>Payment by method</h2><table><tbody>${Object.entries(byMethod).map(([m,v])=>`<tr><td>${esc(m)}</td><td>${money(v)}</td></tr>`).join('')||'<tr><td>No payment yet</td></tr>'}</tbody></table></section>`);}
function route(){const h=location.hash||'#/dashboard';
 if(!user){authPage(h==='#/register'?'register':'login');return;}
 if(h==='#/login'||h==='#/register')location.hash='#/dashboard';
 else if(h==='#/medicines')medicines();else if(h==='#/sales')sales();else if(h==='#/wallet')wallet();
 else if(h==='#/reports')reports();
 else if(h==='#/customers')simpleList('customers','Customers',[{name:'name',label:'Name'},{name:'phone',label:'Phone'},{name:'email',label:'Email',type:'email'}]);
 else if(h==='#/suppliers')simpleList('suppliers','Suppliers',[{name:'name',label:'Name'},{name:'contact',label:'Contact person'},{name:'phone',label:'Phone'}]);
 else dashboard();}
$('#logoutBtn').onclick=async()=>{await signOut(auth);location.hash='#/login';};
addEventListener('hashchange',route);
onAuthStateChanged(auth,u=>{user=u;route();});
