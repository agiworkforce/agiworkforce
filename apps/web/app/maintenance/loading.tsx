import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import { RouteLoading } from '@shared/components/RouteLoading';

export default function MaintenanceLoading() {
  return (
    <EntryPage>
      <EntryCard>
        <RouteLoading label="Loading maintenance status" inline />
      </EntryCard>
    </EntryPage>
  );
}
