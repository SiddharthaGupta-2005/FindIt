import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { Navbar } from '../components/Navbar.jsx';
import { ToastProvider } from '../components/ToastProvider.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { FeedPage } from '../pages/FeedPage.jsx';

function mockJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  };
}

const SAMPLE_ITEMS = [
  {
    id: 'item-1',
    userId: 'user-1',
    type: 'lost',
    status: 'open',
    title: 'Silver MacBook Charger',
    description: '67W adapter lost in auditorium',
    category: 'electronics',
    location: 'Auditorium',
    imageUrl: null,
    createdAt: '2026-12-20T10:00:00.000Z',
    user: { id: 'user-1', name: 'Riya Sen', avatarUrl: null },
  },
  {
    id: 'item-2',
    userId: 'user-2',
    type: 'found',
    status: 'open',
    title: 'Blue Insulated Bottle',
    description: 'Found near central library stairs',
    category: 'bottle',
    location: 'Central Library',
    imageUrl: null,
    createdAt: '2026-12-21T10:00:00.000Z',
    user: { id: 'user-2', name: 'Arjun Das', avatarUrl: null },
  },
];

describe('FeedPage', () => {
  it('renders only Lost and Found filters and switches between them', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('type=found')) {
        return mockJsonResponse(200, {
          items: [SAMPLE_ITEMS[1]],
          pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
        });
      }
      return mockJsonResponse(200, {
        items: [SAMPLE_ITEMS[0]],
        pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
      });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <FeedPage />
      </MemoryRouter>
    );

    expect(screen.queryByRole('button', { name: /^all$/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^lost$/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('type=lost'),
        expect.any(Object)
      );
      expect(screen.getByText('Silver MacBook Charger')).toBeInTheDocument();
      expect(screen.queryByText('Blue Insulated Bottle')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^found$/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('type=found'),
        expect.any(Object)
      );
      expect(screen.getByText('Blue Insulated Bottle')).toBeInTheDocument();
      expect(screen.queryByText('Silver MacBook Charger')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^lost$/i }));
    await waitFor(() => {
      expect(screen.getByText('Silver MacBook Charger')).toBeInTheDocument();
      expect(screen.queryByText('Blue Insulated Bottle')).not.toBeInTheDocument();
    });
  });

  it('renders empty state when API returns no items', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/api/stats/public')) {
        return mockJsonResponse(200, {
          totalItems: 0,
          returnedCount: 0,
          openCount: 0,
          activeMatchesCount: 0,
        });
      }
      return mockJsonResponse(200, {
        items: [],
        pagination: { page: 1, limit: 12, total: 0, totalPages: 0 },
      });
    });

    render(
      <MemoryRouter>
        <FeedPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/no matching items found/i)).toBeInTheDocument();
    });
  });

  it('toggles dark mode from the navbar switch and persists preference', async () => {
    document.documentElement.classList.remove('dark');
    localStorage.removeItem('findit-theme');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse(401, { error: 'Authentication required' })
    );

    const user = userEvent.setup();
    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter>
            <Navbar />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    const toggleButtons = screen.getAllByRole('button', { name: /switch to dark mode/i });
    await user.click(toggleButtons[0]);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('findit-theme')).toBe('dark');

    const lightButtons = screen.getAllByRole('button', { name: /switch to light mode/i });
    await user.click(lightButtons[0]);

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('findit-theme')).toBe('light');
  });
});
