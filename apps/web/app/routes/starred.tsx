import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import type { ItemAvailability } from "@aihot/contracts/site";
import { shortAddresses } from "@aihot/contracts/addresses";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/starred";
import { Collapse } from "../components/ui/Presence";
import { edgeTtl } from "../lib/api.server";
import { useHydrated } from "../lib/hydration";
import { pageMeta } from "../lib/seo";
import type { StarredItem } from "@aihot/contracts/sync";
import { exportBundle, importBundle, ImportError, removeStar, restoreStar, useStarred, type ImportReport } from "../lib/local-state";
import { fullDateTime } from "../lib/format";
import { IconBookmark, IconDownload, IconClose } from "../components/icons";
import { readSnapshot, restoreAnchor, useSaveOnLeave } from "../lib/restore";
import { PhoneBar } from "../components/shell/PhoneBar";
import type { Screen } from "../components/shell/screens";
import { webModules } from "../site-modules";
import { Link } from "../lib/link";
import { apiIn, L, localeOf, translator, useLocale, useT, type Text, type Translate } from "../lib/i18n";

export const handle: Screen = { tab: "me", name: L("Salvos", "Saved") };

export function headers() {
  return edgeTtl(300);
}

export function meta({ location }: Route.MetaArgs) {
  const locale = localeOf(location.pathname);
  const t = translator(locale);
  return pageMeta({ locale, title: t("Meus salvos", "Saved"), description: t(`Itens do ${SITE.name} salvos, para ler depois ou rever.`, `What you've saved on ${SITE.name}, to read later or come back to.`), path: "/starred", noindex: true });
}

const BACK = { to: "/more", label: L("Meu", "Me") };
const items = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

function reportText(r: ImportReport, t: Translate): string {
  const parts = [t(`${r.starredAdded} salvos adicionados`, `${items(r.starredAdded)} saved`), t(`${r.readAdded} registros de leitura`, `${items(r.readAdded)} marked read`)];
  if (r.starredSkipped || r.readSkipped) parts.push(t(`${r.starredSkipped + r.readSkipped} não importados (acima do limite ou formato errado)`, `${items(r.starredSkipped + r.readSkipped)} not imported (over the limit or in the wrong format)`));
  if (r.themeApplied) parts.push(t("tema claro/escuro importado aplicado", "appearance setting applied"));
  if (r.fontApplied) parts.push(t("fonte importada aplicada", "font setting applied"));
  if (r.readFailed) parts.push(t("os registros de leitura não puderam ser salvos (armazenamento do navegador cheio ou indisponível)", "read history couldn't be saved (browser storage is full or unavailable)"));
  return parts.join(t(", ", ", "));
}

