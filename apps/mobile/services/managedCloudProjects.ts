import {
  createManagedCloudProjectsClient,
  type ManagedCloudProjectsTransportRequest,
} from '@agiworkforce/cloud-contracts';
import { api } from './api';
import { workspaceRequest, type WorkspaceScope } from './workspaceScope';

function requestJsonIn(scope: WorkspaceScope) {
  const [pinned] = workspaceRequest(scope);
  return async (request: ManagedCloudProjectsTransportRequest): Promise<unknown> => {
    const options: [{ headers?: Record<string, string>; signal?: AbortSignal }?] =
      pinned || request.signal
        ? [{ ...pinned, ...(request.signal ? { signal: request.signal } : {}) }]
        : [];
    switch (request.method) {
      case 'GET':
        return api.get<unknown>(request.path, ...options);
      case 'POST':
        return api.post<unknown>(request.path, request.body, ...options);
      case 'PUT':
        return api.put<unknown>(request.path, request.body, ...options);
      case 'DELETE':
        return api.delete<unknown>(request.path, ...options);
    }
  };
}

export const managedCloudProjects = createManagedCloudProjectsClient({
  requestJson: requestJsonIn(null),
});

export function managedCloudProjectsIn(scope: WorkspaceScope) {
  return createManagedCloudProjectsClient({ requestJson: requestJsonIn(scope) });
}
