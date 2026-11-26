import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

/* ============================================================
   كل الصلاحيات + مجموعاتها
   ============================================================ */
const PERMISSION_LABELS = {
  /* الحالات */
  "cases.view": "عرض الحالات",
  "cases.edit": "إضافة/تعديل حالات",
  "cases.delete": "حذف حالات",

  /* المناطق */
  "areas.view": "عرض المناطق",
  "areas.edit": "إضافة/تعديل المناطق",

  /* التبرعات */
  "donations.create": "تسجيل تبرعات نقدية",
  "donations.edit": "تعديل تبرع",
  "donations.delete": "حذف تبرع",
  "donations.inKind": "تسجيل تبرعات عينية",
  "donors.view": "كشوف المتبرعين",

  /* المنتجات والمخزون */
  "products.view": "عرض المنتجات",
  "products.edit": "إضافة/تعديل المنتجات",
  "conversions.create": "تحويل المخزون (منتج ← منتج)",

  /* الخزائن */
  "boxes.view": "عرض الخزائن",
  "boxes.edit": "إضافة/تعديل خزائن",
  "boxes.statement": "كشوف الخزائن",
  "boxes.transfer": "تحويل بين الخزائن",

  /* الحركات العامة */
  "movements.view": "عرض الحركات العامة",
  "movements.delete": "حذف حركة",

  /* إذون الصرف */
  "batches.view": "عرض إذون الصرف",
  "batches.create": "إنشاء إذن صرف",
  "batches.delete": "حذف إذون الصرف",

  /* المصروفات */
  "expenses.view": "عرض المصروفات",
  "expenses.create": "إضافة مصروف",
  "expenses.edit": "تعديل مصروف",
  "expenses.delete": "حذف مصروف",

  /* العيادات */
  "visits.view": "عرض الكشوف الطبية",
  "visits.create": "إضافة كشوف طبية",
  "visits.dispense": "صرف روشتات",
  "visits.delete": "حذف الكشوف الطبية",
  "visits.reports": "عرض تقرير الكشوف التجميعي",

  /* الحضور والغياب (الطابور) */
  "visits.attendance": "تسجيل حضور/غياب المرضى (الطابور)",
  "visits.queue": "عرض وإدارة طابور الانتظار",

  /* مرضى العيادة وإدارتها */
  "clinicPatients.view": "عرض مرضى العيادة",
  "clinicPatients.edit": "إضافة/تعديل/حذف مرضى العيادة",
  "doctors.edit": "إدارة الدكاترة",
  "pharmacies.edit": "إدارة الصيدليات",

  /* الخدمات الطبية */
  "services.treatment": "إضافة علاج",
  "services.lab": "إضافة تحليل",
  "services.radiology": "إضافة أشعة",
  "services.surgery": "إضافة عملية",

  /* الحجوزات */
  "appointments.view": "عرض الحجوزات",
  "appointments.edit": "إدارة الحجوزات",

  /* الإدارة */
  "users.manage": "إدارة المستخدمين",
  "users.permissions": "تعديل الصلاحيات",
  "audit.view": "عرض صفحة المراقبة",
  "backup.manage": "النسخ الاحتياطي",
};

const PERMISSION_GROUPS = {
  "الحالات": ["cases.view", "cases.edit", "cases.delete"],
  "المناطق": ["areas.view", "areas.edit"],
  "التبرعات": [
    "donations.create",
    "donations.edit",
    "donations.delete",
    "donations.inKind",
    "donors.view",
  ],
  "المنتجات والمخزون": [
    "products.view",
    "products.edit",
    "conversions.create",
  ],
  "الخزائن": [
    "boxes.view",
    "boxes.edit",
    "boxes.statement",
    "boxes.transfer",
  ],
  "الحركات العامة": ["movements.view", "movements.delete"],
  "إذون الصرف": ["batches.view", "batches.create", "batches.delete"],
  "المصروفات": [
    "expenses.view",
    "expenses.create",
    "expenses.edit",
    "expenses.delete",
  ],
  "العيادات": [
    "visits.view",
    "visits.create",
    "visits.dispense",
    "visits.delete",
    "visits.reports",
    "visits.attendance",
    "visits.queue",
    "clinicPatients.view",
    "clinicPatients.edit",
    "doctors.edit",
    "pharmacies.edit",
  ],
  "الخدمات الطبية": [
    "services.treatment",
    "services.lab",
    "services.radiology",
    "services.surgery",
  ],
  "الحجوزات": ["appointments.view", "appointments.edit"],
  "الإدارة": [
    "users.manage",
    "users.permissions",
    "audit.view",
    "backup.manage",
  ],
};

