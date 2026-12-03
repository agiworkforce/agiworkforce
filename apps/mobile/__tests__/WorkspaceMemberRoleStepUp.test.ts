import { updateWorkspaceMemberRole } from '@/src/features/team/service';

const mockPatch = jest.fn();
jest.mock('@/services/api', () => ({
  api: { patch: (...args: unknown[]) => mockPatch(...args) },
}));

beforeEach(() => {
  mockPatch.mockReset().mockResolvedValue({});
});

test('a role change carries the step-up proof the caller obtained', async () => {
  await updateWorkspaceMemberRole('org-1:user-9', 'admin', { 'x-step-up-token': 'fresh-proof' });

  expect(mockPatch).toHaveBeenCalledWith(
    '/api/settings/team/org-1%3Auser-9',
    { role: 'admin' },
    { headers: { 'x-step-up-token': 'fresh-proof' } },
  );
});
