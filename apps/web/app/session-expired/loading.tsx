import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import { RouteLoading } from '@shared/components/RouteLoading';

export default function SessionExpiredLoading() {
  return (
    <EntryPage>
      <EntryCard>
        <RouteLoading label="Restoring your session" inline />
      </EntryCard>
    </EntryPage>
  );
}
