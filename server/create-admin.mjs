import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const rl = readline.createInterface({ input, output });

try {
  const username = (await rl.question("Admin username: ")).trim();
  const password = await rl.question("Admin password: ");

  if (!username || password.length < 6) {
    throw new Error("اسم المستخدم مطلوب وكلمة المرور 6 أحرف على الأقل");
  }

  const response = await fetch(
    "http://192.168.1.172:5000/api/auth/register",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    }
  );

  const result = await response.json();

  if (!response.ok) {
    console.error("❌ فشل إنشاء الحساب:", result.message);
    process.exitCode = 1;
  } else {
    console.log("✅ تم إنشاء حساب الأدمن بنجاح");
    console.log("Username:", result.username);
    console.log("Role:", result.role);
    console.log("ID:", result._id);
  }
} catch (error) {
  console.error("❌ خطأ:", error.message);
} finally {
  rl.close();
}