import { strandedLeafRecovery } from '../strandedLeaf';

const rows = [
  { id: 'q1', role: 'user' as const, parentId: null, createdAt: '2026-12-13T10:00:00.000Z' },
  { id: 'a1', role: 'assistant' as const, parentId: 'q1', createdAt: '2026-12-13T10:00:01.000Z' },
  { id: 'q2', role: 'user' as const, parentId: 'a1', createdAt: '2026-12-13T10:00:02.000Z' },
  { id: 'a2', role: 'assistant' as const, parentId: 'q2', createdAt: '2026-12-13T10:00:03.000Z' },
];

describe('strandedLeafRecovery', () => {
  it('puts a leaf left on an answered question back at the end of its newest answer', () => {
    expect(strandedLeafRecovery(rows, 'q1')).toBe('a2');
  });

  it('picks the newest answer when the question has several', () => {
    const withVersion = [
      ...rows,
      {
        id: 'a1b',
        role: 'assistant' as const,
        parentId: 'q1',
        createdAt: '2026-12-13T11:00:00.000Z',
      },
    ];
    expect(strandedLeafRecovery(withVersion, 'q1')).toBe('a1b');
  });

  it('leaves a question with no answer, an answer leaf and a missing leaf alone', () => {
    expect(
      strandedLeafRecovery(
        [{ id: 'q9', role: 'user', parentId: null, createdAt: '2026-12-13T10:00:00.000Z' }],
        'q9',
      ),
    ).toBeNull();
    expect(strandedLeafRecovery(rows, 'a2')).toBeNull();
    expect(strandedLeafRecovery(rows, null)).toBeNull();
    expect(strandedLeafRecovery(rows, 'gone')).toBeNull();
  });
});
