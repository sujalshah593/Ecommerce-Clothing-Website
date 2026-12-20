import axios from "axios";
import { MongoClient } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

async function run() {
  const api = axios.create({ baseURL: "http://localhost:5000/api", validateStatus: () => true });
  const email2 = `test2_${Date.now()}@example.com`;
  
  try {
    let r = await api.post("/auth/register", { name: "Test 2", email: email2, password: "OldPassword1!" });
    console.log("Register T2 (Old):", r.status);
    
    r = await api.post("/auth/register", { name: "Test 2 Updated", email: email2, password: "NewPassword1!" });
    console.log("Register T2 (New):", r.status);
    
    r = await api.post("/auth/login", { email: email2, password: "NewPassword1!" });
    console.log("Replacement password (should be 401):", r.status);
    r = await api.post("/auth/login", { email: email2, password: "OldPassword1!" });
    console.log("Original password (should be 403):", r.status);
    let userId2 = r.data.userId;
    
    // We can just use the DB to fetch OTP
    const mongoUrl = process.env.MONGO_URL || "mongodb://127.0.0.1:27017/test";
    const client = await MongoClient.connect(mongoUrl);
    const db = client.db("test");
    let u2 = await db.collection("users").findOne({ email: email2 });
    let otp2 = u2.otp; 
    
    r = await api.post("/auth/verify-otp", { userId: userId2, otp: otp2 });
    console.log("Verify T2:", r.status, r.data);
    
    r = await api.post("/auth/login", { email: email2, password: "OldPassword1!" });
    console.log("Login T2 final with original password:", r.status);
    
    await client.close();
  } catch (e) {
    console.error("Test request failed");
  }
}

run();
