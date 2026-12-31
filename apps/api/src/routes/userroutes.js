import express from "express";
import { changePasswordWithTemporary, createUser, deleteMyAccount, deleteUser, forgotPassword, getAllUsers, getMyPreferences, getUserById, getUserDetails, loginUser, resendStaffCredentials, resetPassword, sendPhoneLoginOtp, signOutEverywhere, toggleUserActive, updateMyFcmToken, updateMyPreferences, updateUser, verifyPhoneLoginOtp } from "../controllers/user.js";
import { signupCustomerAccount, sendCustomerSignupPhoneOtp, verifyCustomerSignupPhoneOtp, verifyStoreReferencePublic } from "../controllers/customerProfile.js";
import {
    sendShopOwnerSignupEmailOtp,
    verifyShopOwnerSignupEmailOtp,
    sendCustomerChangeEmailOtp,
    verifyCustomerChangeEmailOtp,
} from "../controllers/emailVerification.js";
import { sendChangePhoneOtp, verifyChangePhoneOtp, sendStaffChangePhoneOtp, verifyStaffChangePhoneOtp } from "../controllers/changePhone.js";
import { listMySessions, revokeMyOtherSessions, revokeMySession } from "../controllers/userSession.js";
import { sendStepUpCode, verifyStepUpCode } from "../controllers/stepUp.js";
import { removeMyProfileImage, setMyProfileImage, uploadProfileImage } from "../controllers/userProfileImage.js";
import { disableMfa, enableMfa, getMfaStatus, resetStaffMfa, startMfaSetup, verifyMfaLogin } from "../controllers/mfa.js";
import auth from "../middleware/auth.js";
import requireActiveSubscription from "../middleware/requireActiveSubscription.js";
import requireFeature from "../middleware/requireFeature.js";
import { requirePermission, requireAnyPermission } from "../middleware/requirePermission.js";
import { otpSendLimit, credentialCheckLimit, publicFormLimit, uploadLimit } from "../middleware/rateLimit.js";
import { blockDemoSensitive, blockDemoForgotPassword } from "../middleware/blockDemoSensitive.js";

const router = express.Router();

// Public auth routes first so they are never captured by `/:id` (e.g. GET /users/login).
router.post('/login', credentialCheckLimit, loginUser);
router.post('/login/mfa', credentialCheckLimit, verifyMfaLogin);
router.post('/phone-login/send-otp', otpSendLimit, sendPhoneLoginOtp);
router.post('/phone-login/verify', credentialCheckLimit, verifyPhoneLoginOtp);
router.post('/forgot-password', otpSendLimit, blockDemoForgotPassword, forgotPassword);
router.post('/customer-signup/verify-reference', publicFormLimit, verifyStoreReferencePublic);
router.post('/customer-signup/send-otp', otpSendLimit, sendCustomerSignupPhoneOtp);
router.post('/customer-signup/verify-otp', credentialCheckLimit, verifyCustomerSignupPhoneOtp);
router.post('/customer-signup', publicFormLimit, signupCustomerAccount);
router.post('/shop-owner-signup/send-email-otp', otpSendLimit, sendShopOwnerSignupEmailOtp);
router.post('/shop-owner-signup/verify-email-otp', credentialCheckLimit, verifyShopOwnerSignupEmailOtp);

router.post('/', auth, requireActiveSubscription, requireFeature('users.create'), requirePermission('users.create'), blockDemoSensitive, createUser);
router.get('/', auth, requireActiveSubscription, requireAnyPermission('users.view', 'users.create', 'users.update'), getAllUsers);
/** Allow inactive subscriptions so clients can show profile/billing renewal (session + RTK still gate the rest of the app). */
router.get('/me', auth, getUserById);
router.post('/me/profile-image', auth, requireActiveSubscription, uploadLimit, blockDemoSensitive, uploadProfileImage.single("image"), setMyProfileImage);
router.delete('/me/profile-image', auth, requireActiveSubscription, blockDemoSensitive, removeMyProfileImage);
router.get('/me/preferences', auth, requireActiveSubscription, getMyPreferences);
router.put('/me/preferences', auth, requireActiveSubscription, updateMyPreferences);
/** Device push token — no subscription gate so renewal alerts can still target the device. */
router.put('/me/fcm-token', auth, updateMyFcmToken);
/** Own account deletion. No subscription or staff permission, so a lapsed plan cannot trap the user. */
router.post('/me/delete', auth, blockDemoSensitive, deleteMyAccount);
router.post('/me/sign-out-everywhere', auth, signOutEverywhere);
router.get('/me/sessions', auth, listMySessions);
router.get('/me/mfa', auth, getMfaStatus);
router.post('/me/mfa/setup', auth, credentialCheckLimit, blockDemoSensitive, startMfaSetup);
router.post('/me/mfa/enable', auth, credentialCheckLimit, blockDemoSensitive, enableMfa);
router.post('/me/mfa/disable', auth, credentialCheckLimit, blockDemoSensitive, disableMfa);
router.post('/me/sessions/revoke-others', auth, revokeMyOtherSessions);
router.delete('/me/sessions/:id', auth, revokeMySession);
/** Fresh code before withdrawals and payout changes (see requireStepUp). */
router.post('/me/step-up/send-otp', auth, otpSendLimit, blockDemoSensitive, sendStepUpCode);
router.post('/me/step-up/verify', auth, credentialCheckLimit, blockDemoSensitive, verifyStepUpCode);
/** Profile contact change — OTP to the new email/phone; no subscription gate. */
router.post('/me/change-email/send-otp', auth, otpSendLimit, blockDemoSensitive, sendCustomerChangeEmailOtp);
router.post('/me/change-email/verify', auth, credentialCheckLimit, blockDemoSensitive, verifyCustomerChangeEmailOtp);
router.post('/me/change-phone/send-otp', auth, otpSendLimit, blockDemoSensitive, sendChangePhoneOtp);
router.post('/me/change-phone/verify', auth, credentialCheckLimit, blockDemoSensitive, verifyChangePhoneOtp);
router.post('/:id/change-phone/send-otp', auth, requireActiveSubscription, otpSendLimit, blockDemoSensitive, sendStaffChangePhoneOtp);
router.post('/:id/change-phone/verify', auth, requireActiveSubscription, credentialCheckLimit, blockDemoSensitive, verifyStaffChangePhoneOtp);
router.put('/toggle-active', auth, requireActiveSubscription, requirePermission('users.toggle_active'), blockDemoSensitive, toggleUserActive);
router.post('/:id/resend-credentials', auth, requireActiveSubscription, requireAnyPermission('users.create', 'users.update'), blockDemoSensitive, resendStaffCredentials);
router.post('/:id/mfa/reset', auth, requireActiveSubscription, credentialCheckLimit, blockDemoSensitive, resetStaffMfa);
/** Own password, including the first-login change. A pending paid plan must not block this. */
router.post('/reset-password', auth, blockDemoSensitive, resetPassword);
router.post('/change-password', auth, blockDemoSensitive, changePasswordWithTemporary);
router.put('/:id/delete', auth, requireActiveSubscription, requirePermission('users.delete'), blockDemoSensitive, deleteUser);
router.put('/:id', auth, requireActiveSubscription, blockDemoSensitive, updateUser);
router.get('/:id', auth, requireActiveSubscription, requireAnyPermission('users.details.view', 'users.view'), getUserDetails);

export default router;