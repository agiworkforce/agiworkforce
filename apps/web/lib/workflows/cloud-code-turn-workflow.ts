import 'server-only';

import type { CloudCodeTurnWorkflowInput } from './cloud-code-turn-workflow-input';
import { executeCloudCodeTurnInvocation } from './steps/execute-cloud-code-turn';

// Workflow mode bundles this module for a VM without Node built-ins; the turn's
// logging and queries live in the step, and start() rejects a function that
// lacks the directive.
export async function cloudCodeTurnWorkflow(rawInput: CloudCodeTurnWorkflowInput): Promise<void> {
  'use workflow';

  await executeCloudCodeTurnInvocation(rawInput);
}
