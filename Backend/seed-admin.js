import "dotenv/config";
import mongoose from "mongoose";
import User from "./Models/User.js";
import connectDB from "./Config/db.js";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
const name = process.env.ADMIN_NAME || "Admin";

if (!email || !password?.trim()) {
  throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must not be empty");
}

try {
  await connectDB();

  let admin = await User.findOne({ email });

  if (!admin) {
    admin = new User({ email });
  }

  // Setting password before save lets the User model hash it via its pre-save hook.
  admin.name = name;
  admin.password = password;
  admin.isAdmin = true;
  admin.isVerified = true;
  admin.otp = undefined;
  admin.otpExpires = undefined;
  admin.resetPasswordToken = undefined;
  admin.resetPasswordExpire = undefined;

  await admin.save();

  console.log("Admin account ready");
} catch {
  console.error("Failed to seed admin");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