export default function StarredPage() {
  const t = useT();
  const locale = useLocale();
  const starred = useStarred();
  const mounted = useHydrated();
  const [availability, setAvailability] = useState<Record<string, ItemAvailability>>({});
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // A row taken out here stays where it was, faded, for as long as the reader is on this page: pressing its
  // bookmark again puts it back as it was. It is gone the next time the page opens.
  const [removed, setRemoved] = useState<Array<{ item: StarredItem; index: number }>>([]);
  const rows = useMemo(() => {
    const list = starred.map((item) => ({ item, on: true }));
    for (const r of [...removed].sort((a, b) => a.index - b.index)) {
      if (!starred.some((s) => s.id === r.item.id)) list.splice(Math.min(r.index, list.length), 0, { item: r.item, on: false });
    }
    return list;
  }, [starred, removed]);
  const unstar = (item: StarredItem, index: number) => {
    setRemoved((rs) => [...rs.filter((r) => r.item.id !== item.id), { item, index }]);
    removeStar(item.id);
  };
  // Put back, its bookmark bumps as it does on a card.
  const [bumped, setBumped] = useState<Record<string, number>>({});
  const restar = (item: StarredItem) => {
    if (restoreStar(item)) {
      setRemoved((rs) => rs.filter((r) => r.item.id !== item.id));
      setBumped((b) => ({ ...b, [item.id]: (b[item.id] ?? 0) + 1 }));
    }
    else setNotice({ kind: "error", text: t("Não deu para restaurar os salvos: o limite de 500 foi atingido, ou o armazenamento do navegador não está disponível.", "Couldn't put it back: Saved is full (500 items), or browser storage isn't available.") });
  };

  const starredIds = starred.map((s) => s.id).join(",");
  const checked = useRef(new Set<string>());
  const localeRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    localeRequest.current = controller;
    checked.current = new Set();
    setAvailability({});
    return () => controller.abort();
  }, [locale]);

  useEffect(() => {
    if (!mounted || !starredIds) return;
    const signal = localeRequest.current!.signal;
    const fetched = checked.current;
    const ids = starredIds.split(",").filter((id) => !fetched.has(id));
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100);
      for (const id of batch) fetched.add(id);
      void fetch(apiIn(`/items/availability?ids=${encodeURIComponent(batch.join(","))}`, locale), { signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status));
          const part = await res.json() as Record<string, ItemAvailability>;
          if (!signal.aborted) setAvailability((old) => ({ ...old, ...part }));
        }).catch(() => {
          for (const id of batch) fetched.delete(id);
        });
    }
  }, [mounted, starredIds, locale]);

  // Back from an item: the list renders only after mounting (it lives in this browser), so the
  // position comes back once it is there, by the same card anchor the other lists use.
  const historyKey = useLocation().key;
  useLayoutEffect(() => {
    if (!mounted || starred.length === 0) return;
    const snap = readSnapshot<null>(historyKey);
    if (snap) restoreAnchor(snap.anchor, snap.scrollY);
  }, [mounted, historyKey]);
  useSaveOnLeave(historyKey, () => null);

  const doExport = () => {
    const blob = new Blob([JSON.stringify(exportBundle(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${SITE.mcpPrefix}-local-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const report = importBundle(await file.text());
      setNotice({ kind: report.readFailed ? "error" : "ok", text: t(`Importação concluída: ${reportText(report, t)}`, `Import complete: ${reportText(report, t)}.`) });
    } catch (e) {
      setNotice({ kind: "error", text: e instanceof ImportError ? t(e.reason) : t(e instanceof Error ? e.message : "Falha na importação", "Import failed.") });
    }
  };

  // Imports from elsewhere that the site's modules offer.
  const importFrom = (run: () => Promise<{ ok: boolean; text: Text }>) =>
    run().then(
      (r) => setNotice({ kind: r.ok ? "ok" : "error", text: t(r.text) }),
      (err: Error) => setNotice({ kind: "error", text: err.message }),
    );
  // A module's import named in Chinese only (its site was Chinese only) stays off English pages.
  const imports = webModules().flatMap((m) => m.starredImports ?? []).filter((i) => locale === "zh" || typeof i.label !== "string");

  const action = "inline-flex min-h-11 items-center text-ui-caption-lg text-ink-3 transition-colors hover:text-accent lg:min-h-0 touch:min-h-11";
  const Account = webModules().find((m) => m.account)?.account;
  const localNote = <p className="rounded-tile border border-line bg-surface px-4 py-2.5 text-ui-caption-lg text-ink-3">{t("Sem login: os salvos ficam guardados neste navegador; se você limpar os dados do navegador ou trocar de aparelho, eles não vão junto. Antes de trocar, exporte um backup.", "No sign-in needed: saved items are kept in this browser. They don't carry over if you clear browser data or switch devices, so export a backup before you switch.")}</p>;
  return (
    <div className="pb-12">
      <PhoneBar back={BACK} title={t("Salvos", "Saved")} />
      <header className="flex flex-col gap-2 pb-4 pt-3 sm:flex-row sm:items-start sm:justify-between lg:pt-1">
        <div>
          <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">{t("Salvos", "Saved")}</h1>
          <p className="mt-1.5 text-ui-label text-ink-3">{t(`Itens do ${SITE.name} salvos, para ler depois ou rever.`, `What you've saved on ${SITE.name}, to read later or come back to.`)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:pt-1.5">
          {imports.map((i) => (
            <button key={t(i.label)} type="button" onClick={() => importFrom(i.run)} className={action}>
              {t(i.label)}
            </button>
          ))}
          <button type="button" onClick={() => fileRef.current?.click()} className={action}>
            {t("Importar arquivo", "Import file")}
          </button>
          {mounted && starred.length > 0 && (
            <button type="button" onClick={doExport} className={`${action} inline-flex items-center gap-1`}>
              {t(<><IconDownload size={13} /> Exportar</>, <><IconDownload size={13} /> Export</>)}
            </button>
          )}
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { void doImport(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </header>
      {Account ? <Account place="starred" /> : localNote}
      {/* The gap above is padding inside the block, so it opens and closes with the notice. */}
      <Collapse open={!!notice}>
        <div className="pt-3">
          <div
            role="status"
            className={`flex items-start justify-between gap-3 rounded-tile px-4 py-2.5 text-ui-label ${notice?.kind === "ok" ? "bg-accent-soft text-accent-ink dark:text-accent" : "bg-hot-soft text-hot"}`}
          >
            {notice?.text}
            <button type="button" aria-label={t("Fechar", "Close")} onClick={() => setNotice(null)} className="relative shrink-0 opacity-70 transition-opacity before:absolute before:-inset-[15px] before:content-[''] hover:opacity-100">
              <IconClose size={14} />
            </button>
          </div>
        </div>
      </Collapse>
      {!mounted ? null : rows.length === 0 ? (
        <div className="mt-3 flex flex-col items-center rounded-card border border-dashed border-line-strong px-6 py-12 text-center">
          <IconBookmark size={20} className="text-ink-4" />
          <p className="mt-3 text-ui-label text-ink-3">{t("Você ainda não salvou nada. Toque no marcador de um card ou de uma matéria para salvar.", "Nothing saved yet. Select the bookmark on any story to save it here.")}</p>
          <Link to="/" className="mt-4 text-ui-caption-lg font-medium text-accent hover:text-accent-ink">
            {t("Ver os destaques →", "See Top Picks →")}
          </Link>
        </div>
      ) : (
        <ul className="mt-3 lg:space-y-3">
          {rows.map(({ item: s, on }, index) => {
            const current = availability[s.id];
            const status = current?.status;
            const unavailable = status === "unavailable";
            // A local snapshot keeps the wording of the language it was saved in.
            const title = current?.title ?? s.title;
            const summary = current?.title !== undefined ? current.summary ?? null : s.summary;
            return (
              <li key={s.id} data-card-key={s.id} className={`relative border-b border-line-soft py-4 transition-opacity lg:card lg:px-[18px] lg:py-[15px] ${!on ? "opacity-50" : unavailable ? "opacity-70" : "lg:card-hover"}`}>
                <div className="flex items-center gap-2 text-ui-caption-lg text-ink-4">
                  <span className="min-w-0 truncate text-ink-3">{current?.sourceName ?? s.sourceName}</span>
                  {s.publishedAt && <span className="num shrink-0">· {fullDateTime(s.publishedAt)}</span>}
                  <span className="ml-auto hidden shrink-0 sm:inline">
                    {t(<>Salvo em <span className="num">{fullDateTime(s.savedAt)}</span></>, <>Saved <span className="num">{fullDateTime(s.savedAt)}</span></>)}
                  </span>
                  {/* The same bookmark as on every card: pressed again, it saves the item back. */}
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={on ? t("Remover dos salvos", "Remove from Saved") : t("Salvos", "Save")}
                    title={on ? t("Remover dos salvos", "Remove from Saved") : t("Salvos", "Save")}
                    onClick={() => (on ? unstar(s, index) : restar(s))}
                    className={`relative z-10 -my-[11px] -mr-3 ml-auto grid size-11 shrink-0 place-items-center rounded-control press sm:ml-0 lg:-my-1 lg:mr-0 lg:size-[26px] lg:touch:before:absolute lg:touch:before:-inset-[9px] lg:touch:before:content-[''] ${on ? "text-accent" : "text-ink-4 hover:bg-bg-sunk hover:text-ink-2"}`}
                  >
                    <span key={bumped[s.id] ?? 0} className={`flex ${bumped[s.id] ? "anim-bump" : ""}`}>
                      <IconBookmark size={16} filled={on} />
                    </span>
                  </button>
                </div>
                <h2 className="mt-1.5 text-ui-body-lg font-[650] leading-[1.55] text-ink">
                  {unavailable ? (
                    title
                  ) : (
                    <Link viewTransition to={`/items/${s.id}`} className="transition-colors after:absolute after:inset-0 after:content-[''] hover:text-accent">
                      {title}
                    </Link>
                  )}
                </h2>
                {summary && <p className="mt-1.5 line-clamp-2 text-ui-body-sm leading-[1.75] text-ink-3">{shortAddresses(summary)}</p>}
                {unavailable && <p className="mt-2 text-ui-caption-lg text-hot">{t("Este conteúdo foi retirado do ar; o item salvo fica aqui até você removê-lo.", "This story has been taken down. It stays in Saved until you remove it.")}</p>}
                {status === "summary-only" && <p className="mt-2 text-ui-caption-lg text-amber-ink">{t("Este conteúdo agora só tem resumo.", "Only the summary of this story is available now.")}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
