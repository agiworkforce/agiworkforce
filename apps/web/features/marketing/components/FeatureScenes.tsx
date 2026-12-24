import {
  ApprovalScenePreview,
  ArtifactScenePreview,
  ComposerScenePreview,
  MemoryScenePreview,
  ProjectScenePreview,
  ResearchScenePreview,
} from './app-preview/ScenePreviews';
import { AgentRunScenePreview } from './app-preview/WorkScenePreviews';

export function AgentRunWindow() {
  return <ApprovalScenePreview />;
}

export function AgiWorkRunWindow() {
  return <AgentRunScenePreview />;
}

export function ArtifactsWindow() {
  return <ArtifactScenePreview />;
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

export function ComposerWindow() {
  return <ComposerScenePreview />;
}
