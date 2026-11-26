import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Navbar from "./components/Navbar";
import Login from "./pages/Login";
import Booking from "./pages/Booking";
import Dashboard from "./pages/Dashboard";
import AddBox from "./pages/AddBox";
import AddDonor from "./pages/AddDonor";
import AddDonation from "./pages/AddDonation";
import AddTransfer from "./pages/AddTransfer";
import BoxStatement from "./pages/BoxStatement";
import DonorStatement from "./pages/DonorStatement";
import AddCase from "./pages/AddCase";
import Cases from "./pages/Cases";
import CaseDetails from "./pages/CaseDetails";
import EditCase from "./pages/EditCase";
import Batches from "./pages/Batches";
import AddBatch from "./pages/AddBatch";
import BatchDetails from "./pages/BatchDetails";
import BatchStatement from "./pages/BatchStatement";
import Doctors from "./pages/Doctors";
import Visits from "./pages/Visits";
import VisitReports from "./pages/VisitReports";
import AddVisit from "./pages/AddVisit";
import VisitDetails from "./pages/VisitDetails";
import Pharmacies from "./pages/Pharmacies";
import Users from "./pages/Users";
import AuditLog from "./pages/AuditLog";
import Backup from "./pages/Backup";
import Expenses from "./pages/Expenses";
import Appointments from "./pages/Appointments";
import Areas from "./pages/Areas";
import Movements from "./pages/Movements";

function Layout({ children }) {
  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="max-w-6xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-center">
        <div className="w-12 h-12 border-4 border-brand-green-200 border-t-brand-green-700 rounded-full animate-spin mx-auto" />
        <p className="mt-3 text-sm text-gray-500">جاري التحميل...</p>
      </div>
    </div>
  );
}

function Private({ children, permission }) {
  const { user, loading, hasPermission } = useAuth();

  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;

  if (permission && !hasPermission(permission)) {
    return (
      <Layout>
        <div className="text-center py-16">
          <p className="text-5xl mb-4">🔒</p>
          <p className="text-xl font-bold text-brand-green-900">
            ليس لديك صلاحية للوصول لهذه الصفحة
          </p>
          <p className="text-sm text-gray-500 mt-2">
            تواصل مع الأدمن لتعديل صلاحياتك
          </p>
        </div>
      </Layout>
    );
  }
  return <Layout>{children}</Layout>;
}

function AdminOnly({ children }) {
  const { user, loading, isAdmin } = useAuth();

  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;

  if (!isAdmin()) {
    return (
      <Layout>
        <div className="text-center py-16">
          <p className="text-5xl mb-4">🔒</p>
          <p className="text-xl font-bold text-brand-green-900">
            هذه الصفحة للأدمن فقط
          </p>
        </div>
      </Layout>
    );
  }
  return <Layout>{children}</Layout>;
}

function PublicOnly({ children }) {
  const { user, loading } = useAuth();

  if (loading) return <LoadingScreen />;
  if (user) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Routes>
          {/* Login */}
          <Route
            path="/login"
            element={
              <PublicOnly>
                <Login />
              </PublicOnly>
            }
          />
          <Route path="/booking" element={<Booking />} />

          <Route
            path="/"
            element={
              <AdminOnly>
                <Dashboard />
              </AdminOnly>
            }
          />

          {/* خزائن */}
          <Route
            path="/boxes/new"
            element={
              <Private permission="boxes.edit">
                <AddBox />
              </Private>
            }
          />
          <Route
            path="/boxes/:id/statement"
            element={
              <Private permission="boxes.statement">
                <BoxStatement />
              </Private>
            }
          />

          {/* متبرعين */}
          <Route
            path="/donors/new"
            element={
              <Private permission="donations.create">
                <AddDonor />
              </Private>
            }
          />
          <Route
            path="/donors/:id/statement"
            element={
              <Private permission="donors.view">
                <DonorStatement />
              </Private>
            }
          />

          {/* تبرعات وتحويلات */}
          <Route
            path="/donations/new"
            element={
              <Private permission="donations.create">
                <AddDonation />
              </Private>
            }
          />
          <Route
            path="/transfers/new"
            element={
              <Private permission="boxes.transfer">
                <AddTransfer />
              </Private>
            }
          />

          {/* ✅ مصروفات — صلاحية مستقلة expenses.view */}
          <Route
            path="/expenses"
            element={
              <Private permission="expenses.view">
                <Expenses />
              </Private>
            }
          />

          {/* حالات */}
          <Route
            path="/cases"
            element={
              <Private permission="cases.view">
                <Cases />
              </Private>
            }
          />
          <Route
            path="/cases/new"
            element={
              <Private permission="cases.edit">
                <AddCase />
              </Private>
            }
          />
          <Route
            path="/cases/:id"
            element={
              <Private permission="cases.view">
                <CaseDetails />
              </Private>
            }
          />
          <Route
            path="/cases/:id/edit"
            element={
              <Private permission="cases.edit">
                <EditCase />
              </Private>
            }
          />

          {/* مناطق */}
          <Route
            path="/areas"
            element={
              <Private permission="areas.view">
                <Areas />
              </Private>
            }
          />

          {/* إذون صرف جماعي */}
          <Route
            path="/batches"
            element={
              <Private permission="batches.view">
                <Batches />
              </Private>
            }
          />
          <Route
            path="/batches/new"
            element={
              <Private permission="batches.create">
                <AddBatch />
              </Private>
            }
          />
          <Route
            path="/batches/statement"
            element={
              <Private permission="batches.view">
                <BatchStatement />
              </Private>
            }
          />
          <Route
            path="/batches/:id"
            element={
              <Private permission="batches.view">
                <BatchDetails />
              </Private>
            }
          />

          {/* ✅ الحركات العامة — صلاحية مستقلة */}
          <Route
            path="/movements"
            element={
              <Private permission="movements.view">
                <Movements />
              </Private>
            }
          />

          {/* عيادات */}
          <Route
            path="/doctors"
            element={
              <Private permission="doctors.edit">
                <Doctors />
              </Private>
            }
          />
          <Route
            path="/visits"
            element={
              <Private permission="visits.view">
                <Visits />
              </Private>
            }
          />
          <Route
            path="/visits/new"
            element={
              <Private permission="visits.create">
                <AddVisit />
              </Private>
            }
          />

          {/* ✅ تقرير الكشوف — قبل /visits/:id عشان React Router ميتلخبطش */}
          <Route
            path="/visits/reports"
            element={
              <Private permission="visits.view">
                <VisitReports />
              </Private>
            }
          />

          <Route
            path="/visits/:id"
            element={
              <Private permission="visits.view">
                <VisitDetails />
              </Private>
            }
          />

          {/* حجوزات */}
          <Route
            path="/appointments"
            element={
              <Private permission="visits.view">
                <Appointments />
              </Private>
            }
          />

          {/* صيدليات */}
          <Route
            path="/pharmacies"
            element={
              <Private permission="pharmacies.edit">
                <Pharmacies />
              </Private>
            }
          />

          {/* إدارة — أدمن فقط */}
          <Route
            path="/users"
            element={
              <AdminOnly>
                <Users />
              </AdminOnly>
            }
          />
          <Route
            path="/audit"
            element={
              <AdminOnly>
                <AuditLog />
              </AdminOnly>
            }
          />
          <Route
            path="/backup"
            element={
              <AdminOnly>
                <Backup />
              </AdminOnly>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </AuthProvider>
  );
}