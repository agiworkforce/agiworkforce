import { describe, expect, it } from 'vitest';

import { loadProjectContext, type ProjectContextDb } from './project-context-service';

function recordingDb(): { db: ProjectContextDb; sql: string[] } {
  const sql: string[] = [];
  const db: ProjectContextDb = {
    async query<T>(text: string): Promise<T[]> {
      sql.push(text);
      if (text.includes('from user_projects')) {
        return [{ id: 'project-1', name: 'Project', description: null, instructions: null }] as T[];
      }
      return [];
    },
  };
  return { db, sql };
}

describe('project sibling-chat recall', () => {
  it('never offers an agent conversation as a sibling chat', async () => {
    const { db, sql } = recordingDb();

    await loadProjectContext(db, {
      projectId: 'project-1',
      userId: 'user-1',
      organizationId: null,
      currentConversationId: 'conversation-1',
    });

    const siblingQuery = sql.find((text) => text.includes('sibling_candidates'));
    expect(siblingQuery).toBeDefined();
    expect(siblingQuery).toMatch(/c\.agent_id is null/);
  });
});
