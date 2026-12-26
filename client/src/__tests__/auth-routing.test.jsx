import { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../components/ProtectedRoute.jsx';
import { ToastProvider } from '../components/ToastProvider.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { DashboardPage } from '../pages/DashboardPage.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { PostItemPage } from '../pages/PostItemPage.jsx';

function mockJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  };
}

function renderWithRoutes(initialPath) {
  return render(
    <GoogleOAuthProvider clientId="test-client-id">
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialPath]}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/post"
                element={
                  <ProtectedRoute>
                    <PostItemPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </GoogleOAuthProvider>
  );
}

describe('Auth routing', () => {
  it('redirects unauthenticated visit to /post to /login', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse(401, { error: 'Authentication required' })
    );

    renderWithRoutes('/post');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to findit/i })).toBeInTheDocument();
    });
  });

  it('redirects unauthenticated visit to /dashboard to /login', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse(401, { error: 'Authentication required' })
    );

    renderWithRoutes('/dashboard');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /sign in to findit/i })).toBeInTheDocument();
    });
  });

  it('allows authenticated user to access /dashboard', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/api/auth/me')) {
        return mockJsonResponse(200, {
          user: {
            id: 'user-1',
            name: 'Alice Student',
            email: 'alice@kiit.ac.in',
            avatarUrl: null,
          },
        });
      }
      if (String(url).includes('/api/matches')) {
        return mockJsonResponse(200, { matches: [] });
      }
      return mockJsonResponse(404, { error: 'Not found' });
    });

    renderWithRoutes('/dashboard');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /dashboard/i })).toBeInTheDocument();
      expect(screen.getByText(/no ai matches yet/i)).toBeInTheDocument();
    });
  });

  it('does not prematurely redirect to /login when initial /api/auth/me is aborted under StrictMode', async () => {
    let callCount = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const target = String(url);
      if (target.includes('/api/auth/me')) {
        callCount += 1;
        if (callCount === 1) {
          return new Promise((_resolve, reject) => {
            if (init?.signal?.aborted) {
              reject(new DOMException('Aborted', 'AbortError'));
              return;
            }
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'));
            });
          });
        }
        return mockJsonResponse(200, {
          user: {
            id: 'user-strict',
            name: 'Strict User',
            email: 'strict@kiit.ac.in',
            avatarUrl: null,
          },
        });
      }
      if (target.includes('/api/matches')) {
        return mockJsonResponse(200, { matches: [] });
      }
      return mockJsonResponse(404, { error: 'Not found' });
    });

    render(
      <StrictMode>
        <GoogleOAuthProvider clientId="test-client-id">
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/dashboard']}>
                <Routes>
                  <Route path="/login" element={<div>Redirected To Login</div>} />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <DashboardPage />
                      </ProtectedRoute>
                    }
                  />
                </Routes>
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </GoogleOAuthProvider>
      </StrictMode>
    );

    expect(screen.queryByText('Redirected To Login')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /dashboard/i })).toBeInTheDocument();
    });
    expect(screen.queryByText('Redirected To Login')).not.toBeInTheDocument();
  });
});
