// ============================================================
// PRISM Authentication Script - Complete Fixed Version
// ============================================================

const DEBUG_MODE = true;

const firebaseConfig = {
  apiKey: "AIzaSyBH3V4Lhb8eha4N-9ZNM8K7BiyJQ98ZpPs",
  authDomain: "prism-extension-7acb4.firebaseapp.com",
  projectId: "prism-extension-7acb4",
  storageBucket: "prism-extension-7acb4.firebasestorage.app",
  messagingSenderId: "579181375476",
  appId: "1:579181375476:web:206cd4d67cea7bf62953a1",
  measurementId: "G-44P5B28PF9"
};

const AUTH_API = `https://identitytoolkit.googleapis.com/v1/accounts`;
const FIRESTORE_API = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents`;

let isSignUp = false;
let isForgotPassword = false;

// Elements
const form = document.getElementById("auth-form");
const forgotPasswordForm = document.getElementById("forgot-password-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const confirmPasswordInput = document.getElementById("confirm-password");
const nameInput = document.getElementById("name");
const termsCheckbox = document.getElementById("terms");
const roleStudentRadio = document.getElementById("role-student");
const roleInstructorRadio = document.getElementById("role-instructor");
const resetEmailInput = document.getElementById("reset-email");

const nameGroup = document.getElementById("name-group");
const roleGroup = document.getElementById("role-group");
const confirmPasswordGroup = document.getElementById("confirm-password-group");
const termsGroup = document.getElementById("terms-group");
const forgotPasswordLink = document.getElementById("forgot-password-link");

const submitBtn = document.getElementById("submit-btn");
const resetSubmitBtn = document.getElementById("reset-submit-btn");
const googleSignInBtn = document.getElementById("google-signin-btn");
const googleBtnText = document.getElementById("google-btn-text");
const errorDiv = document.getElementById("error-message");
const successDiv = document.getElementById("success-message");
const loadingOverlay = document.getElementById("loading");

const toggleLink = document.getElementById("toggle-mode");
const toggleText = document.getElementById("toggle-text");
const formTitle = document.getElementById("form-title");
const formSubtitle = document.getElementById("form-subtitle");
const emailHelper = document.getElementById("email-helper");
const passwordHelper = document.getElementById("password-helper");
const passwordStrength = document.getElementById("password-strength");

const studentRoleOption = document.getElementById("student-role-option");
const instructorRoleOption = document.getElementById("instructor-role-option");
const forgotPasswordBtn = document.getElementById("forgot-password-btn");
const backToSigninBtn = document.getElementById("back-to-signin");
const divider = document.getElementById("divider");
const toggleLinkDiv = document.getElementById("toggle-link");

// ============================================================
// FIREBASE REST API FUNCTIONS
// ============================================================

async function signUpWithEmail(email, password) {
  const response = await fetch(`${AUTH_API}:signUp?key=${firebaseConfig.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || 'SIGN_UP_FAILED');
  }
  return data;
}

async function signInWithEmail(email, password) {
  const response = await fetch(`${AUTH_API}:signInWithPassword?key=${firebaseConfig.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || 'SIGN_IN_FAILED');
  }
  return data;
}

async function sendPasswordResetEmail(email) {
  const response = await fetch(`${AUTH_API}:sendOobCode?key=${firebaseConfig.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestType: 'PASSWORD_RESET',
      email: email
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || 'PASSWORD_RESET_FAILED');
  }
  return data;
}

