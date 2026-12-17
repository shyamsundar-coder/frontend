
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  onAuthStateChanged,
  signOut,
  updateProfile,
  sendPasswordResetEmail
} from 'firebase/auth';

import { auth, googleProvider } from './firebase.js';

const screen = document.getElementById('rf-auth-screen');
const form = document.getElementById('rf-auth-form');
const nameInput = document.getElementById('rf-auth-name');
const nameLabel = document.getElementById('rf-name-label');
const emailInput = document.getElementById('rf-auth-email');
const passwordInput = document.getElementById('rf-auth-password');
const submitButton = document.getElementById('rf-auth-submit');
const googleButton = document.getElementById('rf-google-login');
const switchButton = document.getElementById('rf-auth-switch');
const switchText = document.getElementById('rf-auth-switch-text');
const title = document.getElementById('rf-auth-title');
const subtitle = document.getElementById('rf-auth-subtitle');
const message = document.getElementById('rf-auth-message');
const forgotButton = document.getElementById('rf-forgot-password');
const passwordToggle = document.getElementById('rf-password-toggle');
const logoutButton = document.getElementById('rf-logout');

let isSignup = false;
let introObserverStarted = false;

function showMessage(text, success = false) {
  message.textContent = text;
  message.style.color = success ? '#8ee6b0' : '#ff9b9b';
}

function setMode(signup) {
  isSignup = signup;

  title.textContent = signup ? 'Create your account.' : 'Welcome back.';
  subtitle.textContent = signup
    ? 'Join RIGFORGE and build your perfect setup.'
    : 'Sign in to continue to your gaming world.';

  nameInput.hidden = !signup;
  nameLabel.hidden = !signup;
  nameInput.required = signup;

  submitButton.textContent = signup ? 'Create account' : 'Sign in';
  switchText.textContent = signup
    ? 'Already have an account?'
    : 'New to RIGFORGE?';

  switchButton.textContent = signup ? 'Sign in' : 'Create account';
  forgotButton.hidden = signup;
  passwordInput.autocomplete = signup ? 'new-password' : 'current-password';

  showMessage('');
}

switchButton.addEventListener('click', () => {
  setMode(!isSignup);
});

passwordToggle.addEventListener('click', () => {
  const showing = passwordInput.type === 'text';
  passwordInput.type = showing ? 'password' : 'text';
  passwordToggle.textContent = showing ? 'Show' : 'Hide';
});

function firebaseError(error) {
  const messages = {
    'auth/email-already-in-use': 'This email already has an account. Please sign in.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/weak-password': 'Password must contain at least 6 characters.',
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/user-disabled': 'This account has been disabled.',
    'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
    'auth/network-request-failed': 'Network error. Please try again.',
    'auth/unauthorized-domain': 'This website domain is not authorized in Firebase.'
  };

  return messages[error.code] || error.message || 'Authentication failed. Please try again.';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  submitButton.disabled = true;
  submitButton.textContent = 'Please wait...';
  showMessage('');

  try {
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (isSignup) {
      const result = await createUserWithEmailAndPassword(auth, email, password);
      const name = nameInput.value.trim();

      if (name) {
        await updateProfile(result.user, { displayName: name });
      }
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (error) {
    showMessage(firebaseError(error));
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = isSignup ? 'Create account' : 'Sign in';
  }
});

googleButton.addEventListener('click', async () => {
  googleButton.disabled = true;
  showMessage('');

  try {
    await signInWithPopup(auth, googleProvider);
  } catch (error) {
    showMessage(firebaseError(error));
  } finally {
    googleButton.disabled = false;
  }
});

forgotButton.addEventListener('click', async () => {
  const email = emailInput.value.trim();

  if (!email) {
    showMessage('Enter your email address first.');
    emailInput.focus();
    return;
  }

  try {
    await sendPasswordResetEmail(auth, email);
    showMessage('Password reset email sent. Check your inbox.', true);
  } catch (error) {
    showMessage(firebaseError(error));
  }
});

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;

  try {
    await signOut(auth);

    passwordInput.value = '';
    setMode(false);
    screen.hidden = false;

  } catch (error) {
    showMessage(firebaseError(error));
  } finally {
    logoutButton.disabled = false;
  }
});

function introIsVisible() {
  const intro = document.getElementById('intro-screen');

  if (!intro) return false;

  const style = getComputedStyle(intro);

  return !intro.hidden &&
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    Number(style.opacity) !== 0;
}

function showLoginWhenIntroEnds() {
  if (auth.currentUser) return;

  if (!introIsVisible()) {
    screen.hidden = false;
  }
}

function watchIntroOnce() {
  if (introObserverStarted) return;
  introObserverStarted = true;

  const intro = document.getElementById('intro-screen');
  const video = document.getElementById('intro-video');

  if (video) {
    video.addEventListener('ended', () => {
      setTimeout(showLoginWhenIntroEnds, 400);
    });

    video.addEventListener('error', showLoginWhenIntroEnds);
  }

  if (intro) {
    const observer = new MutationObserver(showLoginWhenIntroEnds);

    observer.observe(intro, {
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden']
    });
  }

  setTimeout(showLoginWhenIntroEnds, 9000);

  if (!introIsVisible()) {
    showLoginWhenIntroEnds();
  }
}

onAuthStateChanged(auth, (user) => {
  if (user) {
    screen.hidden = true;
    logoutButton.hidden = false;
    logoutButton.textContent = 'Sign out';
  } else {
    logoutButton.hidden = true;
    watchIntroOnce();
  }
});

setMode(false);
