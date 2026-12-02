import { ADMIN, SITE } from "@aihot/site";
import { useState } from "react";
import type { Route } from "./+types/settings";
import type { AdminSettings } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Input, ReasonDialog } from "../../features/admin/ui";


export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminSettings>(request, "/api/admin/settings");
}

export const meta: Route.MetaFunction = () => [{ title: `Configurações · Painel do ${SITE.name}` }];

function DailyScheduleCard({ schedule }: { schedule: AdminSettings["dailySchedule"] }) {
  const { run, pending } = useAdminAction();
  const [first, setFirst] = useState(schedule.first);
  const [refresh, setRefresh] = useState(schedule.refresh.join(", "));
  const list = refresh.split(/[,\s]+/).filter(Boolean);
  const changed = first !== schedule.first || list.join(",") !== schedule.refresh.join(",");
  return (
    <Card title="Horários do resumo diário">
      <div className="space-y-4 text-ui-label-lg">
        <label className="block">
          <span className="font-medium text-ink">Primeiro resumo do dia</span>
          <Input type="time" value={first} onChange={(e) => setFirst(e.target.value)} className="mt-1.5 w-32" />
          <span className="mt-1 block text-ui-caption-lg text-ink-4">Cobre as 24 horas até este horário (Brasília).</span>
        </label>
        <label className="block">
          <span className="font-medium text-ink">Atualizações ao longo do dia</span>
          <Input value={refresh} onChange={(e) => setRefresh(e.target.value)} placeholder="12:00, 18:00, 22:00" className="mt-1.5 w-full" />
          <span className="mt-1 block text-ui-caption-lg text-ink-4">Em cada horário, o resumo do dia é refeito incluindo o que saiu até ali. Separe por vírgula; deixe vazio para não atualizar.</span>
        </label>
        <Button
          size="sm"
          disabled={!changed}
          busy={pending === "daily-schedule"}
          onClick={() => run("PUT", "/api/admin/settings/daily-schedule", { first, refresh: list }, { label: "daily-schedule", success: "Horários do resumo diário salvos" })}
        >
          Salvar horários
        </Button>
      </div>
    </Card>
  );
}

function BudgetRow({ b }: { b: AdminSettings["budgets"][number] }) {
  const { run, pending } = useAdminAction();
  const [v, setV] = useState({ perMinute: b.per_minute, perHour: b.per_hour, perDay: b.per_day });
  const [open, setOpen] = useState(false);
  const changed = v.perMinute !== b.per_minute || v.perHour !== b.per_hour || v.perDay !== b.per_day;
  return (
    <tr className="border-b border-line/70 last:border-0">
      <td className="px-3 py-2 font-mono text-ui-caption-lg">{b.service}</td>
      {(["perMinute", "perHour", "perDay"] as const).map((k) => (
        <td key={k} className="px-3 py-2">
          <Input type="number" min={0} className="!w-24 !py-1 text-right" value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} />
        </td>
      ))}
      <td className="num px-3 py-2 text-right text-ink-3">{num(b.used_hour)} / {num(b.used_day)}</td>
      <td className="px-3 py-2 text-right">
        <Button size="sm" tone="primary" disabled={!changed} onClick={() => setOpen(true)}>Salvar</Button>
        <ReasonDialog
          open={open}
          title={`Ajustar o limite de requisições de ${b.service}`}
          description={`O limite é um disjuntor das requisições pagas: passando dele, as requisições pausam e são retentadas por janela. 0 desativa este serviço na hora. ${ADMIN?.budgetNote ?? ""}`}
          confirmLabel="Salvar"
          busy={pending === "budget"}
          onClose={() => setOpen(false)}
          onSubmit={async (reason) => (await run("PUT", `/api/admin/budgets/${encodeURIComponent(b.service)}`, { ...v, reason }, { label: "budget", success: "Limite atualizado" })) !== null}
        />
      </td>
    </tr>
  );
}

function TargetToggle({ t }: { t: AdminSettings["targets"][number] }) {
  const { run, pending } = useAdminAction();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" tone={t.enabled ? "danger" : "primary"} onClick={() => setOpen(true)}>{t.enabled ? "Desativar" : "Ativar"}</Button>
      <ReasonDialog
        open={open}
        title={`${t.enabled ? "Desativar" : "Ativar"}: ${t.note ?? t.key}`}
        description={t.enabled ? "Desativado, novas notificações não vão mais para este grupo." : "O horário de ativação é registrado: conteúdo anterior não é enviado depois. Em desenvolvimento e ensaio nada é enviado de verdade, mesmo ativado."}
        danger={t.enabled}
        confirmLabel={t.enabled ? "Desativar" : "Ativar"}
        busy={pending === "target"}
        onClose={() => setOpen(false)}
        onSubmit={async (reason) => (await run("POST", `/api/admin/notify-targets/${encodeURIComponent(t.key)}`, { enabled: !t.enabled, reason }, { label: "target", success: "Atualizado" })) !== null}
      />
    </>
  );
}

export default function SettingsAdmin({ loaderData: s }: Route.ComponentProps) {
  return (
    <AdminPage title="Configurações" subtitle="Configurações de operação que dá para trocar sem mexer no código. Toda alteração vai para a auditoria.">
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Destinos de notificação" pad={false}>
          <DataTable
            rows={s.targets}
            rowKey={(t) => t.key}
            columns={[
              { key: "k", label: "Destino", render: (t) => <div><div className="font-medium text-ink">{t.note ?? t.key}</div><div className="font-mono text-ui-caption-md text-ink-4">{t.key} · {t.config_ref}</div></div> },
              { key: "e", label: "Status", render: (t) => (t.enabled ? <Badge tone="ok">Ativo desde {bj(t.enabled_at)}</Badge> : <Badge>Desativado</Badge>) },
              { key: "d", label: "Envios em 7 dias", align: "right", render: (t) => num(t.deliveries_7d) },
              { key: "a", label: "", align: "right", render: (t) => <TargetToggle t={t} /> },
            ]}
          />
        </Card>
        <DailyScheduleCard schedule={s.dailySchedule} />
      </div>
      <Card className="mt-5" title="Limites de requisições pagas" right={<span>Usado: última 1 hora / últimas 24 horas</span>} pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-ui-label">
            <thead>
              <tr className="border-b border-line text-left text-ui-caption text-ink-3">
                <th className="px-3 py-2 font-medium">Serviço</th>
                <th className="px-3 py-2 font-medium">Por minuto</th>
                <th className="px-3 py-2 font-medium">Por hora</th>
                <th className="px-3 py-2 font-medium">Por dia</th>
                <th className="px-3 py-2 text-right font-medium">Usado</th>
                <th />
              </tr>
            </thead>
            <tbody>{s.budgets.map((b) => <BudgetRow key={`${b.service}-${b.updated_at}`} b={b} />)}</tbody>
          </table>
        </div>
      </Card>
    </AdminPage>
  );
}
