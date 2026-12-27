import { CodeLoadingFrame } from '@/features/code/components/CodeLoadingFrame';
import { RouteLoading } from '@shared/components/RouteLoading';

/** The first row and the list stay where they are while Code is on its way. */
export default function CodeLoading() {
  return (
    <CodeLoadingFrame>
      <RouteLoading label="Loading Code" />
    </CodeLoadingFrame>
  );
}
