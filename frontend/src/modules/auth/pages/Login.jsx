// src/modules/auth/pages/Login.jsx
import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Lock,
  User,
  ShieldCheck,
  Camera,
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CalendarCheck,
  FileText,
  Sun,
  Moon,
  Globe,
  HelpCircle,
  Mail,
  CheckCircle2,
  Sparkles
} from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { useTheme } from '../../../context/ThemeContext.jsx';
import { getHomeRouteForRoles } from '../../../auth/roles.js';
import { useToast } from '../../../context/ToastContext.jsx';
import { WebcamCapture } from '../components/WebcamCapture.jsx';
import { LivenessChallenge } from '../components/LivenessChallenge.jsx';
import TechnomoldRevealLogo from '../components/TechnomoldRevealLogo.jsx';
import { authApi } from '../../../api/index.js';
import './Login.css';

// Multilingual translations dictionary (English, Hindi, Telugu)
const i18n = {
  en: {
    heroHeadline: 'Your work day,',
    heroHeadlineHighlight: 'in one place.',
    heroSubtitle: 'Mark attendance, apply for leave and view payslips, securely with face verification.',
    statsStrip: '500+ Employees · 99.9% Uptime · 1:1 Face Match',
    featFaceTitle: 'Face Attendance',
    featFaceDesc: 'Contactless 1:1 biometric sign-in with live active anti-spoof checks.',
    featLeaveTitle: 'Leave & Approvals',
    featLeaveDesc: 'Apply for leave, check balance quotas and track real-time manager approvals.',
    featPayTitle: 'Payslips',
    featPayDesc: 'Download salary slips, view tax deductions, and access Form 16 anytime.',
    step1: 'Credentials',
    step2: 'Face verification',
    cardTitle: 'Sign in to your account',
    cardSubtitle: 'Enter your official company credentials to continue',
    labelEmail: 'Employee ID or Work Email',
    labelPassword: 'Password',
    placeholderEmail: 'Employee ID or work email',
    hintEmail: 'Use your Employee ID (e.g. TM001) or work email (name@technomold.in)',
    placeholderPassword: 'Enter your password',
    rememberTitle: 'Remember this device',
    rememberSub: 'Only on your personal device',
    forgotPassword: 'Forgot password?',
    btnSubmit: 'Sign in & verify face',
    securityBadge: '256-bit encrypted · Face data is never stored',
    cameraNotice: "You'll be asked to allow camera access for face verification.",
    statusOperational: 'All systems operational',
    helpSupport: 'Need help? Contact support@technomold.in',
    tips: [
      'Tip: Ensure clear front lighting before starting Step 2 face verification.',
      'Reminder: Submit planned leave requests 48 hours ahead for faster approvals.',
      'Security: Never share your corporate password or recovery OTP with anyone.',
      'Update: Monthly payslips and Form 16 tax summaries are ready in Payroll.'
    ]
  },
  hi: {
    heroHeadline: 'आपका कार्य दिवस,',
    heroHeadlineHighlight: 'एक ही स्थान पर।',
    heroSubtitle: 'चेहरा प्रमाणीकरण के साथ सुरक्षित रूप से उपस्थिति दर्ज करें, छुट्टी के लिए आवेदन करें और वेतन पर्ची देखें।',
    statsStrip: '500+ कर्मचारी · 99.9% अपटाइम · 1:1 फेस मैच',
    featFaceTitle: 'फेस अटेंडेंस',
    featFaceDesc: 'लाइव एंटी-स्पूफ सुरक्षा के साथ संपर्क रहित 1:1 बायोमेट्रिक साइन-इन।',
    featLeaveTitle: 'छुट्टी और अनुमोदन',
    featLeaveDesc: 'छुट्टी आवेदन करें, कोटा बैलेंस जांचें और रीयल-टाइम अनुमोदन ट्रैक करें।',
    featPayTitle: 'वेतन पर्ची (पेस्लिप)',
    featPayDesc: 'सैलरी स्लिप डाउनलोड करें, टैक्स कटौती देखें और फॉर्म 16 प्राप्त करें।',
    step1: 'क्रेडेंशियल्स',
    step2: 'फेस वेरिफिकेशन',
    cardTitle: 'अपने खाते में साइन इन करें',
    cardSubtitle: 'जारी रखने के लिए आधिकारिक कंपनी विवरण दर्ज करें',
    labelEmail: 'कर्मचारी आईडी या कार्य ईमेल',
    labelPassword: 'पासवर्ड',
    placeholderEmail: 'कर्मचारी आईडी या कार्य ईमेल',
    hintEmail: 'अपनी कर्मचारी आईडी (जैसे TM001) या कार्य ईमेल दर्ज करें',
    placeholderPassword: 'अपना पासवर्ड दर्ज करें',
    rememberTitle: 'यह डिवाइस याद रखें',
    rememberSub: 'केवल आपके व्यक्तिगत डिवाइस पर',
    forgotPassword: 'पासवर्ड भूल गए?',
    btnSubmit: 'साइन इन करें और चेहरा सत्यापित करें',
    securityBadge: '256-बिट एन्क्रिप्टेड · चेहरे का डेटा कभी संग्रहीत नहीं होता',
    cameraNotice: 'चेहरा सत्यापन के लिए आपसे कैमरा अनुमति मांगी जाएगी।',
    statusOperational: 'सभी प्रणालियां सामान्य रूप से कार्यरत हैं',
    helpSupport: 'सहायता चाहिए? support@technomold.in पर संपर्क करें',
    tips: [
      'सुझाव: फेस वेरिफिकेशन शुरू करने से पहले चेहरे पर पर्याप्त रोशनी रखें।',
      'अनुस्मारक: त्वरित अनुमोदन के लिए छुट्टी का आवेदन 48 घंटे पहले करें।',
      'सुरक्षा: अपना पासवर्ड या ओटीपी कभी किसी के साथ साझा न करें।',
      'अपडेट: मासिक पेस्लिप और फॉर्म 16 अब पेरोल अनुभाग में उपलब्ध हैं।'
    ]
  },
  te: {
    heroHeadline: 'మీ పని దినం,',
    heroHeadlineHighlight: 'ఒకే చోట.',
    heroSubtitle: 'ముఖ గుర్తింపుతో సురక్షితంగా హాజరు నమోదు చేయండి, సెలవులకు దరఖాస్తు చేసుకోండి మరియు పేస్లిప్‌లను చూడండి.',
    statsStrip: '500+ ఉద్యోగులు · 99.9% అప్‌టైమ్ · 1:1 ఫేస్ మ్యాచ్',
    featFaceTitle: 'ఫేస్ అటెండెన్స్',
    featFaceDesc: 'లైవ్ యాంటీ-స్పూఫ్ రక్షణతో కాంటాక్ట్‌లెస్ 1:1 బయోమెట్రిక్ సైన్-ఇన్.',
    featLeaveTitle: 'సెలవులు & ఆమోదాలు',
    featLeaveDesc: 'సెలవులకు దరఖాస్తు చేయండి, బ్యాలెన్స్ కోటాను తనిఖీ చేయండి మరియు మేనేజర్ ఆమోదాలను ట్రాక్ చేయండి.',
    featPayTitle: 'పేస్లిప్‌లు',
    featPayDesc: 'జీతం స్లిప్‌లను డౌన్‌లోడ్ చేయండి, పన్ను వివరాలను తనిఖీ చేయండి మరియు ఫారం 16 పొందండి.',
    step1: 'వివరాలు',
    step2: 'ఫేస్ వెరిఫికేషన్',
    cardTitle: 'మీ ఖాతాలోకి సైన్ ఇన్ చేయండి',
    cardSubtitle: 'కొనసాగించడానికి అధికారిక కంపెనీ వివరాలను నమోదు చేయండి',
    labelEmail: 'ఉద్యోగి ID లేదా వర్క్ ఈమెయిల్',
    labelPassword: 'పాస్‌వర్డ్',
    placeholderEmail: 'ఉద్యోగి ID లేదా వర్క్ ఈమెయిల్',
    hintEmail: 'మీ ఉద్యోగి ID (ఉదా. TM001) లేదా వర్క్ ఈమెయిల్ నమోదు చేయండి',
    placeholderPassword: 'మీ పాస్‌వర్డ్ నమోదు చేయండి',
    rememberTitle: 'ఈ పరికరాన్ని గుర్తుంచుకోండి',
    rememberSub: 'మీ వ్యక్తిగత పరికరంలో మాత్రమే',
    forgotPassword: 'పాస్‌వర్డ్ మర్చిపోయారా?',
    btnSubmit: 'సైన్ ఇన్ చేసి ముఖాన్ని ధృవీకరించండి',
    securityBadge: '256-బిట్ ఎన్‌క్రిప్టెడ్ · ఫేస్ డేటా ఎప్పుడూ సేవ్ చేయబడదు',
    cameraNotice: 'ముఖ ధృవీకరణ కోసం కెమెరా అనుమతి అభ్యర్థించబడుతుంది.',
    statusOperational: 'అన్ని వ్యవస్థలు సాధారణంగా పనిచేస్తున్నాయి',
    helpSupport: 'సహాయం కావాలా? support@technomold.in సంప్రదించండి',
    tips: [
      'సూచన: ఫేస్ వెరిఫికేషన్ ముందు ముఖంపై స్పష్టమైన వెలుతురు ఉండేలా చూసుకోండి.',
      'రిమైండర్: త్వరిత ఆమోదం కోసం సెలవు దరఖాస్తును 48 గంటల ముందే సమర్పించండి.',
      'భద్రత: మీ పాస్‌వర్డ్ లేదా రికవరీ OTP ని ఎవరితోనూ పంచుకోవద్దు.',
      'అప్‌డేట్: నెలవారీ పేస్లిప్‌లు మరియు ఫారం 16 పేరోల్‌లో అందుబాటులో ఉన్నాయి.'
    ]
  }
};

