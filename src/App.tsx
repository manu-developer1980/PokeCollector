import { Suspense, lazy } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import LoginForm from "./components/features/auth/LoginForm";
import SignUpForm from "./components/features/auth/SignUpForm";
import ConfirmSignup from "./components/features/auth/ConfirmSignup";
import LandingPage from "./pages/landing";
import { AuthProvider, useAuth } from "../supabase/auth.tsx";
import MainLayout from "./components/layout/MainLayout";
import AuthCallback from "./components/features/auth/AuthCallback";
import ForgotPassword from "./components/features/auth/ForgotPassword";
import ResetPassword from "./components/features/auth/ResetPassword";
import ConfirmEmailChange from "@/components/features/auth/ConfirmEmailChange";
import { ProtectedGoodbyeRoute } from "@/components/features/auth/ProtectedGoodbyeRoute";
import { CookieConsentProvider } from "./contexts/CookieConsentContext";
import CookieBanner from "./components/common/cookies/CookieBanner";
import { Toaster } from "./components/ui/toaster";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";

// Lazy load heavy components for better performance
const PricingPage = lazy(() => import("./pages/pricing"));
const PokemonDashboard = lazy(() => import("./pages/PokemonDashboard"));
const CheckoutPage = lazy(() => import("./pages/checkout"));
const CheckoutSuccessPage = lazy(() => import("./pages/checkout-success"));
const SearchPage = lazy(() => import("./pages/SearchPage"));
const Rules = lazy(() => import("./pages/Rules"));
const Contact = lazy(() => import("./pages/Contact"));
const CookiePolicy = lazy(() => import("./pages/CookiePolicy"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("./pages/TermsOfService"));
const LegalNotice = lazy(() => import("./pages/LegalNotice"));
const SubscriptionManagement = lazy(() => import("@/components/features/subscription/SubscriptionManagement"));
const GoodbyePage = lazy(() => import("./pages/GoodbyePage"));
const AdminPanel = lazy(() => import("@/components/features/admin/AdminPanel"));
const InitialAdminSetup = lazy(() => import("@/components/features/admin/InitialAdminSetup"));
const ManagementZone = lazy(() => import("@/components/features/admin/ManagementZone"));
const BlogPage = lazy(() => import("./pages/Blog"));
const BlogPostPage = lazy(() => import("./pages/BlogPost"));

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(location.pathname)}`}
      />
    );
  }

  return <>{children}</>;
}

function PageLoading() {
  const { t } = useTranslation();
  return (
    <div
      className="flex min-h-[50vh] items-center justify-center px-4"
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">{t("common.loadingPage")}</span>
      <div
        className="h-14 w-14 animate-spin rounded-full border-4 border-slate-200 border-t-blue-900"
        aria-hidden="true"
      />
    </div>
  );
}

function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-2xl flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-sm font-bold uppercase tracking-widest text-blue-900">404</p>
      <h1 className="text-4xl font-bold text-slate-950">
        {t("common.notFound", { defaultValue: "Página no encontrada" })}
      </h1>
      <p className="leading-relaxed text-slate-700">
        {t("blog.notFoundBody")}
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-4 font-semibold text-blue-900">
        <Link to="/" className="underline underline-offset-4">
          {t("common.backHome", { defaultValue: "Volver al inicio" })}
        </Link>
        <Link to="/blog" className="underline underline-offset-4">
          {t("navigation.blog")}
        </Link>
        <Link to="/search" className="underline underline-offset-4">
          {t("navigation.search")}
        </Link>
      </div>
    </div>
  );
}

function AppRoutes() {
  return (
    <div className="min-h-screen w-full bg-background overflow-x-hidden">
      <Routes>
        <Route
          path="/"
          element={
            <MainLayout>
              <LandingPage />
            </MainLayout>
          }
        />
        <Route
          path="/login"
          element={
            <MainLayout>
              <LoginForm />
            </MainLayout>
          }
        />
        <Route
          path="/signup"
          element={
            <MainLayout>
              <SignUpForm />
            </MainLayout>
          }
        />
        <Route
          path="/confirm-signup"
          element={
            <MainLayout>
              <ConfirmSignup />
            </MainLayout>
          }
        />
        <Route
          path="/pricing"
          element={
            <MainLayout>
              <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div></div>}>
                <PricingPage />
              </Suspense>
            </MainLayout>
          }
        />
        <Route
          path="/search"
          element={
            <MainLayout>
              <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div></div>}>
                <SearchPage />
              </Suspense>
            </MainLayout>
          }
        />
        <Route
          path="/blog"
          element={
            <MainLayout>
              <Suspense fallback={<PageLoading />}>
                <BlogPage />
              </Suspense>
            </MainLayout>
          }
        />
        <Route
          path="/blog/:slug"
          element={
            <MainLayout>
              <Suspense fallback={<PageLoading />}>
                <BlogPostPage />
              </Suspense>
            </MainLayout>
          }
        />
        <Route
          path="/rules"
          element={
            <MainLayout>
              <Rules />
            </MainLayout>
          }
        />
        <Route
          path="/contact"
          element={
            <MainLayout>
              <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div></div>}>
                <Contact />
              </Suspense>
            </MainLayout>
          }
        />
        <Route
          path="/cookie-policy"
          element={
            <MainLayout>
              <CookiePolicy />
            </MainLayout>
          }
        />
        <Route
          path="/privacy-policy"
          element={
            <MainLayout>
              <PrivacyPolicy />
            </MainLayout>
          }
        />
        <Route
          path="/terms-of-service"
          element={
            <MainLayout>
              <TermsOfService />
            </MainLayout>
          }
        />
        <Route
          path="/legal-notice"
          element={
            <MainLayout>
              <LegalNotice />
            </MainLayout>
          }
        />
        <Route
          path="/dashboard/*"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div></div>}>
                <PokemonDashboard />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/collection"
          element={
            <Navigate
              to="/dashboard"
              replace
            />
          }
        />
        <Route
          path="/checkout"
          element={
            <MainLayout>
              <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div></div>}>
                <CheckoutPage />
              </Suspense>
            </MainLayout>
          }
        />
        <Route
          path="/checkout-success"
          element={
            <MainLayout>
              <CheckoutSuccessPage />
            </MainLayout>
          }
        />
        <Route
          path="/auth/confirm-signup"
          element={
            <MainLayout>
              <ConfirmSignup />
            </MainLayout>
          }
        />
        <Route
          path="/auth/callback"
          element={
            <MainLayout>
              <AuthCallback />
            </MainLayout>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <MainLayout>
              <ForgotPassword />
            </MainLayout>
          }
        />
        <Route
          path="/reset-password"
          element={
            <MainLayout>
              <ResetPassword />
            </MainLayout>
          }
        />
        <Route
          path="/confirm-email-change"
          element={
            <MainLayout>
              <ConfirmEmailChange />
            </MainLayout>
          }
        />
        <Route
          path="/subscription-management"
          element={
            <PrivateRoute>
              <MainLayout>
                <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div></div>}>
                  <SubscriptionManagement onSectionChange={() => {}} />
                </Suspense>
              </MainLayout>
            </PrivateRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div></div>}>
                <AdminPanel />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/admin-setup"
          element={
            <PrivateRoute>
              <InitialAdminSetup />
            </PrivateRoute>
          }
        />
        <Route
          path="/management-zone"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div></div>}>
                <ManagementZone />
              </Suspense>
            </PrivateRoute>
          }
        />
        {/* Despedida tras eliminar la cuenta: antes de * o queda inalcanzable */}
        <Route
          path="/goodbye"
          element={
            <ProtectedGoodbyeRoute>
              {/* No usamos MainLayout para evitar que el usuario pueda navegar */}
              <GoodbyePage />
            </ProtectedGoodbyeRoute>
          }
        />
        <Route
          path="*"
          element={
            <MainLayout>
              <NotFoundPage />
            </MainLayout>
          }
        />
      </Routes>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<PageLoading />}>
      <BrowserRouter>
        <AuthProvider>
          <CookieConsentProvider>

             <AppRoutes />
            <CookieBanner />
            <Toaster />
          </CookieConsentProvider>
        </AuthProvider>
      </BrowserRouter>
    </Suspense>
  );
}