/* ============================================================
   الصفحة الرئيسية
   ============================================================ */
export default function Users() {
  const { isAdmin, user } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState(null);
  const [editingSelf, setEditingSelf] = useState(false);
  const [search, setSearch] = useState("");

  const load = () => {
    setLoading(true);
    api
      .get("/users", { headers: { "Cache-Control": "no-cache" } })
      .then((r) => setUsers(r.data))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (!isAdmin()) {
    return (
      <div className="text-center py-16 text-red-500">
        هذه الصفحة للأدمن فقط
      </div>
    );
  }

  const admins = users.filter((u) => u.role === "admin");
  const staff = users.filter((u) => u.role !== "admin");
  const filteredStaff = staff.filter(
    (u) => !search || u.username.includes(search)
  );

  const activeCount = staff.filter((u) => u.isActive).length;
  const inactiveCount = staff.filter((u) => !u.isActive).length;

  const removeUser = async (u) => {
    if (
      !window.confirm(
        `حذف الموظف "${u.username}"؟\n\nلا يمكن الرجوع بعد الحذف.`
      )
    )
      return;
    try {
      await api.delete(`/users/${u._id}`);
      setMsg(`✅ تم حذف ${u.username}`);
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ في الحذف");
    }
  };

  const toggleActive = async (u) => {
    try {
      await api.put(`/users/${u._id}`, { isActive: !u.isActive });
      setMsg(`✅ تم ${u.isActive ? "إيقاف" : "تنشيط"} ${u.username}`);
      load();
    } catch (e) {
      setErr(e.response?.data?.message || "خطأ");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link
            to="/"
            className="text-sm text-brand-green-700 hover:underline"
          >
            ← رجوع للداش بورد
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-green-900">
            إدارة المستخدمين
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {staff.length} موظف — {activeCount} نشط، {inactiveCount} موقوف
          </p>
        </div>
        <button
          onClick={() =>
            setEditing({
              _id: null,
              username: "",
              permissions: [],
              password: "",
              isActive: true,
              isNew: true,
            })
          }
          className="px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 shadow-sm"
        >
          + موظف جديد
        </button>
      </div>

      {/* رسائل */}
      {msg && (
        <div className="rounded-lg bg-brand-green-50 border border-brand-green-200 text-brand-green-800 text-sm px-4 py-2.5">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">
          {err}
        </div>
      )}

      {/* فورم تعديل الأدمن نفسه */}
      {editingSelf && (
        <SelfEditForm
          user={user}
          onCancel={() => setEditingSelf(false)}
          onSaved={(message) => {
            setMsg(message);
            setEditingSelf(false);
            load();
          }}
          onError={(e) => setErr(e)}
        />
      )}

      {/* فورم إضافة/تعديل موظف */}
      {editing && (
        <UserForm
          initial={editing}
          onCancel={() => setEditing(null)}
          onSaved={(message) => {
            setMsg(message);
            setEditing(null);
            load();
          }}
          onError={(e) => setErr(e)}
        />
      )}

      {/* ═══ الأدمن ═══ */}
      {admins.length > 0 && (
        <div>
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
            <span>👑</span> الأدمن (مالك النظام)
          </h2>
          <div className="grid grid-cols-1 gap-3">
            {admins.map((a) => (
              <div
                key={a._id}
                className="bg-gradient-to-l from-brand-yellow-50 to-brand-green-50 border-2 border-brand-yellow-300 rounded-2xl p-5"
              >
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-brand-yellow-400 flex items-center justify-center text-2xl shadow">
                      👑
                    </div>
                    <div>
                      <h3 className="font-extrabold text-brand-green-900 text-lg">
                        {a.username}
                      </h3>
                      <p className="text-xs text-gray-600">
                        أدمن — كل الصلاحيات
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setEditingSelf(true)}
                    className="px-4 py-2 rounded-lg text-xs font-bold text-brand-green-900 bg-white border border-brand-yellow-400 hover:bg-brand-yellow-50 transition"
                  >
                    ✏️ تعديل بياناتي
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ═══ الموظفين ═══ */}
      <div>
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wide flex items-center gap-2">
            <span>👥</span> الموظفون ({filteredStaff.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <input
              type="text"
              placeholder="🔍 ابحث بالاسم..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
            />
          </div>
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-400">
            جاري التحميل...
          </div>
        ) : filteredStaff.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-16 text-center">
            <p className="text-4xl mb-3">👥</p>
            <p className="text-gray-500 mb-4">
              {search ? "لا توجد نتائج مطابقة" : "لا يوجد موظفون بعد"}
            </p>
            {!search && (
              <button
                onClick={() =>
                  setEditing({
                    _id: null,
                    username: "",
                    permissions: [],
                    password: "",
                    isActive: true,
                    isNew: true,
                  })
                }
                className="inline-block px-5 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300"
              >
                + أضف أول موظف
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredStaff.map((u) => (
              <div
                key={u._id}
                className="bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition overflow-hidden"
              >
                <div
                  className={`h-1 ${
                    u.isActive ? "bg-brand-green-500" : "bg-gray-300"
                  }`}
                />
                <div className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-extrabold shrink-0 ${
                          u.isActive
                            ? "bg-brand-green-100 text-brand-green-800"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        {u.username.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-brand-green-900 truncate">
                          {u.username}
                        </h3>
                        <p className="text-xs text-gray-500">موظف</p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                        u.isActive
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {u.isActive ? "● نشط" : "● موقوف"}
                    </span>
                  </div>

                  <div className="text-xs text-gray-600 flex items-center gap-1">
                    <span className="font-bold text-brand-green-700">
                      {u.permissions?.length || 0}
                    </span>
                    <span>صلاحية</span>
                  </div>

                  <div className="flex gap-2 pt-2 border-t border-gray-100">
                    <button
                      onClick={() => setEditing(u)}
                      className="flex-1 py-2 rounded-lg text-xs font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100 transition"
                    >
                      ✏️ تعديل
                    </button>
                    <button
                      onClick={() => toggleActive(u)}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold transition ${
                        u.isActive
                          ? "text-yellow-700 bg-yellow-50 hover:bg-yellow-100"
                          : "text-green-700 bg-green-50 hover:bg-green-100"
                      }`}
                    >
                      {u.isActive ? "⏸️ إيقاف" : "▶️ تنشيط"}
                    </button>
                    <button
                      onClick={() => removeUser(u)}
                      className="py-2 px-3 rounded-lg text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 transition"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============ SelfEditForm ============ */
function SelfEditForm({ user, onCancel, onSaved, onError }) {
  const [form, setForm] = useState({
    username: user?.username || "",
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [loading, setLoading] = useState(false);
  const [localErr, setLocalErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    onError("");
    setLocalErr("");

    if (form.newPassword) {
      if (!form.currentPassword) {
        return setLocalErr("أدخل كلمة المرور الحالية");
      }
      if (form.newPassword !== form.confirmPassword) {
        return setLocalErr("كلمة المرور الجديدة وتأكيدها غير متطابقين");
      }
      if (form.newPassword.length < 6) {
        return setLocalErr("كلمة المرور 6 أحرف على الأقل");
      }
    }

    setLoading(true);
    try {
      await api.put("/users/me", {
        username: form.username,
        currentPassword: form.currentPassword || undefined,
        newPassword: form.newPassword || undefined,
      });
      onSaved("✅ تم تحديث بياناتك بنجاح. أعد تحميل الصفحة.");
    } catch (e) {
      onError(e.response?.data?.message || "خطأ");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="bg-white rounded-2xl border-2 border-brand-yellow-300 shadow-md p-6 space-y-5"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-brand-green-900">
          ✏️ تعديل بياناتي (الأدمن)
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs font-bold text-gray-500 hover:text-gray-700"
        >
          ✕
        </button>
      </div>

      {localErr && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">
          {localErr}
        </div>
      )}

      <div>
        <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
          اسم المستخدم
        </label>
        <input
          type="text"
          required
          value={form.username}
          onChange={(e) => setForm({ ...form, username: e.target.value })}
          className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
        />
      </div>

      <div className="border-t border-gray-100 pt-4">
        <h3 className="text-sm font-bold text-brand-green-900 mb-3">
          تغيير كلمة المرور (اختياري)
        </h3>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-brand-green-900 mb-1.5">
              كلمة المرور الحالية
            </label>
            <input
              type="password"
              value={form.currentPassword}
              onChange={(e) =>
                setForm({ ...form, currentPassword: e.target.value })
              }
              placeholder="مطلوبة فقط إذا كنت تغيّر كلمة المرور"
              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-brand-green-900 mb-1.5">
                كلمة المرور الجديدة
              </label>
              <input
                type="password"
                value={form.newPassword}
                onChange={(e) =>
                  setForm({ ...form, newPassword: e.target.value })
                }
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-brand-green-900 mb-1.5">
                تأكيد كلمة المرور
              </label>
              <input
                type="password"
                value={form.confirmPassword}
                onChange={(e) =>
                  setForm({ ...form, confirmPassword: e.target.value })
                }
                className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex gap-2 pt-2">
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
        >
          {loading ? "جاري الحفظ..." : "حفظ التغييرات"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
        >
          إلغاء
        </button>
      </div>
    </form>
  );
}

/* ============ UserForm ============ */
function UserForm({ initial, onCancel, onSaved, onError }) {
  const [form, setForm] = useState({
    username: initial.username || "",
    password: "",
    permissions: initial.permissions || [],
    isActive: initial.isActive ?? true,
  });
  const [loading, setLoading] = useState(false);

  const togglePerm = (p) => {
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(p)
        ? f.permissions.filter((x) => x !== p)
        : [...f.permissions, p],
    }));
  };

  const toggleGroup = (groupPerms) => {
    const allSelected = groupPerms.every((p) => form.permissions.includes(p));
    if (allSelected) {
      setForm((f) => ({
        ...f,
        permissions: f.permissions.filter((p) => !groupPerms.includes(p)),
      }));
    } else {
      setForm((f) => ({
        ...f,
        permissions: [...new Set([...f.permissions, ...groupPerms])],
      }));
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    onError("");
    setLoading(true);
    try {
      if (initial._id) {
        await api.put(`/users/${initial._id}`, {
          username: form.username,
          permissions: form.permissions,
          isActive: form.isActive,
        });
        if (form.password) {
          await api.put(`/users/${initial._id}/password`, {
            password: form.password,
          });
        }
        onSaved("✅ تم تحديث الموظف");
      } else {
        await api.post("/users", {
          username: form.username,
          password: form.password,
          permissions: form.permissions,
        });
        onSaved("✅ تمت إضافة الموظف");
      }
    } catch (e) {
      onError(e.response?.data?.message || "خطأ");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="bg-white rounded-2xl border-2 border-brand-green-200 shadow-md p-6 space-y-5"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-brand-green-900">
          {initial._id ? "✏️ تعديل موظف" : "➕ إضافة موظف جديد"}
        </h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
            اسم المستخدم
          </label>
          <input
            type="text"
            required
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
          />
        </div>
        <div>
          <label className="block text-sm font-bold text-brand-green-900 mb-1.5">
            كلمة المرور{" "}
            {initial._id && (
              <span className="text-xs font-normal text-gray-500">
                (اتركها فاضية لعدم التغيير)
              </span>
            )}
          </label>
          <input
            type="password"
            required={!initial._id}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder={initial._id ? "••••••" : ""}
            className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 focus:outline-none focus:border-brand-green-500 focus:ring-2 focus:ring-brand-green-100"
          />
        </div>
      </div>

      {initial._id && (
        <label className="flex items-center gap-2 text-sm font-bold text-brand-green-900 cursor-pointer p-3 bg-gray-50 rounded-lg">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            className="w-4 h-4"
          />
          الحساب نشط
        </label>
      )}

      <div className="space-y-4">
        <h3 className="text-sm font-bold text-brand-green-900">
          الصلاحيات ({form.permissions.length})
        </h3>
        {Object.entries(PERMISSION_GROUPS).map(([group, perms]) => {
          const allSelected = perms.every((p) => form.permissions.includes(p));
          return (
            <div key={group} className="border rounded-xl p-3 bg-gray-50">
              <div className="flex justify-between items-center mb-2">
                <p className="font-bold text-brand-green-900 text-sm">
                  {group}
                </p>
                <button
                  type="button"
                  onClick={() => toggleGroup(perms)}
                  className="text-xs font-bold text-brand-green-700 hover:underline"
                >
                  {allSelected ? "إلغاء الكل" : "تحديد الكل"}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {perms.map((p) => (
                  <label
                    key={p}
                    className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={form.permissions.includes(p)}
                      onChange={() => togglePerm(p)}
                      className="w-4 h-4"
                    />
                    {PERMISSION_LABELS[p] || p}
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 disabled:opacity-60"
        >
          {loading ? "جاري الحفظ..." : "حفظ"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-6 py-2.5 rounded-lg font-bold text-brand-green-900 bg-brand-green-50 hover:bg-brand-green-100"
        >
          إلغاء
        </button>
      </div>
    </form>
  );
}