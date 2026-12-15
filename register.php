<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Create account - PharmaCare</title><link rel="stylesheet" href="assets/style.css"></head>
<body class="auth-page"><main class="auth-shell"><section class="auth-card"><h1>Create account</h1>
<form id="registerForm">
<p><label>First name</label><input name="first_name" required></p>
<p><label>Second name</label><input name="second_name" required></p>
<p><label>Email</label><input type="email" name="email" required></p>
<p><label>Mobile number</label><input type="tel" name="mobile" required></p>
<p><label>Password</label><input type="password" name="password" required minlength="6"></p>
<p id="otpRow" hidden><label>Email OTP</label><input name="otp" inputmode="numeric" maxlength="6"></p>
<button type="submit" class="btn">Create account</button>
<button type="button" id="googleBtn" class="btn"><img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" width="18"> Continue with Google</button>
<p id="msg"></p><p>Already have an account? <a href="login.php">Sign in</a></p></form></section></main>
<script src="assets/js/firebase-config.js"></script>
<script type="module" src="assets/js/auth-firebase.js"></script></body></html>
