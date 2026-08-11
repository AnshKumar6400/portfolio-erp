import { PageSkeleton } from '@/components/ui/skeletons';

// Default streaming fallback for app routes without their own loading.tsx.
export default function Loading() {
  return <PageSkeleton />;
}
