import { Link, NavLink } from "react-router-dom";
import { useState, useRef, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import logo from "../../logo.png";

export default function Navbar() {
  const { logout, user, hasPermission, isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const [dropdown, setDropdown] = useState(null);
  const [mobileOpenGroup, setMobileOpenGroup] = useState(null);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdown(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  /* قفل قائمة الموبايل → نقفل كل المجموعات */
  useEffect(() => {
    if (!open) setMobileOpenGroup(null);
  }, [open]);

  const linkClass = ({ isActive }) =>
    `px-3 py-2 rounded-lg text-sm font-bold transition ${
      isActive
        ? "bg-white/15 text-white"
        : "text-white/80 hover:text-white hover:bg-white/10"
    }`;

  const dropdownBtnClass = (key) =>
    `px-3 py-2 rounded-lg text-sm font-bold transition flex items-center gap-1 ${
      dropdown === key
        ? "bg-white/15 text-white"
        : "text-white/80 hover:text-white hover:bg-white/10"
    }`;

  const dropdownPanelClass =
    "absolute right-0 mt-2 bg-white rounded-xl shadow-lg border border-gray-100 py-1 z-50";
  const dropdownItemClass =
    "block px-4 py-2 text-sm font-bold text-gray-700 hover:bg-brand-green-50 hover:text-brand-green-900 whitespace-nowrap";

  const filterItems = (items) =>
    items.filter((i) => !i.perm || hasPermission(i.perm));

  const groups = {
    add: {
      label: "إضافة",
      icon: "➕",
      width: "w-48",
      items: filterItems([
        { to: "/donations/new", label: "+ تبرع", perm: "donations.create" },
        { to: "/donors/new", label: "+ متبرع", perm: "donations.create" },
        { to: "/boxes/new", label: "+ خزنة", perm: "boxes.edit" },
        { to: "/transfers/new", label: "+ تحويل", perm: "boxes.transfer" },
        /* ✅ صلاحية المصروفات المستقلة */
        {
          to: "/expenses",
          label: "+ مصروف",
          perm: "expenses.create",
        },
        {
          to: "/batches/new",
          label: "+ إذن صرف جماعي",
          perm: "batches.create",
        },
        { to: "/cases/new", label: "+ حالة", perm: "cases.edit" },
      ]),
    },
    clinic: {
      label: "العيادة",
      icon: "🩺",
      width: "w-56",
      items: filterItems([
        { to: "/visits/new", label: "+ كشف طبي", perm: "visits.create" },
        {
          to: "/visits",
          label: "الكشوف الطبية",
          end: true,
          perm: "visits.view",
        },
        /* ✅ تقرير الكشوف — إحصائيات تجميعية */
        {
          to: "/visits/reports",
          label: "📊 تقرير الكشوف",
          end: true,
          perm: "visits.view",
        },
        {
          to: "/appointments",
          label: "الحجوزات",
          end: true,
          perm: "visits.view",
        },
        {
          to: "/doctors",
          label: "الدكاترة",
          end: true,
          perm: "doctors.edit",
        },
        {
          to: "/pharmacies",
          label: "الصيدليات",
          end: true,
          perm: "pharmacies.edit",
        },
      ]),
    },
    lists: {
      label: "القوائم",
      icon: "📋",
      width: "w-60",
      items: filterItems([
        { to: "/cases", label: "الحالات", end: true, perm: "cases.view" },
        {
          to: "/areas",
          label: "📍 المناطق",
          end: true,
          perm: "areas.view",
        },
        /* ✅ الحركات العامة — صلاحية مستقلة movements.view */
        {
          to: "/movements",
          label: "📊 الحركات العامة",
          end: true,
          perm: "movements.view",
        },
        /* ✅ صلاحية عرض المصروفات المستقلة */
        {
          to: "/expenses",
          label: "المصروفات",
          end: true,
          perm: "expenses.view",
        },
        {
          to: "/batches",
          label: "إذون الصرف",
          end: true,
          perm: "batches.view",
        },
        {
          to: "/batches/statement",
          label: "كشف حساب جماعي",
          end: true,
          perm: "batches.view",
        },
      ]),
    },
    admin: {
      label: "الإدارة",
      icon: "⚙️",
      width: "w-56",
      items: filterItems([
        {
          to: "/users",
          label: "إدارة المستخدمين",
          end: true,
          perm: "users.manage",
        },
        {
          to: "/audit",
          label: "📊 المراقبة",
          end: true,
          perm: "users.manage",
        },
        {
          to: "/backup",
          label: "💾 النسخ الاحتياطي",
          end: true,
          perm: "users.manage",
        },
      ]),
    },
  };

  const renderDesktopDropdown = (key) => {
    const g = groups[key];
    if (!g.items.length) return null;
    return (
      <div className="relative" key={key}>
        <button
          onClick={() => setDropdown(dropdown === key ? null : key)}
          className={dropdownBtnClass(key)}
        >
          {g.label}
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        {dropdown === key && (
          <div className={`${dropdownPanelClass} ${g.width}`}>
            {g.items.map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.end}
                onClick={() => setDropdown(null)}
                className={dropdownItemClass}
              >
                {i.label}
              </NavLink>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <nav className="sticky top-0 z-50 bg-brand-green-900 text-white shadow-md">
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex items-center gap-2 min-h-[60px]">
          {/* اللوجو + الاسم */}
          <Link to="/" className="flex items-center gap-2 shrink-0 min-w-0">
            <div className="w-9 h-9 rounded-full overflow-hidden ring-2 ring-brand-yellow-400 bg-white shrink-0">
              <img
                src={logo}
                alt="شعار"
                className="w-full h-full object-contain p-0.5"
              />
            </div>
            <div className="flex flex-col leading-tight min-w-0">
              <span className="font-extrabold text-xs sm:text-sm truncate">
                مؤسسة النور الخيرية
              </span>
              <span className="hidden sm:inline text-[10px] text-white/60">
                بجصفا
              </span>
            </div>
          </Link>

          {/* روابط الديسكتوب */}
          <div
            className="hidden md:flex items-center gap-1 mr-4"
            ref={dropdownRef}
          >
            <NavLink to="/" end className={linkClass}>
              الداش بورد
            </NavLink>
            {renderDesktopDropdown("add")}
            {renderDesktopDropdown("clinic")}
            {renderDesktopDropdown("lists")}
            {isAdmin() && renderDesktopDropdown("admin")}
          </div>

          <div className="flex-1" />

          {/* اسم المستخدم */}
          {user && (
            <span className="hidden md:inline text-xs text-white/70 font-bold truncate max-w-[120px]">
              {user.username}
              {user.role === "admin" && (
                <span className="ml-1 text-brand-yellow-300">(أدمن)</span>
              )}
            </span>
          )}

          {/* زر الخروج */}
          <button
            onClick={logout}
            className="hidden md:inline-flex px-4 py-2 rounded-lg text-sm font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition"
          >
            خروج
          </button>

          {/* زر القائمة (موبايل) */}
          <button
            onClick={() => setOpen((o) => !o)}
            className="md:hidden p-2 rounded-lg hover:bg-white/10 transition shrink-0"
            aria-label="القائمة"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              {open ? (
                <>
                  <line x1="6" y1="6" x2="18" y2="18" />
                  <line x1="18" y1="6" x2="6" y2="18" />
                </>
              ) : (
                <>
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="20" y2="17" />
                </>
              )}
            </svg>
          </button>
        </div>

        {/* ============ قائمة الموبايل (Accordion) ============ */}
        {open && (
          <div className="md:hidden pb-4 max-h-[80vh] overflow-y-auto">
            {/* بيانات المستخدم */}
            {user && (
              <div className="flex items-center justify-between px-3 py-2 mb-3 bg-white/5 rounded-lg">
                <span className="text-sm font-bold text-white">
                  {user.username}
                  {user.role === "admin" && (
                    <span className="ml-1 text-brand-yellow-300 text-xs">
                      (أدمن)
                    </span>
                  )}
                </span>
                <button
                  onClick={() => {
                    setOpen(false);
                    logout();
                  }}
                  className="px-3 py-1 rounded-lg text-xs font-extrabold text-brand-green-900 bg-brand-yellow-400 hover:bg-brand-yellow-300 transition"
                >
                  خروج
                </button>
              </div>
            )}

            {/* زر الداش بورد */}
            <NavLink
              to="/"
              end
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `block px-3 py-2.5 rounded-lg text-sm font-bold transition ${
                  isActive
                    ? "bg-white/15 text-white"
                    : "text-white/80 hover:text-white hover:bg-white/10"
                }`
              }
            >
              🏠 الداش بورد
            </NavLink>

            {/* المجموعات — Accordion */}
            {["add", "clinic", "lists", "admin"].map((key) => {
              const g = groups[key];
              if (!g.items.length) return null;
              if (key === "admin" && !isAdmin()) return null;

              const isGroupOpen = mobileOpenGroup === key;

              return (
                <div key={key} className="mt-1">
                  {/* زرار المجموعة */}
                  <button
                    onClick={() =>
                      setMobileOpenGroup(isGroupOpen ? null : key)
                    }
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-bold text-white/80 hover:text-white hover:bg-white/10 transition"
                  >
                    <span className="flex items-center gap-2">
                      <span>{g.icon}</span>
                      <span>{g.label}</span>
                      <span className="text-[10px] font-normal text-white/40">
                        ({g.items.length})
                      </span>
                    </span>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      className={`transition-transform duration-200 ${
                        isGroupOpen ? "rotate-180" : ""
                      }`}
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>

                  {/* عناصر المجموعة */}
                  {isGroupOpen && (
                    <div className="mt-1 mr-2 ml-2 pr-2 border-r-2 border-white/15 space-y-0.5">
                      {g.items.map((i) => (
                        <NavLink
                          key={i.to}
                          to={i.to}
                          end={i.end}
                          onClick={() => {
                            setOpen(false);
                            setMobileOpenGroup(null);
                          }}
                          className={({ isActive }) =>
                            `block px-3 py-2 rounded-lg text-sm font-bold transition ${
                              isActive
                                ? "bg-brand-yellow-400/20 text-brand-yellow-200"
                                : "text-white/75 hover:text-white hover:bg-white/10"
                            }`
                          }
                        >
                          {i.label}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </nav>
  );
}