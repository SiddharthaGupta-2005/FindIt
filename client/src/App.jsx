import { GoogleOAuthProvider } from '@react-oauth/google';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { Navbar } from './components/Navbar.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import { ServerWakeBanner } from './components/ServerWakeBanner.jsx';
import { ToastProvider } from './components/ToastProvider.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { AdminPage } from './pages/AdminPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { FeedPage } from './pages/FeedPage.jsx';
import { ItemDetailPage } from './pages/ItemDetailPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { PostItemPage } from './pages/PostItemPage.jsx';

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || 'missing-client-id';

export function App() {
  return (
    <GoogleOAuthProvider clientId={googleClientId}>
      <ErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <div className="min-h-screen flex flex-col bg-neutral-50 text-neutral-900">
                <Navbar />
                <ServerWakeBanner />
                <div className="flex-1">
                  <Routes>
                    <Route path="/" element={<FeedPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route
                      path="/post"
                      element={
                        <ProtectedRoute>
                          <PostItemPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/items/:id" element={<ItemDetailPage />} />
                    <Route
                      path="/dashboard"
                      element={
                        <ProtectedRoute>
                          <DashboardPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin"
                      element={
                        <ProtectedRoute>
                          <AdminPage />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </div>
              </div>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ErrorBoundary>
    </GoogleOAuthProvider>
  );
}
