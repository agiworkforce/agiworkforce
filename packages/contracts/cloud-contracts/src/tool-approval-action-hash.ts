import { z } from 'zod';

// SHA-256 over the paused checkpoint and the exact call (name and arguments),
// sent with the approval request and returned with the decision.
export const ToolApprovalActionHashSchema = z.string().regex(/^[0-9a-f]{64}$/);
