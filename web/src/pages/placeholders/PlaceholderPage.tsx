import { Construction } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricMethodologyBadge } from "@/components/primitives/MetricMethodologyBadge";

interface PlaceholderPageProps {
  title: string;
  description: string;
  /** Ringkasan isi yang akan dibangun di Fase 5. */
  scope: string[];
}

/** Shell halaman Fase 5: judul + deskripsi + daftar scope; Global Filter sudah aktif di shell. */
export function PlaceholderPage({ title, description, scope }: PlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-balance">{title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground text-pretty">{description}</p>
        </div>
        <MetricMethodologyBadge />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Construction className="h-4 w-4" aria-hidden="true" />
            Sedang dibangun — Fase 5
          </CardTitle>
          <CardDescription>
            Kerangka halaman dan filter global sudah aktif. Grafik dan tabel mendalam menyusul pada Fase 5.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {scope.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
