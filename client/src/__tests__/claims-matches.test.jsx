import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ContactRevealCard } from '../components/ContactRevealCard.jsx';
import { ToastProvider } from '../components/ToastProvider.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { DashboardPage } from '../pages/DashboardPage.jsx';
import { ItemDetailPage } from '../pages/ItemDetailPage.jsx';

function mockJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  };
}

describe('ContactRevealCard privacy gate', () => {
  it('never renders email for pending or rejected claims', () => {
    const contact = { name: 'Finder User', email: 'secret@kiit.ac.in' };

    const { rerender } = render(
      <ContactRevealCard claimStatus="pending" contact={contact} />
    );
    expect(screen.queryByText('secret@kiit.ac.in')).not.toBeInTheDocument();

    rerender(<ContactRevealCard claimStatus="rejected" contact={contact} />);
    expect(screen.queryByText('secret@kiit.ac.in')).not.toBeInTheDocument();
  });

  it('renders email when claim status is approved', () => {
    const contact = { name: 'Finder User', email: 'approved@kiit.ac.in' };

    render(<ContactRevealCard claimStatus="approved" contact={contact} />);
    expect(screen.getByText('approved@kiit.ac.in')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /email/i })).toHaveAttribute(
      'href',
      'mailto:approved@kiit.ac.in'
    );
  });
});

describe('Dashboard matches dismiss flow', () => {
  it('calls PATCH /api/matches/:id with dismissed and removes the card', async () => {
    const matchFixture = {
      id: 'match-uuid-1',
      similarityScore: 0.92,
      status: 'suggested',
      lostItem: {
        id: 'lost-1',
        userId: 'user-1',
        type: 'lost',
        title: 'Lost Black Earbuds',
        location: 'Central Library',
        category: 'electronics',
        imageUrl: null,
      },
      foundItem: {
        id: 'found-1',
        userId: 'user-2',
        type: 'found',
        title: 'Found Earbuds Case',
        location: 'Library Lobby',
        category: 'electronics',
        imageUrl: null,
      },
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const target = String(url);
      if (target.includes('/api/auth/me')) {
        return mockJsonResponse(200, {
          user: { id: 'user-1', name: 'Alice', email: 'alice@kiit.ac.in', avatarUrl: null },
        });
      }
      if (target.includes('/api/matches/match-uuid-1') && init?.method === 'PATCH') {
        return mockJsonResponse(200, {
          match: { ...matchFixture, status: 'dismissed' },
        });
      }
      if (target.includes('/api/matches')) {
        return mockJsonResponse(200, { matches: [matchFixture] });
      }
      return mockJsonResponse(404, { error: 'Not found' });
    });

    const user = userEvent.setup();
    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/dashboard?tab=matches']}>
            <DashboardPage />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Possible match · 92% score')).toBeInTheDocument();
      expect(screen.getByText('Found Earbuds Case')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^dismiss$/i }));
    await user.click(screen.getByRole('button', { name: /^skip$/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/matches/match-uuid-1',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ status: 'dismissed' }),
        })
      );
      expect(screen.queryByText('Found Earbuds Case')).not.toBeInTheDocument();
      expect(screen.getByText(/no ai matches yet/i)).toBeInTheDocument();
    });
  });
});

describe('ItemDetailPage claimant status persistence', () => {
  function renderItemDetail(claimFixture) {
    const itemFixture = {
      id: 'found-item-1',
      userId: 'finder-1',
      type: 'found',
      status: claimFixture?.status === 'approved' ? 'claimed' : 'open',
      title: 'Found Student ID Card',
      description: 'Found near Campus 15 entrance',
      category: 'id_card',
      location: 'Campus 15',
      imageUrl: null,
      verificationQuestion: 'What is the last 4 digits of the roll number?',
      createdAt: new Date().toISOString(),
      user: { id: 'finder-1', name: 'Finder Bob', avatarUrl: null },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('/api/auth/me')) {
        return mockJsonResponse(200, {
          user: { id: 'claimant-1', name: 'Alice', email: 'alice@kiit.ac.in', avatarUrl: null },
        });
      }
      if (target.includes('/api/items/found-item-1')) {
        return mockJsonResponse(200, { item: itemFixture });
      }
      if (target.includes('/api/claims/mine')) {
        return mockJsonResponse(200, { claims: claimFixture ? [claimFixture] : [] });
      }
      return mockJsonResponse(404, { error: 'Not found' });
    });

    return render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/items/found-item-1']}>
            <Routes>
              <Route path="/items/:id" element={<ItemDetailPage />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );
  }

  it('renders Claim Pending Review card instead of ClaimForm when pending claim exists', async () => {
    renderItemDetail({
      id: 'claim-1',
      itemId: 'found-item-1',
      status: 'pending',
      answer: 'Last digits are 3473',
      createdAt: new Date().toISOString(),
    });

    await waitFor(() => {
      expect(screen.getByText('Claim Pending Review')).toBeInTheDocument();
      expect(screen.getByText('Last digits are 3473')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /submit claim/i })).not.toBeInTheDocument();
  });

  it('renders ContactRevealCard when claimant has an approved claim', async () => {
    renderItemDetail({
      id: 'claim-2',
      itemId: 'found-item-1',
      status: 'approved',
      answer: 'Last digits are 3473',
      createdAt: new Date().toISOString(),
      item: {
        id: 'found-item-1',
        title: 'Found Student ID Card',
        user: { id: 'finder-1', name: 'Finder Bob', email: 'bob@kiit.ac.in' },
      },
    });

    await waitFor(() => {
      expect(screen.getByText('bob@kiit.ac.in')).toBeInTheDocument();
    });
  });

  it('shows rejected notice and ClaimForm when previous claim was rejected', async () => {
    renderItemDetail({
      id: 'claim-3',
      itemId: 'found-item-1',
      status: 'rejected',
      answer: 'Wrong guess',
      createdAt: new Date().toISOString(),
    });

    await waitFor(() => {
      expect(screen.getByText(/previous claim attempt was rejected/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /submit claim/i })).toBeInTheDocument();
    });
  });
});
