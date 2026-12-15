import{initializeApp}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import{getAuth,createUserWithEmailAndPassword,GoogleAuthProvider,signInWithPopup,updateProfile}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import{getFirestore,doc,setDoc}from'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
const cfg=window.PHARMACARE_FIREBASE_CONFIG;const msg=document.getElementById('msg');
if(!cfg.apiKey){msg.textContent='Firebase setup pending: add web config in assets/js/firebase-config.js';}
else{const app=initializeApp(cfg),auth=getAuth(app),db=getFirestore(app);
async function save(u,d){await setDoc(doc(db,'users',u.uid),{...d,email:u.email,createdAt:new Date().toISOString()},{merge:true});}
document.getElementById('googleBtn').onclick=async()=>{try{const r=await signInWithPopup(auth,new GoogleAuthProvider());await save(r.user,{provider:'google'});location.href='dashboard.php';}catch(e){msg.textContent=e.message;}};
let otpToken='';
document.getElementById('registerForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);
try{if(!otpToken&&window.PHARMACARE_OTP_BACKEND_URL){const r=await fetch(window.PHARMACARE_OTP_BACKEND_URL+'/send-email-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:f.get('email')})});const j=await r.json();otpToken=j.token;document.getElementById('otpRow').hidden=false;msg.textContent='OTP sent to your email';return;}
if(otpToken){const r=await fetch(window.PHARMACARE_OTP_BACKEND_URL+'/verify-email-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:f.get('email'),code:f.get('otp'),token:otpToken})});if(!r.ok)throw new Error('Invalid OTP');}
const r=await createUserWithEmailAndPassword(auth,f.get('email'),f.get('password'));
await updateProfile(r.user,{displayName:f.get('first_name')+' '+f.get('second_name')});
await save(r.user,{firstName:f.get('first_name'),secondName:f.get('second_name'),mobile:f.get('mobile'),provider:'email-otp'});
location.href='dashboard.php';}catch(err){msg.textContent=err.message;}};}
