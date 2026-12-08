import {
  CAPABILITY_DEFINITIONS,
  ROLE_CAPABILITIES,
  type StaffRole,
} from '@/features/admin/lib/staff-capabilities';
import TestAccountsPanel from '@/features/admin/components/TestAccountsPanel';

const ROLE_TITLE: Record<StaffRole, string> = {
  support: 'Support',
  finance: 'Finance',
  operations: 'Operations',
  engineering: 'Engineering',
  analyst: 'Analyst',
};

/**
 * The page a role lands on. It lists what the role holds, read from the
 * capability registry so the list cannot drift from what the server enforces,
 * and mounts the panels that already exist for those capabilities. A section is
 * listed here before its panel is built, and nothing on this page is sample data.
 */
export default function StaffRoleShell({ role }: { role: StaffRole }) {
  const capabilities = ROLE_CAPABILITIES[role];
  const sections = capabilities.map((name) => CAPABILITY_DEFINITIONS[name].description);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-10">
      <div>
        <h1 className="text-display">{ROLE_TITLE[role]}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Your part of the staff console. Each section below arrives as it is built; you only ever
          see what your role covers.
        </p>
      </div>

      <section aria-labelledby="staff-sections-title">
        <h2 id="staff-sections-title" className="text-h2 text-foreground">
          Sections for this role
        </h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {sections.map((description) => (
            <li key={description}>{description}</li>
          ))}
        </ul>
      </section>

      {capabilities.includes('test_account.manage') ? <TestAccountsPanel /> : null}
    </main>
  );
}
