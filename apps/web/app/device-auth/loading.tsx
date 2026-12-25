import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import { RouteLoading } from '@shared/components/RouteLoading';

export default function Loading() {
  return (
    <EntryPage>
      <EntryCard>
        <RouteLoading label="Loading device authorization" inline />
      </EntryCard>
    </EntryPage>
  );
}
