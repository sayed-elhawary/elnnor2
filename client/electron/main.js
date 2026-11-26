import { app, BrowserWindow, Menu, shell } from "electron";
import path from "path";
import { fileURLToPath } from "url";

// إصلاح مسار __dirname في ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow = null;

// 🆕 تحديد بيئة التشغيل (تطوير أم إنتاج)
const isDev = !app.isPackaged;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: "مؤسسة النور الخيرية",
    icon: path.join(__dirname, "..", "logo.png"),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      // ⚠️ تنبيه: تأكد أن ملف الـ preload اسمه preload.cjs
      // إذا كان اسمه preload.js، قم بتغيير الامتداد في السطر التالي
      preload: path.join(__dirname, "preload.cjs"), 
    },
  });

  // 🆕 تحميل الصفحة بناءً على البيئة
  if (isDev) {
    // في وضع التطوير
    const url = process.env.ELECTRON_URL || "http://localhost:5173";
    mainWindow.loadURL(url);
  } else {
    // في وضع الإنتاج: نستخدم loadFile لضمان قراءة المسار بشكل صحيح على Windows
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    mainWindow.maximize();
  });

  /* لو حصل خطأ تحميل */
  mainWindow.webContents.on("did-fail-load", (event, code, desc) => {
    // نتحقق مما إذا كان الخطأ حقيقياً وليس مجرد إلغاء تحميل
    if (code !== -3) { 
      mainWindow.loadURL(
        "data:text/html;charset=utf-8," +
          encodeURIComponent(`
            <html dir="rtl">
              <body style="font-family: sans-serif; text-align:center; padding:50px; background:#f9fafb;">
                <h1 style="color:#b91c1c;">⚠️ تعذّر تحميل التطبيق</h1>
                <p style="font-size:18px;">حدث خطأ أثناء محاولة فتح الملفات الداخلية.</p>
                <p style="color:#6b7280; margin-top:16px;">${desc || code}</p>
                <button onclick="location.reload()" style="padding:12px 24px; font-size:16px; margin-top:24px; cursor:pointer; background:#eab308; border:none; border-radius:8px; font-weight:bold;">
                  🔄 إعادة المحاولة
                </button>
              </body>
            </html>
          `)
      );
    }
  });

  /* فتح الروابط الخارجية في المتصفح */
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  Menu.setApplicationMenu(null);
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});