import mongoose from "mongoose";
import "dotenv/config";
import User from "./Models/User.js";
import connectDB from "./Config/db.js";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;

if (!email || !password?.trim()) {
  throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must not be empty");
}

try {
  await connectDB();

  if (await User.exists({ email })) {
    console.log("Account already exists. No changes made.");
  } else {
    await User.create({
      name: process.env.ADMIN_NAME || "Admin",
      email,
      password,
      isAdmin: true,
      isVerified: true,
    });
    console.log("Admin user created successfully!");
  }
} catch {
  console.error("Failed to create admin");
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
