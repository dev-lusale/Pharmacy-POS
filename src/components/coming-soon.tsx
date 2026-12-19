import { Card, PageHeader, Badge } from "@/components/ui";

/** Honest placeholder for sections on the roadmap. Shows what is planned and when, with no fake controls. */
export function ComingSoon({
  title,
  description,
  phase,
  planned,
}: {
  title: string;
  description: string;
  phase: string;
  planned: string[];
}) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone="warn">Not built yet</Badge>
          <span className="text-sm text-muted">Planned for {phase}</span>
        </div>
        <p className="mt-4 text-sm font-medium text-ink">What this section will include</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted">
          {planned.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
