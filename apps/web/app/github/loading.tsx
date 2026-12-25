import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import { RouteLoading } from '@shared/components/RouteLoading';

export default function GitHubLoading() {
  return (
    <EntryPage>
      <EntryCard>
        <RouteLoading label="Loading GitHub connection" inline />
      </EntryCard>
    </EntryPage>
  );
}