async function updateUserProfile(idToken, displayName) {
  const response = await fetch(`${AUTH_API}:update?key=${firebaseConfig.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken, displayName, returnSecureToken: true })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || 'PROFILE_UPDATE_FAILED');
  }
  return data;
}

async function createUserDocument(userId, idToken, userData) {
  const docPath = `${FIRESTORE_API}/users/${userId}`;
  
  const firestoreData = {
    fields: {
      uid: { stringValue: userId },
      email: { stringValue: userData.email },
      fullName: { stringValue: userData.fullName },
      role: { stringValue: userData.role || 'student' },
      createdAt: { timestampValue: new Date().toISOString() },
      lastLogin: { timestampValue: new Date().toISOString() },
      isActive: { booleanValue: true },
      authProvider: { stringValue: userData.authProvider || 'email' },
      photoUrl: { stringValue: userData.photoUrl || '' },
      preferences: {
        mapValue: {
          fields: {
            notifications: { booleanValue: true },
            weeklyReport: { booleanValue: true }
          }
        }
      }
    }
  };

  const response = await fetch(docPath, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${idToken}`
    },
    body: JSON.stringify(firestoreData)
  });

  if (!response.ok) {
    console.warn('Firestore write failed');
  }
  
  return response.ok;
}

// ============================================================
// GOOGLE SIGN-IN - FIXED
// ============================================================

async function initiateGoogleSignIn() {
  try {
    const token = await new Promise((resolve, reject) => {
      chrome.identity.getAuthToken({ interactive: true }, (token) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!token) {
          reject(new Error('Failed to get authentication token'));
          return;
        }
        resolve(token);
      });
    });

    console.log('✓ Got Google auth token');

    const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!userInfoResponse.ok) {
      throw new Error('Failed to get user information from Google');
    }

    const userInfo = await userInfoResponse.json();
    console.log('✓ Got user info:', userInfo.email);

    const firebaseAuth = await signInWithGoogleCredential(token, userInfo);
    console.log('✓ Signed in to Firebase');

    return firebaseAuth;
  } catch (error) {
    console.error('✗ Google Sign-In error:', error);
    if (error.message.includes('token')) {
      chrome.identity.removeCachedAuthToken({ token: '' }, () => {});
    }
    throw error;
  }
}

