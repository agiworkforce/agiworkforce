import {
  ApprovalScenePreview,
  MemoryScenePreview,
  ProjectScenePreview,
  ResearchScenePreview,
} from './app-preview/ScenePreviews';

export function AgentRunWindow() {
  return <ApprovalScenePreview />;
}

export function ResearchWindow() {
  return <ResearchScenePreview />;
}

export function MemoryWindow() {
  return <MemoryScenePreview />;
}

export function ProjectWindow() {
  return <ProjectScenePreview />;
}
