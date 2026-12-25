import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import { RouteLoading } from '@shared/components/RouteLoading';

export default function GitHubConnectLoading() {
  return (
    <EntryPage>
      <EntryCard>
        <RouteLoading label="Checking the GitHub connection request" inline />
      </EntryCard>
    </EntryPage>
  );
}