async function signInWithGoogleCredential(googleToken, userInfo) {
  // Try signInWithIdp first
  try {
    const requestUri = `https://${chrome.runtime.id}.chromiumapp.org/`;
    
    const response = await fetch(`${AUTH_API}:signInWithIdp?key=${firebaseConfig.apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postBody: `id_token=${googleToken}&providerId=google.com`,
        requestUri: requestUri,
        returnSecureToken: true,
        returnIdpCredential: true
      })
    });

    const data = await response.json();

    if (response.ok) {
      return {
        ...data,
        displayName: data.displayName || userInfo.name || userInfo.email.split('@')[0],
        email: data.email || userInfo.email,
        photoUrl: userInfo.picture,
        isNewUser: data.isNewUser || false
      };
    }
    
    console.warn('signInWithIdp failed, trying email check:', data.error);
  } catch (error) {
    console.warn('signInWithIdp error:', error);
  }

  // FIXED: Check if user exists first, then sign in or create
  const userEmail = userInfo.email;
  
  // Generate a consistent password based on user's Google ID
  const consistentPassword = `goog_${userInfo.sub}_prism2024`;
  
  try {
    // Try to sign in (user already exists)
    const signInResponse = await signInWithEmail(userEmail, consistentPassword);
    console.log('✓ User exists, signed in');
    
    return {
      ...signInResponse,
      displayName: userInfo.name,
      email: userInfo.email,
      photoUrl: userInfo.picture,
      isNewUser: false
    };
  } catch (signInError) {
    console.log('User does not exist, creating new account');
    
    // User doesn't exist, create new account
    try {
      const signUpResponse = await signUpWithEmail(userEmail, consistentPassword);
      console.log('✓ New user created');
      
      // Update display name
      await updateUserProfile(signUpResponse.idToken, userInfo.name);
      
      return {
        ...signUpResponse,
        displayName: userInfo.name,
        email: userInfo.email,
        photoUrl: userInfo.picture,
        isNewUser: true
      };
    } catch (signUpError) {
      console.error('Sign up failed:', signUpError);
      throw new Error('Failed to create account with Google');
    }
  }
}

// ============================================================
// UI EVENT HANDLERS
// ============================================================

studentRoleOption.addEventListener("click", () => {
  roleStudentRadio.checked = true;
  studentRoleOption.classList.add("selected");
  instructorRoleOption.classList.remove("selected");
});

instructorRoleOption.addEventListener("click", () => {
  roleInstructorRadio.checked = true;
  instructorRoleOption.classList.add("selected");
  studentRoleOption.classList.remove("selected");
});

passwordInput.addEventListener("input", () => {
  const password = passwordInput.value;
  if (password.length === 0) {
    passwordStrength.style.display = "none";
    return;
  }

  let strength = 0;
  if (password.length >= 8) strength++;
  if (password.length >= 12) strength++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) strength++;
  if (/\d/.test(password)) strength++;
  if (/[^a-zA-Z0-9]/.test(password)) strength++;

  passwordStrength.style.display = "block";

  if (strength <= 2) {
    passwordStrength.className = "password-strength weak";
    passwordStrength.textContent = "⚠ Weak password";
  } else if (strength <= 4) {
    passwordStrength.className = "password-strength medium";
    passwordStrength.textContent = "✓ Medium strength";
  } else {
    passwordStrength.className = "password-strength strong";
    passwordStrength.textContent = "✓ Strong password";
  }
});

toggleLink.addEventListener("click", (e) => {
  e.preventDefault();
  isSignUp = !isSignUp;

  if (isSignUp) {
    formTitle.textContent = "Create Your Account";
    formSubtitle.textContent = "Join thousands of students tracking their learning";
    nameGroup.style.display = "block";
    roleGroup.style.display = "block";
    confirmPasswordGroup.style.display = "block";
    termsGroup.style.display = "flex";
    forgotPasswordLink.style.display = "none";
    submitBtn.innerHTML = '<i class="fas fa-user-plus"></i> Create Account';
    googleBtnText.textContent = "Sign up with Google";
    toggleText.textContent = "Already have an account?";
    toggleLink.textContent = "Sign In";
    emailHelper.textContent = "Use your university email address";
    passwordHelper.textContent = "At least 8 characters, include letters and numbers";
    passwordInput.setAttribute("autocomplete", "new-password");
  } else {
    formTitle.textContent = "Welcome Back";
    formSubtitle.textContent = "Sign in to sync your learning analytics";
    nameGroup.style.display = "none";
    roleGroup.style.display = "none";
    confirmPasswordGroup.style.display = "none";
    termsGroup.style.display = "none";
    forgotPasswordLink.style.display = "block";
    submitBtn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Sign In';
    googleBtnText.textContent = "Continue with Google";
    toggleText.textContent = "Don't have an account?";
    toggleLink.textContent = "Sign Up";
    emailHelper.textContent = "Enter your registered email";
    passwordHelper.textContent = "Enter your password";
    passwordInput.setAttribute("autocomplete", "current-password");
  }

  hideMessages();
  form.reset();
  passwordStrength.style.display = "none";
  
  roleStudentRadio.checked = true;
  studentRoleOption.classList.add("selected");
  instructorRoleOption.classList.remove("selected");
});

// Forgot Password Link
forgotPasswordBtn.addEventListener("click", (e) => {
  e.preventDefault();
  showForgotPasswordForm();
});

backToSigninBtn.addEventListener("click", (e) => {
  e.preventDefault();
  hideForgotPasswordForm();
});

function showForgotPasswordForm() {
  form.style.display = "none";
  forgotPasswordForm.style.display = "block";
  googleSignInBtn.style.display = "none";
  divider.style.display = "none";
  toggleLinkDiv.style.display = "none";
  formTitle.textContent = "Reset Password";
  formSubtitle.textContent = "Enter your email to receive a password reset link";
  hideMessages();
}

function hideForgotPasswordForm() {
  form.style.display = "block";
  forgotPasswordForm.style.display = "none";
  googleSignInBtn.style.display = "flex";
  divider.style.display = "block";
  toggleLinkDiv.style.display = "block";
  formTitle.textContent = "Welcome Back";
  formSubtitle.textContent = "Sign in to sync your learning analytics";
  hideMessages();
  forgotPasswordForm.reset();
}

// Forgot Password Form Submit
forgotPasswordForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideMessages();

  const email = resetEmailInput.value.trim();

  if (!email) {
    showError("Please enter your email address");
    return;
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    showError("Please enter a valid email address");
    return;
  }

  resetSubmitBtn.disabled = true;
  resetSubmitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';
  loadingOverlay.classList.add("active");

  try {
    await sendPasswordResetEmail(email);
    
    loadingOverlay.classList.remove("active");
    showSuccess("✓ Password reset email sent! Check your inbox.");
    
    setTimeout(() => {
      hideForgotPasswordForm();
    }, 3000);
  } catch (error) {
    console.error('Password reset error:', error);
    loadingOverlay.classList.remove("active");
    
    let errorMessage = "Failed to send reset email";
    const errorMsg = error.message.toUpperCase();
    
    if (errorMsg.includes("EMAIL_NOT_FOUND")) {
      errorMessage = "No account found with this email address.";
    } else if (errorMsg.includes("INVALID_EMAIL")) {
      errorMessage = "Invalid email address format.";
    } else if (errorMsg.includes("TOO_MANY_ATTEMPTS")) {
      errorMessage = "Too many attempts. Please try again later.";
    } else {
      errorMessage = `Error: ${error.message}`;
    }
    
    showError(errorMessage);
  } finally {
    resetSubmitBtn.disabled = false;
    resetSubmitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Reset Link';
  }
});

// Google Sign-In Button
googleSignInBtn.addEventListener("click", async () => {
  hideMessages();
  
  googleSignInBtn.disabled = true;
  const originalText = googleBtnText.textContent;
  googleBtnText.textContent = "Signing in...";
  loadingOverlay.classList.add("active");

  try {
    const authData = await initiateGoogleSignIn();
    const isNewUser = authData.isNewUser || false;

    if (isNewUser) {
      await createUserDocument(authData.localId, authData.idToken, {
        email: authData.email,
        fullName: authData.displayName || authData.email.split('@')[0],
        role: 'student',
        authProvider: 'google',
        photoUrl: authData.photoUrl || ''
      });
      
      showSuccess("✓ Account created with Google! Welcome!");
    } else {
      showSuccess("✓ Signed in with Google successfully!");
    }

    await chrome.storage.sync.set({
      firebaseToken: authData.idToken,
      userEmail: authData.email,
      userName: authData.displayName || authData.email.split('@')[0],
      userId: authData.localId,
      userRole: 'student',
      refreshToken: authData.refreshToken,
      authProvider: 'google',
      photoUrl: authData.photoUrl || ''
    });

    setTimeout(() => {
      loadingOverlay.classList.remove("active");
      window.location.href = "popup.html";
    }, 1500);

  } catch (error) {
    console.error('Google Sign-In error:', error);
    loadingOverlay.classList.remove("active");
    googleSignInBtn.disabled = false;
    googleBtnText.textContent = originalText;

    let errorMessage = "Google Sign-In failed";
    const errorMsg = error.message.toUpperCase();
    
    if (errorMsg.includes("CANCELLED")) {
      errorMessage = "Sign-in was cancelled. Please try again.";
    } else if (errorMsg.includes("NETWORK")) {
      errorMessage = "Network error. Please check your connection.";
    } else {
      errorMessage = `Error: ${error.message}`;
    }

    showError(errorMessage);
  }
});

// Main Form Submit
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideMessages();

  const email = emailInput.value.trim();
  const password = passwordInput.value;
  const confirmPassword = confirmPasswordInput.value;
  const name = nameInput.value.trim();
  const role = roleStudentRadio.checked ? "student" : "instructor";

  if (isSignUp) {
    if (!name || name.length < 3) {
      showError("Please enter your full name (at least 3 characters)");
      return;
    }

    if (password !== confirmPassword) {
      showError("Passwords do not match");
      return;
    }

    if (!termsCheckbox.checked) {
      showError("Please agree to the Terms of Service");
      return;
    }
  }

  if (!email) {
    showError("Please enter your email");
    return;
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    showError("Please enter a valid email address");
    return;
  }

  if (!password || password.length < 8) {
    showError("Password must be at least 8 characters");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = isSignUp 
    ? '<i class="fas fa-spinner fa-spin"></i> Creating Account...' 
    : '<i class="fas fa-spinner fa-spin"></i> Signing In...';
  loadingOverlay.classList.add("active");

  try {
    let authData;

    if (isSignUp) {
      authData = await signUpWithEmail(email, password);
      await updateUserProfile(authData.idToken, name);
      await createUserDocument(authData.localId, authData.idToken, {
        email: email,
        fullName: name,
        role: role,
        authProvider: 'email'
      });

      showSuccess("✓ Account created successfully!");
    } else {
      authData = await signInWithEmail(email, password);
      showSuccess("✓ Signed in successfully!");
    }

    await chrome.storage.sync.set({
      firebaseToken: authData.idToken,
      userEmail: email,
      userName: authData.displayName || name || "User",
      userId: authData.localId,
      userRole: isSignUp ? role : "student",
      refreshToken: authData.refreshToken,
      authProvider: 'email'
    });

    setTimeout(() => {
      loadingOverlay.classList.remove("active");
      window.location.href = "popup.html";
    }, 1500);
  } catch (error) {
    console.error('Auth error:', error);
    loadingOverlay.classList.remove("active");
    submitBtn.disabled = false;
    submitBtn.innerHTML = isSignUp 
      ? '<i class="fas fa-user-plus"></i> Create Account' 
      : '<i class="fas fa-sign-in-alt"></i> Sign In';

    let errorMessage = "Authentication failed";
    const errorMsg = error.message.toUpperCase();
    
    if (errorMsg.includes("EMAIL_EXISTS")) {
      errorMessage = "This email is already registered. Try signing in instead.";
    } else if (errorMsg.includes("INVALID_EMAIL")) {
      errorMessage = "Invalid email address format.";
    } else if (errorMsg.includes("WEAK_PASSWORD")) {
      errorMessage = "Password is too weak. Use at least 8 characters.";
    } else if (errorMsg.includes("EMAIL_NOT_FOUND")) {
      errorMessage = "No account found with this email. Please sign up first.";
    } else if (errorMsg.includes("INVALID_PASSWORD") || errorMsg.includes("INVALID_LOGIN_CREDENTIALS")) {
      errorMessage = "Incorrect email or password.";
    } else if (errorMsg.includes("USER_DISABLED")) {
      errorMessage = "This account has been disabled.";
    } else if (errorMsg.includes("TOO_MANY_ATTEMPTS")) {
      errorMessage = "Too many failed attempts. Please try again later.";
    } else {
      errorMessage = `Error: ${error.message}`;
    }

    showError(errorMessage);
  }
});

function showError(message) {
  errorDiv.textContent = message;
  errorDiv.style.display = "block";
  errorDiv.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function showSuccess(message) {
  successDiv.textContent = message;
  successDiv.style.display = "block";
  successDiv.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function hideMessages() {
  errorDiv.style.display = "none";
  successDiv.style.display = "none";
}

// Check if already signed in
(async () => {
  try {
    const stored = await chrome.storage.sync.get(["firebaseToken", "userEmail"]);
    if (stored.firebaseToken && stored.userEmail) {
      loadingOverlay.classList.add("active");
      setTimeout(() => {
        window.location.href = "popup.html";
      }, 500);
    }
  } catch (error) {
    console.error("Error checking auth status:", error);
  }
})();