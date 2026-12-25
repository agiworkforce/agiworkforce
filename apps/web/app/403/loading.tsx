import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import { RouteLoading } from '@shared/components/RouteLoading';

export default function ForbiddenLoading() {
  return (
    <EntryPage>
      <EntryCard>
        <RouteLoading label="Loading" inline />
      </EntryCard>
    </EntryPage>
  );
}
