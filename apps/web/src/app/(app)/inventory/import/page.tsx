import { Button } from '@/components/ui/button';
import { requireRole } from '@/lib/auth';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { InventoryHero } from '../_components/inventory-hero';
import { InventoryImportClient } from './_InventoryImportClient';

export const metadata = { title: 'Import inventory' };

export default async function InventoryImportPage() {
  await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/inventory'));

  return (
    <div className="space-y-6">
      <InventoryHero
        eyebrow="Inventory · Import"
        title="Import inventory"
        description="Upload an invoice PDF, review the suggested item names, then confirm to add stock."
        actions={
          <Button
            asChild
            variant="outline"
            size="sm"
            className="border-white/15 bg-white/10 text-white hover:bg-white/20 hover:text-white"
          >
            <Link href="/inventory">
              <ChevronLeft className="size-4" />
              Back to inventory
            </Link>
          </Button>
        }
      />

      <InventoryImportClient />
    </div>
  );
}
