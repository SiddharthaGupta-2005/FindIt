import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { CampusZoneMap } from '../components/CampusZoneMap.jsx';
import { HandoffPanel } from '../components/HandoffPanel.jsx';
import { MatchCard } from '../components/MatchCard.jsx';
import { Navbar } from '../components/Navbar.jsx';
import { NotificationBell } from '../components/NotificationBell.jsx';
import { PosterModal } from '../components/PosterModal.jsx';
import { ToastProvider } from '../components/ToastProvider.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';

function mockJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  };
}

describe('FindIt v2 Frontend Features', () => {
  it('MatchCard displays confidenceTier, matchReasons, and submits dismissReason', async () => {
    const onDismiss = vi.fn();
    const match = {
      id: 'match-v2-1',
      similarityScore: 0.91,
      confidenceTier: 'strong',
      status: 'suggested',
      matchReasons: [
        { code: 'visual', label: 'Visual match 94%' },
        { code: 'color', label: 'Matching navy color' },
      ],
      lostItem: {
        id: 'lost-1',
        userId: 'user-1',
        type: 'lost',
        title: 'Lost Navy Bottle',
        location: 'Central Library',
        category: 'bottle',
        imageUrl: null,
      },
      foundItem: {
        id: 'found-1',
        userId: 'user-2',
        type: 'found',
        title: 'Found Navy Flask',
        location: 'Central Library',
        category: 'bottle',
        imageUrl: null,
      },
    };

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MatchCard match={match} currentUserId="user-1" onDismiss={onDismiss} />
      </MemoryRouter>
    );

    expect(screen.getByText(/strong/i)).toBeInTheDocument();
    expect(screen.getByText('Visual match 94%')).toBeInTheDocument();
    expect(screen.getByText('Matching navy color')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^dismiss$/i }));
    await user.click(screen.getByRole('button', { name: /wrong color/i }));

    expect(onDismiss).toHaveBeenCalledWith('match-v2-1', 'wrong_color');
  });

  it('HandoffPanel shows 6-digit PIN for claimant and verifies PIN for finder', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ToastProvider>
        <HandoffPanel role="claimant" itemId="item-1" handoffCode="482913" />
      </ToastProvider>
    );

    expect(screen.getByTestId('handoff-pin')).toHaveTextContent('482913');
    expect(screen.getByText('Central Library')).toBeInTheDocument();

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse(200, { verified: true, item: { id: 'item-1', status: 'resolved' } })
    );
    const onVerified = vi.fn();

    rerender(
      <ToastProvider>
        <HandoffPanel role="finder" itemId="item-1" onVerified={onVerified} />
      </ToastProvider>
    );

    await user.type(screen.getByLabelText(/6-digit handoff pin/i), '482913');
    await user.click(screen.getByRole('button', { name: /verify handoff & resolve/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/items/item-1/confirm-handoff',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ code: '482913' }),
        })
      );
      expect(screen.getByText(/cryptographic handoff verified/i)).toBeInTheDocument();
      expect(onVerified).toHaveBeenCalledTimes(1);
    });
  });

  it('NotificationBell displays unread badge and marks all read', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const target = String(url);
      if (target.includes('/api/notifications/read-all') && init?.method === 'PATCH') {
        return mockJsonResponse(200, { ok: true });
      }
      if (target.includes('/api/notifications')) {
        return mockJsonResponse(200, {
          unreadCount: 2,
          notifications: [
            {
              id: 'n1',
              title: 'New match found',
              body: 'Check your bottle report',
              link: '/items/1',
              readAt: null,
              createdAt: '2026-12-26T10:00:00.000Z',
            },
            {
              id: 'n2',
              title: 'Claim submitted',
              body: 'Someone answered your question',
              link: '/items/2',
              readAt: null,
              createdAt: '2026-12-26T11:00:00.000Z',
            },
          ],
        });
      }
      return mockJsonResponse(404, { error: 'Not found' });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <NotificationBell user={{ id: 'u1', name: 'Alice' }} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('unread-badge')).toHaveTextContent('2');
    });

    await user.click(screen.getByRole('button', { name: /notifications/i }));
    expect(screen.getByText('New match found')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /mark all read/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/notifications/read-all',
        expect.objectContaining({ method: 'PATCH' })
      );
      expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();
    });
  });

  it('CampusZoneMap invokes onSelectZone when a zone is clicked', async () => {
    const onSelectZone = vi.fn();
    const user = userEvent.setup();

    render(
      <CampusZoneMap
        items={[
          { id: 'i1', zoneId: 'central_library', type: 'lost', status: 'open' },
          { id: 'i2', zoneId: 'central_library', type: 'found', status: 'open' },
        ]}
        selectedZoneId=""
        onSelectZone={onSelectZone}
      />
    );

    await user.click(
      screen.getByRole('button', { name: /central library: 1 lost, 1 found/i })
    );
    expect(onSelectZone).toHaveBeenCalledWith('central_library');
  });

  it('PosterModal renders LOST/FOUND flyer and QR element without crashing', async () => {
    render(
      <ToastProvider>
        <PosterModal
          item={{
            id: 'poster-item-123',
            type: 'lost',
            title: 'Lost Blue Hydroflask',
            location: 'Central Library',
            zoneId: 'central_library',
            imageUrl: null,
            createdAt: '2026-12-26T10:00:00.000Z',
          }}
          onClose={() => {}}
        />
      </ToastProvider>
    );

    expect(screen.getByText('Lost Blue Hydroflask')).toBeInTheDocument();
    expect(screen.getByText(/scan to claim on findit/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByAltText(/qr code to claim item on findit/i) ||
          screen.getByLabelText(/qr code loading/i)
      ).toBeInTheDocument();
    });
  });

  it('Navbar opens at most one EventSource SSE connection for desktop + mobile bells', async () => {
    const origEventSource = globalThis.EventSource;
    const ctorSpy = vi.fn().mockImplementation(function MockES() {
      this.close = vi.fn();
      this.onmessage = null;
      this.onerror = null;
    });
    globalThis.EventSource = ctorSpy;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('/api/auth/me')) {
        return mockJsonResponse(200, {
          user: { id: 'u-sse-1', name: 'Alice', email: 'alice@kiit.ac.in', role: 'student' },
        });
      }
      if (target.includes('/api/notifications')) {
        return mockJsonResponse(200, { unreadCount: 0, notifications: [] });
      }
      return mockJsonResponse(404, { error: 'Not found' });
    });

    try {
      render(
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter>
              <Navbar />
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      );

      await waitFor(() => {
        expect(ctorSpy).toHaveBeenCalledTimes(1);
      });
    } finally {
      globalThis.EventSource = origEventSource;
    }
  });
});
