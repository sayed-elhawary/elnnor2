import { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import api from "../api";

const AuthContext = createContext();
export const useAuth = () => useContext(AuthContext);

/* ============================================================
   🔑 مفاتيح التخزين في localStorage
   ============================================================ */
const REMEMBERED_USERNAME_KEY = "rememberedUsername"; // اسم المستخدم المحفوظ
const LAST_ACTIVITY_KEY = "lastActivityAt";           // وقت آخر نشاط

/* ============================================================
   ⏰ مدة الخمول: ساعة واحدة
   60 دقيقة × 60 ثانية × 1000 مللي ثانية = 3,600,000 ms
   ============================================================ */
const IDLE_TIMEOUT_MS = 60 * 60 * 1000;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  /* مرجع للمؤقت عشان نقدر نمسحه ونعيد ضبطه */
  const idleTimerRef = useRef(null);

  /* ============================================================
     🔄 استرجاع الجلسة عند أول تحميل
     - نبدأ loading=true لحد ما نتأكد من الـ token
     - بنتحقق من الـ token عن طريق /auth/me
       (لو الـ token expired أو غلط → نمسحه)
     - ✅ بنتحقق كمان لو مدة الخمول عدت والمستخدم مش موجود
     ============================================================ */
  useEffect(() => {
    const initAuth = async () => {
      const token = localStorage.getItem("token");
      const saved = localStorage.getItem("user");

      /* مفيش token → ما فيش جلسة */
      if (!token) {
        setLoading(false);
        return;
      }

      /* ✅ تحقق من انتهاء مدة الخمول حتى لو الصفحة كانت مقفولة */
      const lastActivity = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
      const now = Date.now();

      if (lastActivity && now - lastActivity > IDLE_TIMEOUT_MS) {
        /* انتهت المدة → امسح الجلسة (بدون مسح اليوزرنيم المحفوظ) */
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        localStorage.removeItem(LAST_ACTIVITY_KEY);
        setUser(null);
        setLoading(false);
        return;
      }

      /* استخدم بيانات المستخدم المحفوظة فورًا لتقليل الوميض */
      if (saved) {
        try {
          setUser(JSON.parse(saved));
        } catch {
          localStorage.removeItem("user");
        }
      }

      /* تحديث وقت النشاط الحالي */
      localStorage.setItem(LAST_ACTIVITY_KEY, String(now));

      /* تحقق من صلاحية الـ token */
      try {
        const { data } = await api.get("/auth/me", {
          headers: { Authorization: `Bearer ${token}` },
          /* لو الـ endpoint مش موجود، هيطلع 404 — نتعامل معاه */
        });
        const freshUser = data?.user || data;
        if (freshUser) {
          setUser(freshUser);
          localStorage.setItem("user", JSON.stringify(freshUser));
        }
      } catch (e) {
        /* 401 = token غير صالح → نمسح الجلسة */
        if (e.response?.status === 401) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          localStorage.removeItem(LAST_ACTIVITY_KEY);
          setUser(null);
        }
        /* باقي الأخطاء (شبكة، 404) — نسيب الجلسة كما هي */
      } finally {
        setLoading(false);
      }
    };

    initAuth();
  }, []);

  /* ============================================================
     🚪 تسجيل الخروج
     - بنمسح الـ token والـ user والـ lastActivity
     - ❌ مابنمسحش rememberedUsername عشان يفضل معبّي في صفحة Login
     ============================================================ */
  const logout = useCallback(() => {
    /* امسح المؤقت */
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }

    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem(LAST_ACTIVITY_KEY);
    setUser(null);
  }, []);

  /* ============================================================
     🔐 تسجيل الدخول
     - token, userData (زي ما كان)
     - ✅ rememberUsername: هل نحفظ اسم المستخدم؟ (افتراضيًا true)
     ============================================================ */
  const login = useCallback((token, userData, rememberUsername = true) => {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(userData));
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));

    /* ✅ حفظ اليوزرنيم */
    if (rememberUsername && userData?.username) {
      localStorage.setItem(REMEMBERED_USERNAME_KEY, userData.username);
    } else if (!rememberUsername) {
      localStorage.removeItem(REMEMBERED_USERNAME_KEY);
    }

    setUser(userData);
  }, []);

  /* ============================================================
     ⏰ مؤقت الخمول: يعيد الضبط مع أي نشاط، ويطلّع logout بعد ساعة
     ============================================================ */
  useEffect(() => {
    /* لو مفيش مستخدم مسجل → مفيش مؤقت */
    if (!user) {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return;
    }

    const resetIdleTimer = () => {
      /* سجل وقت النشاط الحالي */
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));

      /* امسح المؤقت القديم */
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }

      /* ابدأ مؤقت جديد */
      idleTimerRef.current = setTimeout(() => {
        /* ⏰ انتهت الساعة → خروج تلقائي */
        logout();
      }, IDLE_TIMEOUT_MS);
    };

    /* ابدأ المؤقت فورًا */
    resetIdleTimer();

    /* الأحداث اللي بتعتبر "نشاط" */
    const events = [
      "mousemove",
      "mousedown",
      "keydown",
      "touchstart",
      "scroll",
      "click",
      "visibilitychange",
    ];

    /* ⚡ throttle بسيط عشان ما نعيدش ضبط المؤقت مع كل حركة ماوس */
    let lastReset = 0;
    const THROTTLE_MS = 1000;

    const handleActivity = () => {
      const now = Date.now();
      if (now - lastReset < THROTTLE_MS) return;
      lastReset = now;
      resetIdleTimer();
    };

    events.forEach((evt) =>
      window.addEventListener(evt, handleActivity, { passive: true })
    );

    /* تنظيف */
    return () => {
      events.forEach((evt) => window.removeEventListener(evt, handleActivity));
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [user, logout]);

  /* ============================================================
     ✅ فحص الصلاحيات
     ============================================================ */
  const hasPermission = (perm) => {
    if (!user) return false;
    if (user.role === "admin") return true;
    if (user.permissions === "all") return true;
    return Array.isArray(user.permissions) && user.permissions.includes(perm);
  };

  const isAdmin = () => user?.role === "admin";

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        hasPermission,
        isAdmin,
        /* ✅ قيمة اليوزرنيم المحفوظ — تستخدمها صفحة Login */
        rememberedUsername: localStorage.getItem(REMEMBERED_USERNAME_KEY) || "",
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}