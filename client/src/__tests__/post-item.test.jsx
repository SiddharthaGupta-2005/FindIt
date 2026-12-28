import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components/ToastProvider.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { ItemDetailPage } from '../pages/ItemDetailPage.jsx';
import { PostItemPage } from '../pages/PostItemPage.jsx';

function mockJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  };
}

function renderPostPage() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/post']}>
        <Routes>
          <Route path="/post" element={<PostItemPage />} />
          <Route path="/items/:id" element={<div>Item Detail Destination</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

describe('PostItemPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('requires verificationQuestion when Found is selected and blocks submit when blank', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup({ delay: null });
    renderPostPage();

    await user.click(screen.getByRole('button', { name: /^found$/i }));
    await user.type(screen.getByLabelText(/title/i), 'Found Black Wallet');
    await user.type(screen.getByLabelText(/location/i), 'Main Gate');
    await user.type(
      screen.getByLabelText(/description/i),
      'Black leather wallet found on security bench'
    );

    await user.click(screen.getByRole('button', { name: /post item/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/verification question is required for found items/i)
      ).toBeInTheDocument();
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('allows posting a Lost item without verificationQuestion', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse(201, {
        item: {
          id: 'new-item-123',
          type: 'lost',
          title: 'Lost Keys',
        },
      })
    );
    const user = userEvent.setup({ delay: null });
    renderPostPage();

    expect(screen.queryByLabelText(/verification question/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/title/i), 'Lost Keys');
    await user.type(screen.getByLabelText(/location/i), 'Campus Cafe');
    await user.type(
      screen.getByLabelText(/description/i),
      'Silver keyring with three brass keys'
    );
    await user.click(screen.getByRole('button', { name: /post item/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Item Detail Destination')).toBeInTheDocument();
    });
  });

  it('rejects non-image MIME types and files over 4 MB before calling the API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    renderPostPage();

    const fileInput = screen.getByLabelText(/photo \(optional\)/i);

    const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [textFile] } });

    await waitFor(() => {
      expect(
        screen.getByText(/only jpeg, png, and webp images are allowed/i)
      ).toBeInTheDocument();
    });

    const largeBytes = new Uint8Array(Math.ceil(4.5 * 1024 * 1024));
    const largeImage = new File([largeBytes], 'huge.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [largeImage] } });

    await waitFor(() => {
      expect(screen.getByText(/image must be 4 mb or smaller/i)).toBeInTheDocument();
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('pre-selects Found, category, and location from query params', () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/post?type=found&category=bottle&location=Library']}>
          <Routes>
            <Route path="/post" element={<PostItemPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    expect(screen.getByRole('button', { name: /^found$/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByLabelText(/category/i)).toHaveValue('bottle');
    expect(screen.getByLabelText(/location/i)).toHaveValue('Library');
    expect(screen.getByLabelText(/verification question/i)).toBeInTheDocument();
  });

  it('renders linked lost-item banner when lostItemId is present and clears it on Unlink', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/post?type=found&lostItemId=lost-999']}>
          <Routes>
            <Route path="/post" element={<PostItemPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    expect(
      screen.getByText(/linked directly to the selected lost item report/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /unlink/i }));

    expect(
      screen.queryByText(/linked directly to the selected lost item report/i)
    ).not.toBeInTheDocument();
  });

  it('handles dropping a photo file onto the photo dropzone and applies validation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock-preview');
    URL.revokeObjectURL = vi.fn();

    try {
      renderPostPage();
      const dropzone = screen.getByTestId('photo-dropzone');

      const dragOverEvent = new Event('dragover', { bubbles: true, cancelable: true });
      dropzone.dispatchEvent(dragOverEvent);
      expect(dragOverEvent.defaultPrevented).toBe(true);

      const imageFile = new File([new Uint8Array([137, 80, 78, 71])], 'dropped.png', {
        type: 'image/png',
      });
      fireEvent.drop(dropzone, { dataTransfer: { files: [imageFile] } });

      await waitFor(() => {
        expect(screen.getByText('dropped.png')).toBeInTheDocument();
        expect(screen.getByText(/· location data removed/i)).toBeInTheDocument();
      });

      const badFile = new File(['bad'], 'note.txt', { type: 'text/plain' });
      fireEvent.drop(dropzone, { dataTransfer: { files: [badFile] } });

      await waitFor(() => {
        expect(
          screen.getByText(/only jpeg, png, and webp images are allowed/i)
        ).toBeInTheDocument();
      });

      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});

describe('ItemDetailPage lost-item I found this action', () => {
  it('renders I found this link to /post?type=found with pre-filled category and location', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes('/api/auth/me')) {
        return mockJsonResponse(401, { error: 'Authentication required' });
      }
      if (target.includes('/api/items/lost-123')) {
        return mockJsonResponse(200, {
          item: {
            id: 'lost-123',
            userId: 'owner-1',
            type: 'lost',
            status: 'open',
            title: 'Black Earphone',
            description: 'Black wired USB-C earphones',
            category: 'electronics',
            location: 'Campus 25, B Block',
            imageUrl: null,
            createdAt: '2026-12-26T10:00:00.000Z',
            user: { id: 'owner-1', name: 'Siddhartha', avatarUrl: null },
          },
        });
      }
      return mockJsonResponse(404, { error: 'Not found' });
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/items/lost-123']}>
            <Routes>
              <Route path="/items/:id" element={<ItemDetailPage />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    await waitFor(() => {
      const cta = screen.getByRole('link', { name: /i found this/i });
      expect(cta).toBeInTheDocument();
      expect(cta).toHaveAttribute(
        'href',
        '/post?type=found&lostItemId=lost-123&category=electronics&location=Campus+25%2C+B+Block'
      );
    });
  });
});
