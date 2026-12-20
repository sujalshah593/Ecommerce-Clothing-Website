import User from "../Models/User.js";
import generateToken from "../utils/generateToken.js";
import { emailQueue, enqueueEmail } from "../Queue/emailQueue.js";
import { issueOtp } from "../Services/otpEmailService.js";
import { passwordResetEmailTemplate, welcomeEmailTemplate } from "../utils/accountEmailTemplates.js";
import bcrypt from "bcryptjs";
import crypto from "crypto";

const getFrontendUrl = () => (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
const getPasswordResetUrl = () => (process.env.PASSWORD_RESET_URL || `${getFrontendUrl()}/login`).replace(/\/$/, "");

const otpUnavailable = res => res.status(503).json({
  message: "We couldn't queue your verification email. Please try again shortly.",
});

// REGISTER
export const registerUser = async (req, res) => {
  const { name, email, password } = req.body;

  if (typeof email !== "string") {
    return res.status(400).json({ message: "Invalid email format" });
  }

  const accepted = () => res.status(201).json({
    message: "Registration successful. Please login to continue."
  });
  // Registration never changes an existing account or its pending verification.
  if (await User.exists({ email })) return accepted();

  let user;
  try {
    user = await User.create({ name, email, password });
  } catch (error) {
    // Another registration may have won the unique email index race.
    if (error.code === 11000 && error.keyPattern?.email) return accepted();
    throw error;
  }

  await enqueueEmail("emailJob", {
    to: user.email,
    subject: "Welcome to Shreeji Cloth Store",
    html: welcomeEmailTemplate(user.name, `${getFrontendUrl()}/login`),
  });

  return accepted();
};

export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  if (typeof email !== "string") {
    return res.status(400).json({ message: "Invalid email format" });
  }

  const user = await User.findOne({ email });

  if (!user || user.googleId || !user.password ||
      typeof password !== "string" || !password || !(await user.matchPassword(password))) {
    return res.status(401).json({ message: "Invalid email or password" });
  }
  if (!user.isVerified) {
    if (!await issueOtp(user, emailQueue)) return otpUnavailable(res);

    return res.status(403).json({
      requiresOtp: true,
      userId: user._id,
      email: user.email,
      message: "Verification email queued"
    });
  }
  return res.json({
    _id: user._id,
    name: user.name,
    email: user.email,
    isAdmin: user.isAdmin,
    token: generateToken(user._id),
  });
};

export const verifyOtp = async (req, res) => {
  const { userId, otp} = req.body;

  if (typeof userId !== "string" || !/^[a-f\d]{24}$/i.test(userId) ||
      typeof otp !== "string" || !/^\d{6}$/.test(otp))
    return res.status(400).json({ message: "Invalid OTP"});
  const result = await User.updateOne(
    { _id: userId, otp, otpExpires: { $gt: new Date() }, isVerified: false },
    { $set: { isVerified: true }, $unset: { otp: 1, otpExpires: 1, otpIssuance: 1 } },
  );
  if (!result.matchedCount) return res.status(400).json({ message: "Invalid OTP" });
  
  res.json({message: "OTP verified"});
};

export const resendOtp = async (req, res) => {
  const { email } = req.body;

  if (typeof email !== "string") {
    return res.status(400).json({ message: "Invalid email format" });
  }

  const user = await User.findOne({ email });

  if (!user || user.isVerified) {
    return res.json({ message: "OTP resent" });
  }

  if (!await issueOtp(user, emailQueue)) return otpUnavailable(res);

  res.json({ message: "OTP resent" });
};



export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: "All fields are required" });
    }
    const userId = req.user._id;

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);

    if (!isMatch) {
      return res.status(401).json({ message: "Current password is incorrect" });
    }

    user.password = newPassword;

    await user.save();

    res.json({ message: "Password changed successfully" });
  } catch (error) {
    console.error("CHANGE PASSWORD ERROR");
    res.status(500).json({ message: "Server error" });
  }
};

export const forgotPassword = async (req, res) => {
  const { email } = req.body;
  const genericMessage = "If the account exists, a password reset instruction has been sent.";

  if (typeof email !== "string") {
    return res.status(400).json({ message: "Invalid email format" });
  }

  const user = await User.findOne({ email });
  if(!user) return res.json({ message: genericMessage });

  const resetToken = crypto.randomBytes(20).toString("hex");
  user.resetPasswordToken = crypto
    .createHash("sha256")
    .update(resetToken)
    .digest("hex");
    
  user.resetPasswordExpire = Date.now() + 60 * 60 * 1000; // 1 hour
  await user.save();
  const resetUrl = `${getPasswordResetUrl()}?resetToken=${encodeURIComponent(resetToken)}`;

  await enqueueEmail("emailJob", {
    to: user.email,
    subject: "Password Reset Request",
    html: passwordResetEmailTemplate(resetUrl),
  }); 
  res.json({ message: genericMessage });
}

export const resetPassowrd = async (req, res) => {
  const resetToken = crypto
    .createHash("sha256")
    .update(req.params.resetToken)
    .digest("hex");

  const user = await User.findOne({
    resetPasswordToken: resetToken,
    resetPasswordExpire: { $gt: Date.now() },
  })

  if(!user) return res.status(400).json({ message: "Invalid or expired token"});

user.password = req.body.password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  await user.save();
  res.json({ message: "Password reset successful" });
};

export const addAddress = async (req, res) => {
  const user = await User.findById(req.user._id);

  user.addresses.push(req.body);
  await user.save();

  res.json(user.addresses);
};

export const deleteAddress = async (req, res) => {
  const user = await User.findById(req.user._id);

  user.addresses = user.addresses.filter(
    (a) => a._id.toString() !== req.params.id
  );
  await user.save();
  res.json(user.addresses);
}