function validateIdentifier(rawValue) {
  const value = rawValue.trim();
  if (!value) {
    return 'Please enter your Employee ID or work email.';
  }
  if (value.includes('@')) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!emailPattern.test(value)) {
      return 'Enter a valid work email (e.g. name@technomold.in).';
    }
    return '';
  }
  const empIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{1,31}$/;
  if (!empIdPattern.test(value)) {
    return 'Enter a valid Employee ID (e.g. TM001) or work email.';
  }
  return '';
}

export function Login() {
  const {
    user,
    isAuthenticated,
    needsFaceEnrollment,
    login,
    refreshChallenge,
    completeFaceLogin,
    pending2FA,
    setPending2FA
  } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const webcamRef = useRef(null);
  const submittingRef = useRef(false);
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);

  // Localization & Theme state
  const [lang, setLang] = useState('en');
  const { theme, toggleTheme } = useTheme();
  const t = i18n[lang] || i18n.en;

  // Rotating announcement / tip index (every 5 seconds)
  const [tipIndex, setTipIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setTipIndex((prev) => (prev + 1) % (t.tips?.length || 4));
    }, 5000);
    return () => clearInterval(timer);
  }, [t.tips?.length]);

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated || user) {
      navigate(needsFaceEnrollment ? '/enroll' : getHomeRouteForRoles(user?.roles), { replace: true });
    }
  }, [isAuthenticated, user, needsFaceEnrollment, navigate]);

  // Password & inline validation state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [showPwdHint, setShowPwdHint] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({ identifier: '', password: '' });
  const [shakeKey, setShakeKey] = useState(0);

  // 2FA Face Verification state
  const [faceLoading, setFaceLoading] = useState(false);
  const [faceError, setFaceError] = useState('');
  const [attemptsRemaining, setAttemptsRemaining] = useState(null);
  const [isLocked, setIsLocked] = useState(false);
  const [liveDetection, setLiveDetection] = useState(null);
  const [livenessPassed, setLivenessPassed] = useState(false);
  const [livenessFrames, setLivenessFrames] = useState([]);
  const [livenessResetKey, setLivenessResetKey] = useState(0);
  const [unlockLoading, setUnlockLoading] = useState(false);

  // Forgot Password state
  const [forgotState, setForgotState] = useState({
    active: false,
    step: 'email', // 'email' | 'code' | 'password'
    email: '',
    otpSessionId: '',
    otpCode: '',
    demoOtp: '',
    resetToken: '',
    newPassword: '',
    confirmPassword: '',
    showNewPassword: false,
    showConfirmPassword: false,
    loading: false,
    error: '',
    timer: 0
  });

  // Countdown timer for OTP resend
  useEffect(() => {
    if (!forgotState.active || forgotState.timer <= 0) return;
    const interval = setInterval(() => {
      setForgotState((prev) => ({
        ...prev,
        timer: Math.max(0, prev.timer - 1)
      }));
    }, 1000);
    return () => clearInterval(interval);
  }, [forgotState.active, forgotState.timer]);

  const handleForgotSendCode = async (e) => {
    if (e) e.preventDefault();
    const idErr = validateIdentifier(forgotState.email || '');
    if (idErr) {
      setShakeKey((k) => k + 1);
      setForgotState((prev) => ({ ...prev, error: idErr }));
      return;
    }
    setForgotState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const res = await authApi.forgotPasswordRequestCode(forgotState.email.trim());
      setForgotState((prev) => ({
        ...prev,
        loading: false,
        step: 'code',
        otpSessionId: res.otpSessionId,
        demoOtp: res.demoOtp || '',
        email: res.email || prev.email,
        timer: 60,
        error: ''
      }));
      showToast('Verification code dispatched to your email!', 'good');
    } catch (err) {
      setShakeKey((k) => k + 1);
      setForgotState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to send verification code.'
      }));
    }
  };

  const handleForgotVerifyCode = async (e) => {
    if (e) e.preventDefault();
    if (!forgotState.otpCode || forgotState.otpCode.trim().length !== 6) {
      setShakeKey((k) => k + 1);
      setForgotState((prev) => ({ ...prev, error: 'Please enter the 6-digit verification code.' }));
      return;
    }
    setForgotState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const res = await authApi.forgotPasswordVerifyCode(
        forgotState.otpSessionId,
        forgotState.otpCode.trim()
      );
      setForgotState((prev) => ({
        ...prev,
        loading: false,
        step: 'password',
        resetToken: res.resetToken,
        error: ''
      }));
      showToast('Verification code confirmed! Now enter your new password.', 'good');
    } catch (err) {
      setShakeKey((k) => k + 1);
      setForgotState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Verification failed.'
      }));
    }
  };

  const handleForgotResetPassword = async (e) => {
    if (e) e.preventDefault();
    if (!forgotState.newPassword) {
      setShakeKey((k) => k + 1);
      setForgotState((prev) => ({ ...prev, error: 'Please enter a new password.' }));
      return;
    }
    if (forgotState.newPassword.length < 8) {
      setShakeKey((k) => k + 1);
      setForgotState((prev) => ({
        ...prev,
        error: 'Password must be at least 8 characters long.'
      }));
      return;
    }
    if (
      !/[0-9]/.test(forgotState.newPassword) ||
      !/[^a-zA-Z0-9]/.test(forgotState.newPassword)
    ) {
      setShakeKey((k) => k + 1);
      setForgotState((prev) => ({
        ...prev,
        error: 'Password must include at least one number and one symbol.'
      }));
      return;
    }
    if (forgotState.newPassword !== forgotState.confirmPassword) {
      setShakeKey((k) => k + 1);
      setForgotState((prev) => ({
        ...prev,
        error: 'Passwords do not match. Please check and retype.'
      }));
      return;
    }

    setForgotState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const res = await authApi.forgotPasswordReset(
        forgotState.resetToken,
        forgotState.newPassword,
        forgotState.confirmPassword
      );
      showToast(
        res.message || 'Password reset successfully! Please sign in with your new password.',
        'good'
      );
      setIdentifier(forgotState.email);
      setPassword('');
      setFieldErrors({ identifier: '', password: '' });
      setForgotState({
        active: false,
        step: 'email',
        email: '',
        otpSessionId: '',
        otpCode: '',
        demoOtp: '',
        resetToken: '',
        newPassword: '',
        confirmPassword: '',
        showNewPassword: false,
        showConfirmPassword: false,
        loading: false,
        error: '',
        timer: 0
      });
    } catch (err) {
      setShakeKey((k) => k + 1);
      setForgotState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to reset password.'
      }));
    }
  };

  // Caps lock listener
  const handleKeyActivity = (e) => {
    if (e.getModifierState) {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const handleSelfUnlock = async () => {
    if (!identifier.trim()) {
      showToast('Please enter your Work Email or Employee ID first.', 'warn');
      return;
    }
    setUnlockLoading(true);
    try {
      const res = await authApi.unlockSelf(identifier.trim(), password);
      showToast(res.message || 'Account successfully unlocked! You can now sign in.', 'good');
      setErrorMessage('');
    } catch (err) {
      showToast(err.message || 'Failed to unlock account.', 'bad');
    } finally {
      setUnlockLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const idError = validateIdentifier(identifier);
    const pwdError = !password ? 'Please enter your password.' : '';

    if (idError || pwdError) {
      setFieldErrors({ identifier: idError, password: pwdError });
      setShakeKey((k) => k + 1);
      if (idError) {
        emailInputRef.current?.focus();
      } else {
        passwordInputRef.current?.focus();
      }
      return;
    }

    setFieldErrors({ identifier: '', password: '' });
    setLoading(true);

    try {
      const res = await login(identifier.trim(), password);
      if (res.requiresFace) {
        showToast('Password verified! Complete the live anti-spoof challenge to sign in.');
        setAttemptsRemaining(res.employee.failedAttemptsRemaining ?? null);
        setIsLocked(false);
        setFaceError('');
        setLivenessPassed(false);
        setLivenessFrames([]);
        setLivenessResetKey((k) => k + 1);
      } else if (res.needsFaceEnrollment) {
        showToast('First-time setup: Enroll your face via live camera to protect your profile.', 'info');
        navigate('/enroll', { replace: true });
      } else {
        showToast(`Welcome back, ${res.user.name}!`);
        navigate(getHomeRouteForRoles(res.user?.roles), { replace: true });
      }
    } catch (err) {
      setShakeKey((k) => k + 1);
      setErrorMessage(err.message || 'Login failed. Please check credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshChallenge = async () => {
    setFaceError('');
    try {
      await refreshChallenge();
      setLivenessPassed(false);
      setLivenessFrames([]);
      setLivenessResetKey((k) => k + 1);
      showToast('Issued new one-time liveness challenge (45s TTL).', 'info');
    } catch (err) {
      setFaceError(err.message || 'Failed to refresh liveness challenge.');
    }
  };

  const executeFaceVerification = async (framesToVerify) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setFaceError('');
    setFaceLoading(true);

    try {
      const res = await completeFaceLogin(framesToVerify);
      const matchPct = Math.round(
        (res.matchScore !== undefined ? res.matchScore : res.similarity || 0.95) * 100
      );
      const targetRoute = getHomeRouteForRoles(res.user?.roles);
      showToast(`Face verified (${matchPct}% match). Redirecting to Dashboard...`, 'good');
      navigate(targetRoute, { replace: true });
      setTimeout(() => {
        if (window.location.pathname !== targetRoute) {
          window.location.replace(targetRoute);
        }
      }, 120);
    } catch (err) {
      const msg = err.message || 'Face verification failed. Please retry the live challenge.';
      showToast(msg, 'bad');

      const remaining =
        err.data?.attemptsRemaining !== undefined ? err.data.attemptsRemaining : attemptsRemaining;
      setAttemptsRemaining(remaining);

      if (
        err.data?.locked ||
        (err.status === 403 && typeof remaining === 'number' && remaining <= 0)
      ) {
        setIsLocked(true);
        setFaceError(err.message || 'Account has been locked for security. HR has been notified.');
      } else {
        setFaceError(msg);
        setLivenessPassed(false);
        setLivenessFrames([]);
        setLivenessResetKey((k) => k + 1);
        try {
          await refreshChallenge();
        } catch (refreshErr) {
          if (refreshErr?.status === 401) {
            setPending2FA(null);
            setErrorMessage('Verification session expired. Please sign in again.');
          }
        }
      }
    } finally {
      submittingRef.current = false;
      setFaceLoading(false);
    }
  };

  const handleChallengeSuccess = async ({ frames }) => {
    let validFrames = frames || [];
    if (validFrames.length < 2) {
      const snap = webcamRef.current?.captureSnapshot();
      if (snap) {
        validFrames = [...validFrames, snap];
      }
    }
    setLivenessFrames(validFrames);
    setLivenessPassed(true);

    if (validFrames.length >= 2) {
      await executeFaceVerification(validFrames);
    }
  };

  const handleFaceCapture = async (finalFrameBase64) => {
    const sequenceFrames =
      livenessFrames.length >= 2
        ? [livenessFrames[0], livenessFrames[1], finalFrameBase64]
        : livenessFrames.length > 0
          ? [...livenessFrames, finalFrameBase64]
          : [finalFrameBase64];

    await executeFaceVerification(sequenceFrames);
  };

  const handleSkipFace = async () => {
    setFaceError('');
    setFaceLoading(true);
    try {
      const res = await completeFaceLogin(null, true);
      showToast(`Welcome back, ${res.user.name}!`);
      navigate(getHomeRouteForRoles(res.user?.roles), { replace: true });
    } catch (err) {
      setFaceError(err.message || 'Failed to skip face scan');
    } finally {
      setFaceLoading(false);
    }
  };

  const stepProgressWidth = forgotState.active
    ? forgotState.step === 'email'
      ? '33%'
      : forgotState.step === 'code'
        ? '66%'
        : '100%'
    : pending2FA
      ? '100%'
      : '50%';

  const activeStepTransitionKey = forgotState.active
    ? `forgot-${forgotState.step}`
    : pending2FA
      ? 'step-face'
      : 'step-credentials';

  const activeTip = t.tips?.[tipIndex % (t.tips?.length || 1)] || t.tips?.[0];

  return (
    <div className="login-page min-h-[100dvh] lg:h-[100dvh] w-full flex flex-col justify-between overflow-x-hidden overflow-y-auto lg:overflow-hidden relative select-none">
      {/* ======================================================================
          TOP BAR: HIGH-CONTRAST LANGUAGE SELECTOR & THEME TOGGLE
          ====================================================================== */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-5 py-[clamp(6px,1vh,12px)] flex items-center justify-end gap-2.5 z-20 flex-shrink-0">
        {/* Language Selector */}
        <div className="relative inline-flex items-center">
          <Globe
            className="w-3.5 h-3.5 absolute left-2.5 pointer-events-none"
            style={{ color: 'var(--brand-red)' }}
            aria-hidden="true"
          />
          <label htmlFor="loginLanguageSelect" className="sr-only">
            Select language
          </label>
          <select
            id="loginLanguageSelect"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            aria-label="Language selector"
            className="login-control text-[clamp(11.5px,1.25vh,12.5px)] font-bold pl-7 pr-6 py-[clamp(4px,0.7vh,6px)] rounded-full appearance-none cursor-pointer transition-colors"
          >
            <option value="en" className="bg-bg text-ink">
              English
            </option>
            <option value="hi" className="bg-bg text-ink">
              हिन्दी (Hindi)
            </option>
            <option value="te" className="bg-bg text-ink">
              తెలుగు (Telugu)
            </option>
          </select>
        </div>

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          aria-pressed={theme === 'light'}
          className="login-control text-[clamp(11.5px,1.25vh,12.5px)] font-bold px-3 py-[clamp(4px,0.7vh,6px)] rounded-full inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? (
            <>
              <Moon className="w-3.5 h-3.5" style={{ color: 'var(--login-status-dot)' }} />
              <span>Dark</span>
            </>
          ) : (
            <>
              <Sun className="w-3.5 h-3.5" style={{ color: 'var(--login-warn-ink)' }} />
              <span>Light</span>
            </>
          )}
        </button>
      </header>

      {/* ======================================================================
          MAIN 2-COLUMN SECTION (MOBILE: CARD FIRST, FEATURES BELOW)
          ====================================================================== */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-5 py-2 lg:py-0 flex items-start lg:items-center justify-center lg:min-h-0 lg:overflow-hidden">
        <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-[clamp(20px,3.5vw,48px)] items-center max-h-full">
          {/* ==================================================================
              OVERVIEW & FEATURE CARDS (MOBILE ORDER 2, DESKTOP ORDER 1)
              ================================================================== */}
          <section
            className="order-2 lg:order-1 flex flex-col self-start justify-start gap-[clamp(8px,1.4vh,15px)] py-1 min-w-0"
            aria-label="Technomold Overview"
          >
            {/* Technomold Animated Slide-Reveal Brand Logo */}
            <TechnomoldRevealLogo
              theme={theme}
              className="h-[clamp(66px,9.5vh,104px)] w-auto max-w-full"
            />

            {/* Headline, Subtitle & Stats Strip */}
            <div className="flex flex-col gap-[clamp(4px,0.75vh,8px)]">
              <h1 className="font-display font-extrabold text-[clamp(22px,3.2vh,34px)] login-ink leading-[1.12] tracking-tight">
                {t.heroHeadline} <br />
                <span className="login-highlight-text">{t.heroHeadlineHighlight}</span>
              </h1>
              <p className="text-[clamp(12px,1.45vh,13.5px)] login-desc font-medium leading-relaxed max-w-md">
                {t.heroSubtitle}
              </p>

              {/* Stats Strip */}
              <div
                className="login-stats-strip inline-flex items-center self-start px-3 py-1 rounded-full text-[clamp(11px,1.25vh,12px)] font-bold tracking-tight mt-0.5"
                aria-label="Platform highlights"
              >
                <span>{t.statsStrip}</span>
              </div>
            </div>

            {/* 3 Feature Cards (lift on hover) */}
            <div className="flex flex-col gap-[clamp(5px,0.85vh,8px)]" role="list">
              {/* Feature 1: Face Attendance */}
              <div
                role="listitem"
                className="login-feature-card flex items-center gap-3 rounded-xl px-3 py-[clamp(6px,0.9vh,9px)]"
              >
                <div
                  className="w-[clamp(28px,3.5vh,32px)] h-[clamp(28px,3.5vh,32px)] rounded-lg flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'rgba(230, 51, 41, 0.12)',
                    border: '1px solid rgba(230, 51, 41, 0.3)',
                    color: 'var(--brand-red)'
                  }}
                >
                  <Camera className="w-[clamp(15px,1.9vh,17px)] h-[clamp(15px,1.9vh,17px)]" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[clamp(11.5px,1.35vh,12.5px)] font-bold login-ink leading-tight">
                    {t.featFaceTitle}
                  </span>
                  <span className="text-[clamp(10.5px,1.2vh,11.5px)] login-desc leading-snug">
                    {t.featFaceDesc}
                  </span>
                </div>
              </div>

              {/* Feature 2: Leave & Approvals */}
              <div
                role="listitem"
                className="login-feature-card flex items-center gap-3 rounded-xl px-3 py-[clamp(6px,0.9vh,9px)]"
              >
                <div
                  className="w-[clamp(28px,3.5vh,32px)] h-[clamp(28px,3.5vh,32px)] rounded-lg flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'rgba(5, 46, 43, 0.12)',
                    border: '1px solid rgba(5, 46, 43, 0.28)',
                    color: 'var(--login-ink)'
                  }}
                >
                  <CalendarCheck className="w-[clamp(15px,1.9vh,17px)] h-[clamp(15px,1.9vh,17px)]" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[clamp(11.5px,1.35vh,12.5px)] font-bold login-ink leading-tight">
                    {t.featLeaveTitle}
                  </span>
                  <span className="text-[clamp(10.5px,1.2vh,11.5px)] login-desc leading-snug">
                    {t.featLeaveDesc}
                  </span>
                </div>
              </div>

              {/* Feature 3: Payslips */}
              <div
                role="listitem"
                className="login-feature-card flex items-center gap-3 rounded-xl px-3 py-[clamp(6px,0.9vh,9px)]"
              >
                <div
                  className="w-[clamp(28px,3.5vh,32px)] h-[clamp(28px,3.5vh,32px)] rounded-lg flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--login-status-bg)',
                    border: '1px solid var(--login-status-border)',
                    color: 'var(--login-status-ink)'
                  }}
                >
                  <FileText className="w-[clamp(15px,1.9vh,17px)] h-[clamp(15px,1.9vh,17px)]" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[clamp(11.5px,1.35vh,12.5px)] font-bold login-ink leading-tight">
                    {t.featPayTitle}
                  </span>
                  <span className="text-[clamp(10.5px,1.2vh,11.5px)] login-desc leading-snug">
                    {t.featPayDesc}
                  </span>
                </div>
              </div>
            </div>

            {/* Rotating Announcement / Security Tip Line */}
            <div
              className="login-tip-banner rounded-xl px-3 py-1.5 flex items-center gap-2 text-[clamp(10.5px,1.2vh,11.5px)] font-medium min-h-[30px]"
              aria-live="polite"
            >
              <Sparkles
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--brand-red)' }}
                aria-hidden="true"
              />
              <span key={tipIndex} className="login-tip-fade truncate">
                {activeTip}
              </span>
            </div>

            {/* Left Panel Footer */}
            <footer className="flex items-center gap-2 text-[clamp(10.5px,1.2vh,11.5px)] login-desc font-medium flex-wrap pb-2 lg:pb-0">
              <span>&copy; 2026 Technomold IT Solutions Pvt Ltd</span>
              <span aria-hidden="true">&middot;</span>
              <a
                href="#privacy"
                onClick={(e) => {
                  e.preventDefault();
                  alert('Biometric vector templates are SHA-256 encrypted.');
                }}
                className="login-link font-semibold underline-offset-2 hover:underline rounded px-0.5"
              >
                Privacy Policy
              </a>
              <span aria-hidden="true">&middot;</span>
              <a
                href="#terms"
                onClick={(e) => {
                  e.preventDefault();
                  alert('Authorized company personnel and contractors only.');
                }}
                className="login-link font-semibold underline-offset-2 hover:underline rounded px-0.5"
              >
                Terms
              </a>
            </footer>
          </section>

          {/* ==================================================================
              SIGN-IN CARD (MOBILE ORDER 1, DESKTOP ORDER 2)
              ================================================================== */}
          <section className="order-1 lg:order-2 w-full max-w-[440px] mx-auto" aria-label="Sign-in card">
            <div
              className={`login-card rounded-2xl relative overflow-hidden flex flex-col ${
                pending2FA
                  ? 'p-3 sm:p-4 gap-2 lg:max-h-[calc(100dvh-75px)] justify-between'
                  : 'p-[clamp(14px,2.1vh,22px)_clamp(16px,2.2vw,24px)] gap-[clamp(8px,1.35vh,13px)]'
              }`}
            >
              <div className="login-card-top-bar absolute top-0 left-0 right-0 h-[3px]" />

              {/* Animated Step Progression Indicator & Back Action */}
              {forgotState.active ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="login-step-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[clamp(10px,1.2vh,11px)] font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="login-step-badge w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold text-white"
                          style={{
                            backgroundColor:
                              forgotState.step === 'email' ? 'var(--brand-red)' : 'var(--brand-teal)'
                          }}
                        >
                          1
                        </span>
                        <span className={forgotState.step === 'email' ? 'login-ink font-bold' : ''}>
                          Email
                        </span>
                      </span>
                      <span aria-hidden="true" className="opacity-60 text-[9px]">
                        &rarr;
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="login-step-badge w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold"
                          style={{
                            backgroundColor:
                              forgotState.step === 'code'
                                ? 'var(--brand-red)'
                                : forgotState.step === 'password'
                                  ? 'var(--brand-teal)'
                                  : 'var(--login-step-inactive-pill)',
                            color:
                              forgotState.step === 'code' || forgotState.step === 'password'
                                ? '#ffffff'
                                : 'var(--login-ink)'
                          }}
                        >
                          2
                        </span>
                        <span className={forgotState.step === 'code' ? 'login-ink font-bold' : ''}>
                          Verify
                        </span>
                      </span>
                      <span aria-hidden="true" className="opacity-60 text-[9px]">
                        &rarr;
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="login-step-badge w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold"
                          style={{
                            backgroundColor:
                              forgotState.step === 'password'
                                ? 'var(--brand-red)'
                                : 'var(--login-step-inactive-pill)',
                            color: forgotState.step === 'password' ? '#ffffff' : 'var(--login-ink)'
                          }}
                        >
                          3
                        </span>
                        <span className={forgotState.step === 'password' ? 'login-ink font-bold' : ''}>
                          Password
                        </span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setForgotState((prev) => ({ ...prev, active: false }))}
                      className="inline-flex items-center gap-1 text-[11.5px] font-bold login-link hover:underline cursor-pointer rounded px-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to Sign In</span>
                    </button>
                  </div>
                  <div className="login-step-track w-full h-1 rounded-full overflow-hidden">
                    <div
                      className="login-step-bar-fill h-full rounded-full"
                      style={{ width: stepProgressWidth }}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="login-step-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[clamp(10px,1.2vh,11px)] font-semibold"
                      aria-label="Login step progress"
                    >
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="login-step-badge w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold text-white"
                          style={{
                            backgroundColor: !pending2FA ? 'var(--brand-red)' : 'var(--brand-teal)'
                          }}
                        >
                          {pending2FA ? '✓' : '1'}
                        </span>
                        <span className={!pending2FA ? 'login-ink font-bold' : ''}>{t.step1}</span>
                      </span>
                      <span aria-hidden="true" className="opacity-60 text-[9px]">
                        &rarr;
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="login-step-badge w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold"
                          style={{
                            backgroundColor: pending2FA
                              ? 'var(--brand-red)'
                              : 'var(--login-step-inactive-pill)',
                            color: pending2FA ? '#ffffff' : 'var(--login-ink)'
                          }}
                        >
                          2
                        </span>
                        <span className={pending2FA ? 'login-ink font-bold' : ''}>{t.step2}</span>
                      </span>
                    </div>

                    {pending2FA && (
                      <button
                        type="button"
                        onClick={() => {
                          setPending2FA(null);
                          setFaceError('');
                        }}
                        className="inline-flex items-center gap-1 text-[11.5px] font-bold login-link hover:underline cursor-pointer rounded px-1"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>
                    )}
                  </div>
                  <div className="login-step-track w-full h-1 rounded-full overflow-hidden">
                    <div
                      className="login-step-bar-fill h-full rounded-full"
                      style={{ width: stepProgressWidth }}
                    />
                  </div>
                </div>
              )}

              {/* Card Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <h2 className="font-display font-extrabold text-[clamp(16px,2.1vh,20px)] login-ink tracking-tight">
                    {forgotState.active
                      ? forgotState.step === 'email'
                        ? 'Forgot Password'
                        : forgotState.step === 'code'
                          ? 'Enter Verification Code'
                          : 'Set New Password'
                      : pending2FA
                        ? 'Step 2: Face Verification'
                        : t.cardTitle}
                  </h2>
                  <p className="text-[clamp(11px,1.25vh,12px)] login-desc font-medium leading-tight">
                    {forgotState.active
                      ? forgotState.step === 'email'
                        ? 'Enter your registered work email to receive a 6-digit verification code.'
                        : forgotState.step === 'code'
                          ? `We sent a 6-digit verification code to ${forgotState.email}`
                          : 'Enter your new password below and confirm it.'
                      : pending2FA
                        ? `Identity verification for ${pending2FA.employee.name}`
                        : t.cardSubtitle}
                  </p>
                </div>
                {pending2FA && (
                  <span className="login-status-pill hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0">
                    <span className="login-status-dot w-1.5 h-1.5 rounded-full" />
                    Live Active
                  </span>
                )}
              </div>

              {/* Accessible Error Alert Banner */}
              <div aria-live="assertive" id="login-form-error">
                {(forgotState.active ? forgotState.error : errorMessage) && (
                  <div
                    key={`banner-${shakeKey}`}
                    role="alert"
                    className="login-alert-bad login-error-shake p-2.5 rounded-lg text-[11.5px] flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="flex-1 leading-snug">
                      <span className="font-bold block">
                        {forgotState.active ? 'Password recovery error' : 'Authentication error'}
                      </span>
                      <span>{forgotState.active ? forgotState.error : errorMessage}</span>
                      {!forgotState.active && errorMessage.toLowerCase().includes('locked') && (
                        <div className="mt-1.5 pt-1.5 border-t border-bad/20 flex items-center justify-between">
                          <span className="text-[10.5px] login-desc">Self-service:</span>
                          <button
                            type="button"
                            onClick={handleSelfUnlock}
                            disabled={unlockLoading}
                            className="login-submit-btn px-2.5 py-0.5 rounded text-[11px] font-bold cursor-pointer"
                          >
                            {unlockLoading ? 'Unlocking...' : 'Unlock Account'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* ==============================================================
                  ANIMATED STEP BODY (CREDENTIALS / FACE / FORGOT PASSWORD)
                  ============================================================== */}
              <div key={activeStepTransitionKey} className="login-step-enter flex flex-col">
                {forgotState.active ? (
                  /* FORGOT PASSWORD FLOW */
                  <div className="flex flex-col gap-[clamp(8px,1.4vh,12px)]">
                    {forgotState.step === 'email' && (
                      <form
                        onSubmit={handleForgotSendCode}
                        className="flex flex-col gap-[clamp(8px,1.3vh,12px)]"
                        noValidate
                      >
                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor="forgotEmail"
                            className="text-[clamp(11px,1.25vh,12px)] font-bold login-ink"
                          >
                            {t.labelEmail}
                          </label>
                          <div className="relative flex items-center">
                            <Mail
                              className="w-4 h-4 login-desc absolute left-2.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              type="text"
                              id="forgotEmail"
                              required
                              autoFocus
                              value={forgotState.email}
                              onChange={(e) =>
                                setForgotState((prev) => ({
                                  ...prev,
                                  email: e.target.value,
                                  error: ''
                                }))
                              }
                              placeholder={t.placeholderEmail}
                              className="login-input w-full rounded-md text-[clamp(12px,1.35vh,13px)] pl-8 pr-3 py-[clamp(7px,0.95vh,9px)] transition-colors"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={forgotState.loading}
                          className="login-submit-btn w-full font-bold text-[clamp(12px,1.4vh,13.5px)] py-[clamp(8px,1.05vh,10px)] px-4 rounded-md flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {forgotState.loading && (
                            <RefreshCw className="w-3.5 h-3.5 login-spinner" aria-hidden="true" />
                          )}
                          <span>
                            {forgotState.loading ? 'Sending code...' : 'Send Verification Code'}
                          </span>
                        </button>

                        <div className="flex items-center justify-center">
                          <button
                            type="button"
                            onClick={() => setForgotState((prev) => ({ ...prev, active: false }))}
                            className="text-[clamp(11px,1.2vh,12px)] font-semibold login-desc hover:underline cursor-pointer rounded px-1"
                          >
                            Cancel and return to sign in
                          </button>
                        </div>
                      </form>
                    )}

                    {forgotState.step === 'code' && (
                      <form
                        onSubmit={handleForgotVerifyCode}
                        className="flex flex-col gap-[clamp(8px,1.3vh,12px)]"
                        noValidate
                      >
                        {forgotState.demoOtp && (
                          <div className="login-tip-banner flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-medium">
                            <span>
                              Demo verification code:{' '}
                              <strong className="font-mono login-ink">{forgotState.demoOtp}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setForgotState((prev) => ({
                                  ...prev,
                                  otpCode: forgotState.demoOtp,
                                  error: ''
                                }))
                              }
                              className="font-bold underline login-link cursor-pointer rounded px-1"
                            >
                              Auto-fill
                            </button>
                          </div>
                        )}

                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor="forgotOtp"
                            className="text-[clamp(11px,1.25vh,12px)] font-bold login-ink"
                          >
                            6-Digit Verification Code
                          </label>
                          <input
                            type="text"
                            id="forgotOtp"
                            required
                            autoFocus
                            maxLength={6}
                            inputMode="numeric"
                            value={forgotState.otpCode}
                            onChange={(e) =>
                              setForgotState((prev) => ({
                                ...prev,
                                otpCode: e.target.value.replace(/\D/g, ''),
                                error: ''
                              }))
                            }
                            placeholder="000000"
                            className="login-input w-full text-center tracking-[0.45em] font-mono text-[clamp(16px,2vh,20px)] font-bold rounded-md py-[clamp(7px,1vh,9.5px)] transition-colors"
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px] login-desc">
                          <button
                            type="button"
                            onClick={() =>
                              setForgotState((prev) => ({ ...prev, step: 'email', error: '' }))
                            }
                            className="login-link font-semibold hover:underline cursor-pointer rounded px-0.5"
                          >
                            Change email
                          </button>
                          {forgotState.timer > 0 ? (
                            <span className="font-medium">Resend in {forgotState.timer}s</span>
                          ) : (
                            <button
                              type="button"
                              onClick={handleForgotSendCode}
                              disabled={forgotState.loading}
                              className="login-link font-bold hover:underline cursor-pointer rounded px-0.5"
                            >
                              Resend Code
                            </button>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={forgotState.loading || forgotState.otpCode.length !== 6}
                          className="login-submit-btn w-full font-bold text-[clamp(12px,1.4vh,13.5px)] py-[clamp(8px,1.05vh,10px)] px-4 rounded-md flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {forgotState.loading && (
                            <RefreshCw className="w-3.5 h-3.5 login-spinner" aria-hidden="true" />
                          )}
                          <span>{forgotState.loading ? 'Verifying code...' : 'Verify Code'}</span>
                        </button>
                      </form>
                    )}

                    {forgotState.step === 'password' && (
                      <form
                        onSubmit={handleForgotResetPassword}
                        className="flex flex-col gap-[clamp(6px,1.2vh,10px)]"
                        noValidate
                      >
                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor="newPassword"
                            className="text-[clamp(11px,1.25vh,12px)] font-bold login-ink"
                          >
                            New Password
                          </label>
                          <div className="relative flex items-center">
                            <Lock
                              className="w-4 h-4 login-desc absolute left-2.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              type={forgotState.showNewPassword ? 'text' : 'password'}
                              id="newPassword"
                              required
                              autoFocus
                              value={forgotState.newPassword}
                              onChange={(e) =>
                                setForgotState((prev) => ({
                                  ...prev,
                                  newPassword: e.target.value,
                                  error: ''
                                }))
                              }
                              placeholder="Enter new password"
                              className="login-input w-full rounded-md text-[clamp(12px,1.35vh,13px)] pl-8 pr-9 py-[clamp(7px,0.95vh,9px)] transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setForgotState((prev) => ({
                                  ...prev,
                                  showNewPassword: !prev.showNewPassword
                                }))
                              }
                              aria-label={
                                forgotState.showNewPassword ? 'Hide new password' : 'Show new password'
                              }
                              className="absolute right-2 login-desc hover:login-ink p-1 rounded cursor-pointer"
                            >
                              {forgotState.showNewPassword ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                          <div className="text-[10px] login-desc">
                            Min 8 characters, include at least 1 number and 1 special symbol
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor="confirmPassword"
                            className="text-[clamp(11px,1.25vh,12px)] font-bold login-ink"
                          >
                            Confirm New Password
                          </label>
                          <div className="relative flex items-center">
                            <Lock
                              className="w-4 h-4 login-desc absolute left-2.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              type={forgotState.showConfirmPassword ? 'text' : 'password'}
                              id="confirmPassword"
                              required
                              value={forgotState.confirmPassword}
                              onChange={(e) =>
                                setForgotState((prev) => ({
                                  ...prev,
                                  confirmPassword: e.target.value,
                                  error: ''
                                }))
                              }
                              placeholder="Confirm new password"
                              className="login-input w-full rounded-md text-[clamp(12px,1.35vh,13px)] pl-8 pr-9 py-[clamp(7px,0.95vh,9px)] transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setForgotState((prev) => ({
                                  ...prev,
                                  showConfirmPassword: !prev.showConfirmPassword
                                }))
                              }
                              aria-label={
                                forgotState.showConfirmPassword
                                  ? 'Hide confirm password'
                                  : 'Show confirm password'
                              }
                              className="absolute right-2 login-desc p-1 rounded cursor-pointer"
                            >
                              {forgotState.showConfirmPassword ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                          {forgotState.confirmPassword && (
                            <div
                              className="text-[10.5px] font-semibold flex items-center gap-1"
                              style={{
                                color:
                                  forgotState.newPassword === forgotState.confirmPassword
                                    ? 'var(--login-good-ink)'
                                    : 'var(--login-bad-ink)'
                              }}
                            >
                              {forgotState.newPassword === forgotState.confirmPassword ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Passwords match</span>
                                </>
                              ) : (
                                <>
                                  <AlertCircle className="w-3 h-3" />
                                  <span>Passwords do not match</span>
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={forgotState.loading}
                          className="login-submit-btn w-full font-bold text-[clamp(12px,1.4vh,13.5px)] py-[clamp(8px,1.05vh,10px)] px-4 rounded-md flex items-center justify-center gap-2 cursor-pointer mt-1"
                        >
                          {forgotState.loading && (
                            <RefreshCw className="w-3.5 h-3.5 login-spinner" aria-hidden="true" />
                          )}
                          <span>
                            {forgotState.loading
                              ? 'Updating password...'
                              : 'Update Password & Sign In'}
                          </span>
                        </button>
                      </form>
                    )}
                  </div>
                ) : !pending2FA ? (
                  /* STEP 1: CREDENTIALS FORM */
                  <form
                    onSubmit={handleSubmit}
                    className="flex flex-col gap-[clamp(7px,1.25vh,12px)]"
                    noValidate
                  >
                    {/* Employee ID or Work Email */}
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="workEmail"
                        className="text-[clamp(11px,1.25vh,12px)] font-bold login-ink"
                      >
                        {t.labelEmail}
                      </label>
                      <div
                        key={fieldErrors.identifier ? `id-wrap-${shakeKey}` : 'id-wrap'}
                        className={`relative flex items-center ${
                          fieldErrors.identifier ? 'login-error-shake' : ''
                        }`}
                      >
                        <User
                          className="w-4 h-4 login-desc absolute left-2.5 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          ref={emailInputRef}
                          type="text"
                          id="workEmail"
                          name="identifier"
                          required
                          autoComplete="username"
                          value={identifier}
                          onChange={(e) => {
                            setIdentifier(e.target.value);
                            if (fieldErrors.identifier) {
                              setFieldErrors((prev) => ({ ...prev, identifier: '' }));
                            }
                            if (errorMessage) setErrorMessage('');
                          }}
                          placeholder={t.placeholderEmail}
                          aria-invalid={Boolean(fieldErrors.identifier)}
                          aria-describedby={
                            fieldErrors.identifier ? 'identifier-error identifier-hint' : 'identifier-hint'
                          }
                          className="login-input w-full rounded-md text-[clamp(12px,1.35vh,13px)] pl-8 pr-3 py-[clamp(7px,0.95vh,9px)] transition-colors"
                        />
                      </div>
                      <p id="identifier-hint" className="text-[10.5px] login-desc leading-tight">
                        {t.hintEmail}
                      </p>
                      <div aria-live="polite">
                        {fieldErrors.identifier && (
                          <p
                            key={`id-err-${shakeKey}`}
                            id="identifier-error"
                            role="alert"
                            className="login-error-shake text-[11px] font-semibold flex items-center gap-1 mt-0.5"
                            style={{ color: 'var(--login-bad-ink)' }}
                          >
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{fieldErrors.identifier}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Password with Eye Toggle, Caps Lock & Inline Validation */}
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="workPassword"
                        className="text-[clamp(11px,1.25vh,12px)] font-bold login-ink"
                      >
                        {t.labelPassword}
                      </label>
                      <div
                        key={fieldErrors.password ? `pwd-wrap-${shakeKey}` : 'pwd-wrap'}
                        className={`relative flex items-center ${
                          fieldErrors.password ? 'login-error-shake' : ''
                        }`}
                      >
                        <Lock
                          className="w-4 h-4 login-desc absolute left-2.5 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          ref={passwordInputRef}
                          type={showPassword ? 'text' : 'password'}
                          id="workPassword"
                          name="password"
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (fieldErrors.password) {
                              setFieldErrors((prev) => ({ ...prev, password: '' }));
                            }
                            if (errorMessage) setErrorMessage('');
                          }}
                          onKeyDown={handleKeyActivity}
                          onKeyUp={handleKeyActivity}
                          onFocus={(e) => {
                            setShowPwdHint(true);
                            handleKeyActivity(e);
                          }}
                          onBlur={() => setShowPwdHint(false)}
                          placeholder={t.placeholderPassword}
                          aria-invalid={Boolean(fieldErrors.password)}
                          aria-describedby={
                            [
                              fieldErrors.password ? 'password-error' : '',
                              capsLockOn ? 'capslock-warning' : '',
                              showPwdHint ? 'password-hint' : ''
                            ]
                              .filter(Boolean)
                              .join(' ') || undefined
                          }
                          className="login-input w-full rounded-md text-[clamp(12px,1.35vh,13px)] pl-8 pr-9 py-[clamp(7px,0.95vh,9px)] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-2 login-desc p-1 rounded cursor-pointer"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          aria-pressed={showPassword}
                        >
                          {showPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div aria-live="polite">
                        {fieldErrors.password && (
                          <p
                            key={`pwd-err-${shakeKey}`}
                            id="password-error"
                            role="alert"
                            className="login-error-shake text-[11px] font-semibold flex items-center gap-1 mt-0.5"
                            style={{ color: 'var(--login-bad-ink)' }}
                          >
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{fieldErrors.password}</span>
                          </p>
                        )}
                      </div>

                      {/* Caps Lock Warning */}
                      <div aria-live="polite">
                        {capsLockOn && (
                          <div
                            id="capslock-warning"
                            role="status"
                            className="login-caps-badge inline-flex items-center gap-1.5 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full self-start mt-0.5"
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>Caps Lock is ON</span>
                          </div>
                        )}
                      </div>

                      {/* Password Hint on Focus */}
                      {showPwdHint && (
                        <div id="password-hint" className="text-[10.5px] login-desc leading-tight">
                          Minimum 8 characters, include a number and a symbol
                        </div>
                      )}
                    </div>

                    {/* Remember Device & Forgot Password */}
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <label
                        htmlFor="rememberDevice"
                        className="inline-flex items-start gap-2 cursor-pointer text-[clamp(11px,1.2vh,12px)] select-none"
                      >
                        <input
                          id="rememberDevice"
                          type="checkbox"
                          checked={rememberDevice}
                          onChange={(e) => setRememberDevice(e.target.checked)}
                          className="mt-0.5 rounded cursor-pointer accent-[#e63329]"
                        />
                        <div className="flex flex-col leading-tight">
                          <span className="font-bold login-ink">{t.rememberTitle}</span>
                          <span className="text-[10px] login-desc">{t.rememberSub}</span>
                        </div>
                      </label>

                      <a
                        href="#forgot"
                        onClick={(e) => {
                          e.preventDefault();
                          setErrorMessage('');
                          setFieldErrors({ identifier: '', password: '' });
                          setForgotState({
                            active: true,
                            step: 'email',
                            email: identifier.trim(),
                            otpSessionId: '',
                            otpCode: '',
                            demoOtp: '',
                            resetToken: '',
                            newPassword: '',
                            confirmPassword: '',
                            showNewPassword: false,
                            showConfirmPassword: false,
                            loading: false,
                            error: '',
                            timer: 0
                          });
                        }}
                        className="login-link text-[clamp(11px,1.2vh,12px)] font-bold hover:underline whitespace-nowrap cursor-pointer rounded px-0.5"
                      >
                        {t.forgotPassword}
                      </a>
                    </div>

                    {/* Dark Teal Sign-In Button */}
                    <button
                      type="submit"
                      disabled={loading}
                      aria-busy={loading}
                      className="login-submit-btn w-full font-bold text-[clamp(12.5px,1.45vh,14px)] py-[clamp(8px,1.15vh,11px)] px-4 rounded-lg flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {loading && (
                        <RefreshCw className="w-4 h-4 login-spinner shrink-0" aria-hidden="true" />
                      )}
                      <span>{loading ? 'Verifying...' : t.btnSubmit}</span>
                    </button>

                    {/* Security Badge Near Button */}
                    <div className="login-security-badge rounded-lg px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-[clamp(10.5px,1.15vh,11.5px)] font-semibold text-center">
                      <ShieldCheck
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: 'var(--login-good-ink)' }}
                        aria-hidden="true"
                      />
                      <span>{t.securityBadge}</span>
                    </div>

                    {/* Camera Notice Under Button */}
                    <div className="flex items-center justify-center gap-1.5 text-[clamp(10px,1.15vh,11px)] login-desc text-center">
                      <Camera
                        className="w-3 h-3 shrink-0"
                        style={{ color: 'var(--brand-red)' }}
                        aria-hidden="true"
                      />
                      <span>{t.cameraNotice}</span>
                    </div>
                  </form>
                ) : (
                  /* STEP 2: 2FA LIVE FACE VERIFICATION */
                  <div className="flex flex-col gap-2">
                    {typeof attemptsRemaining === 'number' && attemptsRemaining <= 3 && (
                      <div className="login-caps-badge p-2 rounded-md text-[11px] font-semibold flex items-center justify-between">
                        <span>Biometric Attempts Left:</span>
                        <span className="px-2 py-0.5 rounded font-bold">{attemptsRemaining}</span>
                      </div>
                    )}

                    <div aria-live="polite" id="face-error">
                      {faceError && (
                        <div
                          role="alert"
                          className="login-alert-bad login-error-shake p-2 rounded-lg text-[11px] flex items-center gap-2"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{faceError}</span>
                        </div>
                      )}
                    </div>

                    {isLocked ? (
                      <div className="login-alert-bad p-3 rounded-xl text-center space-y-1.5">
                        <AlertCircle className="w-7 h-7 mx-auto" aria-hidden="true" />
                        <div className="text-xs font-bold">Account Locked</div>
                        <p className="text-[11px] login-desc">
                          Failed maximum biometric attempts. HR notified.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        <LivenessChallenge
                          challengeType={pending2FA.challengeType}
                          challengeExpiresAt={pending2FA.challengeExpiresAt}
                          liveDetection={liveDetection}
                          captureSnapshot={() => webcamRef.current?.captureSnapshot()}
                          onChallengeSuccess={handleChallengeSuccess}
                          onRefreshChallenge={handleRefreshChallenge}
                          resetKey={livenessResetKey}
                        />

                        <div className="relative">
                          {faceLoading && (
                            <div
                              className="absolute inset-0 z-30 backdrop-blur-sm rounded-xl flex flex-col items-center justify-center gap-2"
                              style={{
                                background: 'var(--login-overlay-bg)',
                                color: 'var(--login-ink)'
                              }}
                            >
                              <RefreshCw
                                className="w-7 h-7 login-spinner"
                                style={{ color: 'var(--brand-red)' }}
                                aria-hidden="true"
                              />
                              <span className="text-xs font-bold">
                                Verifying Anti-Spoof & 1:1 Face Match...
                              </span>
                            </div>
                          )}
                          <WebcamCapture
                            ref={webcamRef}
                            compact={true}
                            onCapture={handleFaceCapture}
                            onDetectionUpdate={setLiveDetection}
                            requireLiveness={true}
                            livenessPassed={livenessPassed}
                            captureLabel="Verify Face & Complete Sign-in"
                            guideText="Center your face inside the circle"
                          />
                        </div>

                        {pending2FA.employee.facePolicy === 'OPTIONAL' && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={handleSkipFace}
                              disabled={faceLoading}
                              className="login-control text-[11px] font-bold py-1.5 px-3 rounded transition-colors cursor-pointer"
                            >
                              Skip Face Scan
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* ======================================================================
          FOOTER BAR: HIGH-CONTRAST OPERATIONAL STATUS & SUPPORT
          ====================================================================== */}
      <footer className="login-footer w-full max-w-6xl mx-auto px-4 sm:px-5 py-[clamp(6px,0.9vh,10px)] flex items-center justify-between text-[clamp(10.5px,1.2vh,12px)] font-medium flex-shrink-0 z-10 flex-wrap gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="login-status-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold">
            <span className="login-status-dot w-1.5 h-1.5 rounded-full" aria-hidden="true" />
            <span>{t.statusOperational}</span>
          </div>
          <span className="login-desc">Technomold Face Attendance &middot; v2.6.4</span>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="mailto:support@technomold.in"
            className="inline-flex items-center gap-1.5 login-ink font-semibold hover:underline rounded px-1"
          >
            <HelpCircle className="w-3.5 h-3.5" style={{ color: 'var(--brand-red)' }} aria-hidden="true" />
            <span>{t.helpSupport}</span>
          </a>
        </div>
      </footer>
    </div>
  );
}

export default Login;
