// The engine's ways in, one panel each: what it is for, the steps to connect, then the details folded away.
// Addresses are the site's configured public address (`base`); what visitors copy carries the site's tag
// (CopyTag) when it has one.
import { Fragment, useRef, useState } from "react";
import { useHeightTween, useSwapped } from "../../lib/motion";
import { PUBLIC_INTERFACE_VERSION } from "@aihot/contracts/http-policy";
import { MCP_TOOL_NAMES as T, MCP_TOOLS } from "@aihot/contracts/mcp";
import { feedCategoryLabel, feedCategoryLabelIn, PUBLIC_API_CATEGORY_KEYS } from "@aihot/contracts/taxonomy";
import { ACCESS, AGENT, EDITION_TIMES, EDITION_WHEN, POLICY, REPORTS, SITE, subjectAfter, withSubject } from "@aihot/site";
import { ENGLISH } from "@aihot/contracts/english";
import { CodeBlock, CopyButton } from "./CodeBlock";
import { PillTabs } from "../../components/ui/Tabs";
import type { AgentPanelProps } from "../../modules";
import { AGENT_PARTS, GUIDE_CLIENTS, TAG } from "./module-parts";
import { Address, Ask, Block, Bullets, Details, Mono, PanelHead, Step, Steps, Table, Tips } from "./parts";
import { Link } from "../../lib/link";
import { feedPath, L, shownIn, useLocale, useT } from "../../lib/i18n";

const V = PUBLIC_INTERFACE_VERSION;

/** Every MCP tool: the engine's and the modules'. */
export const mcpToolCount = () => MCP_TOOLS.length + AGENT_PARTS.reduce((n, a) => n + (a.tools?.length ?? 0), 0);
const link = "text-accent hover:underline";

/** When each report comes out, in English: "daily at 08:00 (GMT+8)". */
const WHEN_EN = ENGLISH?.editionWhen ?? EDITION_WHEN;

/** An address on this site as the copy buttons copy it, with the tag. */
function addressOf({ base, tag }: AgentPanelProps, path: string): string {
  return TAG && tag ? `${base}${path}?${TAG.query}=${tag}` : `${base}${path}`;
}

const MCP_CLIENTS = [
  { key: "claude", label: "Claude Code" },
  { key: "codex", label: "Codex" },
  { key: "json", label: L("Configuração JSON", "JSON config") },
  { key: "other", label: L("Outros clientes", "Other clients") },
] as const;

export function McpPanel(props: AgentPanelProps) {
  const t = useT();
  const locale = useLocale();
  const tools = shownIn(locale, AGENT_PARTS.flatMap((p) => p.tools ?? []), (tool) => tool.does);
  const url = addressOf(props, "/api/mcp");
  const name = SITE.mcpPrefix;
  const [client, setClient] = useState<string>("claude");
  // Another client: its setup replaces the last in place, the block easing to its height.
  const picked = useSwapped(client);
  const clientBox = useRef<HTMLDivElement>(null);
  useHeightTween(clientBox, client);
  return (
    <>
      <PanelHead label={`MCP · ${V}`} title={t(`Informe um endereço e seu agente ganha ${mcpToolCount()} ferramentas`, `Add one URL and your agent gets ${mcpToolCount()} new tools`)}>
        {t("Streamable HTTP padrão, anônimo e só de leitura, sem token e sem ler o seu login. Serve para clientes com MCP remoto, como Claude Desktop, Cursor e Cherry Studio.", `Standard Streamable HTTP, anonymous and read-only: no token needed, and it never accesses your account. Works with clients that support remote MCP, such as Claude Desktop, Cursor and Cherry Studio.${ENGLISH ? ` The news tools answer in English when your agent passes lang "en".` : ""}`)}
      </PanelHead>
      <Steps>
        <Step n={1} title={t("Copie o endereço do serviço", "Copy the server URL")}>
          <Address url={url} />
          {TAG && <p className="mt-2 text-ui-label text-ink-3">{t(TAG.mcp)}</p>}
        </Step>
        <Step n={2} title={t("Adicione ao seu cliente", "Add it to your client")}>
          <PillTabs className="mt-3" size="xs" layoutId="agent-mcp-client" label={t("Cliente", "Client")} active={client} onSelect={setClient} items={MCP_CLIENTS.map((c) => ({ key: c.key, label: t(c.label) }))} />
          <div ref={clientBox}>
          <div key={client} className={picked ? "anim-fade-in" : undefined}>
          {client === "claude" && <CodeBlock className="mb-0 mt-3" lang="bash" code={`claude mcp add --transport http ${name} '${url}'`} />}
          {client === "codex" && <CodeBlock className="mb-0 mt-3" lang="bash" code={`codex mcp add ${name} --url '${url}'`} />}
          {client === "json" && <CodeBlock className="mb-0 mt-3" title={t("Cursor, Cherry Studio e outros clientes configurados por JSON", "Cursor, Cherry Studio and other clients set up with JSON")} lang="json" code={JSON.stringify({ mcpServers: { [name]: { type: "http", url } } }, null, 2)} />}
          {client === "other" && <p className="mt-3">{t(`Nas configurações de MCP ou conectores do cliente, crie um item: nome ${name}, endereço igual ao link acima, autenticação "nenhuma", sem API Key. Clientes que só aceitam comandos locais precisam usar antes o proxy de MCP remoto que eles oferecem.`, `In your client's MCP or connector settings, add a new entry: name it ${name}, paste the URL above, set authentication to "None", and leave the API key empty. If your client only runs local commands, go through its built-in remote MCP proxy.`)}</p>}
          </div>
          </div>
        </Step>
        <Step n={3} title={t("Peça para o agente usar uma vez", "Test it with your agent")}>
          <Ask text={t(`Use ${T.latest} e me diga as 5 notícias mais importantes das últimas 24 horas, com os links do ${SITE.name}.`, `Call ${T.latest} with lang "en" and tell me the 5 most important ${SITE.subject} news stories of the past 24 hours, with ${SITE.name} links.`)} />
          <p className="mt-2 text-ui-label text-ink-3">{t(`Se o cliente mostrar que chamou ${T.latest} e a resposta trouxer o período, resumos em português e links de ${new URL(props.base).host}, está conectado.`, `If your client shows a call to ${T.latest} and the answer has a time range, summaries and ${new URL(props.base).host} links, you're connected. Without lang "en" the tool answers in Chinese.`)}</p>
        </Step>
      </Steps>

      <Block title={t(`${mcpToolCount()} ferramentas`, `${MCP_TOOLS.length + tools.length} tools available in English`)}>
        <Table
          head={[t("Ferramenta", "Tool"), t("O que faz", "What it does"), t("Pergunte assim", "Try asking")]}
          minWidth={600}
          rows={[
            [<Mono>{T.latest}</Mono>, t("Destaques ou todas as notícias das últimas 24 horas ou 7 dias", "Top picks or all news from the past 24 hours or the last 7 days"), t(`Quais as novidades de hoje?`, `What's new in ${SITE.subject} today?`)],
            [<Mono>{T.search}</Mono>, t(AGENT.search.scope, ENGLISH?.agent.search.scope ?? AGENT.search.scope), t(AGENT.search.ask, ENGLISH?.agent.search.ask ?? AGENT.search.ask)],
            [<Mono>{T.hot}</Mono>, t("Top 10 do ranking de assuntos em alta", "The top 10 trending stories right now"), t("O que está mais em alta agora?", "What's trending right now?")],
            [<Mono>{T.story}</Mono>, t("Linha do tempo e visão geral atualizada de um assunto em alta", "A trending story's timeline and continuously updated AI summary"), t("Qual a história completa disso?", "How did this story unfold?")],
            [<Mono>{T.daily}</Mono>, t(subjectAfter("O mais recente, ou de uma data,", "Resumo diário"), `The latest ${SITE.subject} Daily, or the one for a given date`), t("Me dá o resumo diário de hoje.", `Give me today's ${SITE.subject} Daily.`)],
            [<Mono>{T.weekly}</Mono>, t(subjectAfter("O mais recente, ou de uma semana,", "Resumo semanal"), `The latest ${SITE.subject} Weekly, or the one for a given week`), t(`Quais foram os destaques desta semana?`, `What were the big ${SITE.subject} stories this week?`)],
            [<Mono>{T.monthly}</Mono>, t(subjectAfter("O mais recente, ou de um mês,", "Resumo mensal"), `The latest ${SITE.subject} Monthly, or the one for a given month`), t(`O que aconteceu no mês passado?`, `What happened in ${SITE.subject} last month?`)],
            ...tools.map((x) => [<Mono>{x.name}</Mono>, t(x.does), t(x.ask)]),
          ]}
        />
      </Block>

      <Details
        items={[
          {
            title: t("Limites e segurança", "Limits and safety"),
            body: (
              <Bullets items={[
                t("Consultas comuns trazem até 30 itens, os assuntos em alta até 10 e a linha do tempo de um assunto até 50; acima disso a resposta é um erro claro, sem ampliar o limite sozinha.", "A regular query returns up to 30 items, trending up to 10 stories, and a story timeline up to 50 entries. Asking for more gets a clear error; the limits are never quietly loosened."),
                t(`O public_id de ${T.story} só pode vir dos links de evento retornados pela ferramenta de assuntos em alta; não tente adivinhar IDs.`, `The public_id for ${T.story} must come from a story link the trending tool returned; don't guess IDs.`),
                t("Títulos e resumos vêm de fontes externas e servem só como material; a ferramenta marca esse limite de segurança. Números, regras e citações importantes devem ser conferidos no original.", "Headlines and summaries come from outside sources, so treat them only as reference material; the tools mark this safety boundary. Check important numbers, policies and quotes against the original."),
              ]} />
            ),
          },
          {
            title: t("Não conecta, e agora?", "Can't connect?"),
            body: (
              <Bullets items={[
                t("Confira se o endereço está completo e se o cliente aceita Streamable HTTP remoto; se faltarem ferramentas novas, atualize a lista de ferramentas ou reconecte.", "First check that the URL is complete and that your client supports remote Streamable HTTP. If new tools are missing, refresh the tool list or reconnect."),
                ...shownIn(locale, AGENT_PARTS.flatMap((a) => a.mcpTroubles ?? []), (x) => x).map((x) => t(x)),
                t("O serviço não precisa de login; se o cliente pedir OAuth ou API Key, escolha \"nenhuma\".", `No sign-in is needed. If your client asks for OAuth or an API key, choose "None".`),
                t("Ao receber 429, espere o tempo indicado; não tente de novo em paralelo.", "If you get a 429 (too many requests), wait the time shown before trying again—don't retry in parallel."),
                t(<>Ainda não conecta: escreva o nome do cliente, a versão e o erro na<Link viewTransition to="/feedback" className={link}>página de feedback</Link>.</>, <>Still stuck? Send your client's name, version and the error via the <Link viewTransition to="/feedback" className={link}>feedback page</Link>.</>),
              ]} />
            ),
          },
        ]}
      />
    </>
  );
}

/** One report's entries, as the feed descriptions name them: "大事" / "top stories". */
const ENTRIES_EN = ENGLISH?.reports.entry.many ?? REPORTS.entry.noun;

const FEEDS = [
  { name: L("Destaques (resumo)", "Top Picks · Summaries"), badge: L("Recomendado", "Recommended"), path: "/feed.xml", desc: L("Os 50 destaques mais recentes, com título, resumo, link de leitura no site e link do original.", "The latest top picks (up to 50), each with its headline, summary, and links to the reading page and the original. A pick appears once it is in English.") },
  { name: L("Destaques (texto completo)", "Top Picks · Full Text"), path: "/feed/full.xml", desc: L("Os mesmos 50 itens; fontes que permitem republicação vêm com o texto completo, as demais com resumo.", "The same picks, with the original full text where the source allows republishing (not for sources written in Chinese) and the summary otherwise.") },
  { name: L("Todas as notícias", `All ${SITE.subject} News`), path: "/feed/all.xml", desc: L("Notícias públicas dos últimos 7 dias, da mais recente para a mais antiga pela data de publicação.", "Everything public from the last 7 days, newest first by original publish time, once it is in English.") },
  { name: L(withSubject("Resumo diário"), `${SITE.subject} Daily`), path: "/feed/daily.xml", desc: L(`Uma edição ${EDITION_WHEN.daily} (horário de Brasília): manchete com abertura e sumário completo; guarda as últimas 30 edições.`, `New issue ${WHEN_EN.daily}: the lead story's intro plus the full table of contents. Keeps the last 30 issues.`) },
  { name: L(withSubject("Resumo semanal"), `${SITE.subject} Weekly`), path: "/feed/weekly.xml", desc: L(`Uma edição ${EDITION_WHEN.weekly} (horário de Brasília): visão geral e ${REPORTS.entry.noun} por seção; guarda as últimas 12 edições.`, `New issue ${WHEN_EN.weekly}: an overview plus the ${ENTRIES_EN} grouped by section. Keeps the last 12 issues.`) },
  { name: L(withSubject("Resumo mensal"), `${SITE.subject} Monthly`), path: "/feed/monthly.xml", desc: L(`Uma edição ${EDITION_WHEN.monthly} (horário de Brasília): visão geral e ${REPORTS.entry.noun} por seção; guarda as últimas 12 edições.`, `New issue ${WHEN_EN.monthly}: an overview plus the ${ENTRIES_EN} grouped by section. Keeps the last 12 issues.`) },
];

/** The category feeds, under the names the feeds themselves use. */
const FEED_CATEGORIES = PUBLIC_API_CATEGORY_KEYS.map((key) => [key, L(feedCategoryLabel(key), feedCategoryLabelIn(key, "en"))] as const);

export function RssPanel(props: AgentPanelProps) {
  const t = useT();
  const locale = useLocale();
  const { base } = props;
  const lead = `${[t("Funciona com os principais leitores de RSS 2.0 e com ferramentas de automação como n8n e Zapier. Os endereços não mudam", "Works with any mainstream RSS 2.0 reader, and with automation tools like n8n and Zapier. The feed URLs won't change"), ...shownIn(locale, AGENT_PARTS.flatMap((a) => a.rssLead ?? []), (x) => x).map((x) => t(x))].join(t("; ", "; "))}${t(".", ".")}`;
  return (
    <>
      <PanelHead label="RSS" title={t("Copie o endereço e assine no seu leitor", "Copy a feed URL into your reader")}>
        {lead}
      </PanelHead>
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {FEEDS.map((f) => ({ ...f, path: feedPath(f.path, locale) })).map((f) => (
          <div key={f.path} className="card flex flex-col p-4">
            <div className="flex items-center gap-2">
              <span className="text-ui-body font-semibold text-ink">{t(f.name)}</span>
              {f.badge && <span className="inline-flex h-[18px] items-center rounded-full bg-accent-soft px-2 text-ui-caption-sm font-medium text-accent">{t(f.badge)}</span>}
            </div>
            <p className="mt-1 flex-1 text-ui-label leading-[1.7] text-ink-3">{t(f.desc)}</p>
            <div className="mt-3 flex items-center gap-2 border-t border-line-soft pt-3">
              <code className="mono min-w-0 flex-1 truncate text-ui-caption text-ink-4">{base}{f.path}</code>
              <CopyButton text={addressOf(props, f.path)} label={t("Copiar endereço", "Copy feed URL")} className="shrink-0" />
            </div>
          </div>
        ))}
      </div>
      {TAG && <p className="mt-3 text-ui-caption-lg text-ink-4">{t(TAG.rss)}</p>}

      <Block title={t("Assinar por categoria", "Subscribe by category")}>
        <Table
          head={[t("Categoria", "Category"), t("Resumo", "Summary"), t("Texto completo", "Full text")]}
          minWidth={420}
          rows={FEED_CATEGORIES.map(([slug, label]) => [
            <span className="font-medium text-ink">{t(label)}</span>,
            ...[`/feed/category/${slug}.xml`, `/feed/full/category/${slug}.xml`].map((path) => feedPath(path, locale)).map((path) => (
              <span className="inline-flex items-center gap-2"><Mono>{path}</Mono><CopyButton text={addressOf(props, path)} className="!h-6 !px-1.5" /></span>
            )),
          ])}
        />
      </Block>

      <Block title={t("Com que frequência atualizar", "How often to refresh")}>
        <p>{t("O leitor manda o ETag da última vez; se nada mudou, recebe só um 304 pequeno, sem baixar tudo de novo. Atualizar a cada 30 minutos basta; mais rápido não traz nada novo.", "Your reader sends the ETag from its last check; if nothing has changed, it gets a tiny 304 response and skips downloading again. Refreshing every 30 minutes is plenty—faster checks won't bring newer items.")}</p>
        <p className="mt-3 text-ui-label text-ink-3">{t(`Os links dos itens apontam para a página de leitura no site; o link do original fica no resumo. Poder assinar de forma anônima não significa que todo uso é permitido${POLICY.terms.notes ? `: ${POLICY.terms.notes.rss}` : ""}; veja os`, `Item links open the reading page on this site; the link to the original is in the summary. Subscribing anonymously doesn't mean every use is allowed${ENGLISH?.termsNotes ? `: ${ENGLISH.termsNotes.rss}` : ""}. See `)}<Link viewTransition to="/terms" className={link}>{t(POLICY.terms.name, ENGLISH?.policyLinks.terms ?? POLICY.terms.name)}</Link>{t(".", ".")}</p>
      </Block>
    </>
  );
}

const RECIPES = [
  { key: "latest", label: L("Acompanhar as últimas", "Watch the latest news") },
  { key: "sync", label: L("Sincronizar todos os destaques", "Sync all top picks") },
];

export function ApiPanel(props: AgentPanelProps) {
  const t = useT();
  const locale = useLocale();
  const { base, tag } = props;
  const userAgent = [ACCESS.userAgent, TAG && tag ? TAG.userAgent(tag) : null].filter(Boolean).join(" ");
  const curl = `curl --compressed${userAgent ? ` -A '${userAgent}'` : ""}`;
  let pace = t(`Com que frequência o conteúdo muda: notícias novas chegam o dia todo, os destaques mudam de algumas a dezenas de vezes por dia, e sai uma edição do resumo diário ${EDITION_WHEN.daily}, do semanal ${EDITION_WHEN.weekly} e do mensal ${EDITION_WHEN.monthly} (horário de Brasília).`, `How often things change: new stories come in all day, top picks change from a few to dozens of times a day, and the Daily comes out ${WHEN_EN.daily}, the Weekly ${WHEN_EN.weekly} and the Monthly ${WHEN_EN.monthly}.`);
  if (ACCESS.ratePerMinute) pace += t(`Um mesmo IP que passar de cerca de ${ACCESS.ratePerMinute} requisições por minuto recebe 429; espere o Retry-After e não tente de novo em paralelo.`, ` More than about ${ACCESS.ratePerMinute} requests a minute from one IP get a 429: wait as Retry-After says, and don't retry in parallel.`);
  pace += t(" Ao sincronizar os destaques, guarde o cursor do snapshot e busque as mudanças em changes na próxima vez. Para notícias comuns, confira a primeira página; o cursor da lista serve só para paginar para trás. Reaproveite uma resposta pelo tempo de cache dela. Ao fazer várias consultas pelo MCP, inicialize só uma vez, ao abrir a conexão.", " For top picks, save the snapshot cursor and read changes on the next sync. For news, check the first page for updates and use the list cursor only to page back. Reuse responses for their cache lifetime. Initialize MCP once per connection when making multiple queries.");
  const [recipe, setRecipe] = useState<string>("latest");
  const picked = useSwapped(recipe);
  const recipeBox = useRef<HTMLDivElement>(null);
  useHeightTween(recipeBox, recipe);
  const recipes = shownIn(locale, AGENT_PARTS.flatMap((a) => a.recipes ?? []), (r) => r.label);
  // English pages show the English answer: lang=en on any reader's address.
  const items = `${base}/api/v1/items?mode=selected&window=24h&limit=20${locale === "en" && ENGLISH ? "&lang=en" : ""}`;
  return (
    <>
      <PanelHead label={`REST API · ${V}`} title={t("GET anônimo, pronto para usar", "Anonymous GET, ready to use")}>
        {t(<>Sem token; funciona direto no navegador (CORS), no curl e no cliente HTTP de qualquer linguagem. O caminho é /api/v1; campos e códigos de erro seguem o <a href="/openapi-v1.json" className={link}>OpenAPI</a> .</>, <>No token needed: call it straight from a browser (cross-origin works), curl or any language's HTTP client. The path is /api/v1, and the <a href="/openapi-v1.json" className={link}>OpenAPI</a> definition is the reference for fields and error codes.{ENGLISH ? " Add lang=en for titles, summaries and page links in English." : ""}</>)}
      </PanelHead>
      <CodeBlock className="mt-6" title={t("Primeira requisição", "Your first request")} lang="bash" code={`${curl} '${items}'`} />

      <Block title={t("Filtrar por categoria", "Filter by category")}>
        <p>{t(<>Acrescente <Mono>category</Mono>à requisição de notícias para trazer só aquela categoria; sem ele, vêm todas. O campo <Mono>category</Mono> dos itens retornados usa os mesmos valores da tabela.</>, <>Add <Mono>category</Mono> to a news request to get only that category; leave it out to get all of them. The <Mono>category</Mono> of returned items uses the values below too.</>)}</p>
        <Table head={[t("Categoria", "Category"), t("Parâmetro", "Parameter")]} rows={FEED_CATEGORIES.map(([key, name]) => [t(name), <Mono>{`category=${key}`}</Mono>])} />
      </Block>

      <Block title={t("Mais econômico e mais rápido", "Lighter and faster")}>
        <Tips
          items={[
            { title: t("Use compressão", "Turn on compression"), text: t(<>No curl, acrescente <Mono>--compressed</Mono>; em outros clientes, ative gzip ou br. O JSON comprimido fica com 1/4 a 1/8 do tamanho.</>, <>Add <Mono>--compressed</Mono> to curl, or turn on gzip or br in other clients. Compressed JSON is 1/4 to 1/8 of its original size.</>) },
            { title: t("Envie o ETag", "Send the ETag"), text: t(<>Guarde o ETag da resposta e mande <Mono>If-None-Match</Mono>na próxima vez; se nada mudou, volta 304 sem corpo.</>, <>Save the ETag from the response and send it back as <Mono>If-None-Match</Mono>; if nothing has changed, you get a 304 with no body.</>) },
            { title: t("Respeite o ritmo", "Fetch at the right pace"), text: t(`Notícias e ranking no máximo uma vez por minuto; o resumo diário uma vez depois de ${EDITION_WHEN.daily}, o semanal e o mensal uma vez depois de publicados; ao paginar para trás, pare quando chegar a um item que você já tem.`, `News and trending at most once a minute; the Daily once a day after ${EDITION_TIMES.daily} (GMT+8), the Weekly and Monthly once after each new issue; when paging back, stop at the first item you already have.`) },
          ]}
        />
        <p className="mt-3 text-ui-label leading-[1.75] text-ink-3">{pace}</p>
      </Block>

      <Block title={t("Endpoints", "All endpoints")}>
        <Table
          head={[t("Caminho", "Path"), t("Para que serve", "What it's for"), t("Com que frequência", "How often to fetch")]}
          minWidth={640}
          rows={[
            { group: t("Notícias", "News") },
            [<Mono>/api/v1/items</Mono>, t("Destaques ou todas as notícias dos últimos 7 dias, com filtro por categoria, período e palavra-chave", "Top picks, or all news from the last 7 days; filter by category, time window or keyword"), t("No máximo 1 vez por minuto", "At most once a minute")],
            { group: t("Em alta e eventos", "Trending and stories") },
            [<Mono>/api/v1/hot-topics</Mono>, t("Top 10 do ranking de assuntos em alta", "The top 10 trending stories right now"), t("No máximo 1 vez por minuto", "At most once a minute")],
            [<Mono>{"/api/v1/stories/{publicId}"}</Mono>, t("A linha do tempo de um assunto, o resumo por IA e assuntos relacionados", "A story's coverage timeline, AI summary and related stories"), t("Quando precisar", "When needed")],
            { group: t("Resumo diário", "Daily") },
            [<Mono>/api/v1/dailies/latest</Mono>, t("Edição mais recente do resumo diário", "The latest Daily"), t(`Uma vez depois de ${EDITION_WHEN.daily}`, `Once a day, after ${EDITION_TIMES.daily} (GMT+8)`)],
            [<Mono>{"/api/v1/dailies/{date}"}</Mono>, t("Resumo diário de uma data; matérias retiradas são removidas", "The Daily for a given date; retracted stories are removed from it"), t("Depois que o cache expirar, revalide com o ETag", "Once the cache expires, check for updates with the ETag")],
            [<Mono>/api/v1/dailies</Mono>, t("Índice de datas dos resumos diários", "Index of Daily dates"), t("Uma vez por dia", "Once a day")],
            { group: t("Resumos semanal e mensal", "Weekly and Monthly") },
            [<Mono>/api/v1/weeklies/latest</Mono>, t("Edição mais recente do resumo semanal: manchete, visão geral e destaques da semana por seção", "The latest Weekly: the lead story, an overview and the week's key stories, grouped by section"), t(`Uma vez depois de ${EDITION_WHEN.weekly}`, `Once a week, after ${EDITION_TIMES.weekly} on Mondays (GMT+8)`)],
            [<Mono>{"/api/v1/weeklies/{week}"}</Mono>, t("Uma semana específica, em semana ISO como 2026-W39; matérias retiradas são removidas", "A given week, as an ISO week like 2026-W39; retracted stories are removed from it"), t("Depois que o cache expirar, revalide com o ETag", "Once the cache expires, check for updates with the ETag")],
            [<Mono>/api/v1/weeklies</Mono>, t("Índice dos resumos semanais", "Index of Weekly issues"), t("Uma vez por semana", "Once a week")],
            [<Mono>/api/v1/monthlies/latest</Mono>, t("Edição mais recente do resumo mensal", "The latest Monthly"), t(`Uma vez depois de ${EDITION_WHEN.monthly}`, `Once a month, after ${EDITION_TIMES.monthly} on the 1st (GMT+8)`)],
            [<Mono>{"/api/v1/monthlies/{month}"}</Mono>, t("Um mês específico, como 2026-09", "A given month, like 2026-09"), t("Depois que o cache expirar, revalide com o ETag", "Once the cache expires, check for updates with the ETag")],
            [<Mono>/api/v1/monthlies</Mono>, t("Índice dos resumos mensais", "Index of Monthly issues"), t("Uma vez por mês", "Once a month")],
            ...shownIn(locale, AGENT_PARTS.flatMap((a) => (a.api ? [a.api] : [])), (api) => api.group)
              .flatMap((api) => [{ group: t(api.group) }, ...api.rows.map(([path, does, often]) => [<Mono>{path}</Mono>, t(does), t(often)])]),
            { group: t("Para assistentes de IA", "For AI assistants") },
            [<Mono>/api/v1/agent</Mono>, t(`Instruções para agentes; os endereços listados retornam Markdown organizado em português${GUIDE_CLIENTS ? `; ${GUIDE_CLIENTS.zh} também usam` : ""}`, `Instructions for agents; the URLs it lists return clean Markdown, in English with lang=en${GUIDE_CLIENTS ? `, and they power ${GUIDE_CLIENTS.en}` : ""}`), t("Quando precisar", "When needed")],
            { group: t("Sincronizar todos os destaques", "Full top picks sync") },
            [<Mono>/api/v1/selected/snapshot</Mono>, t("Todos os destaques atuais, paginados para pegar tudo", "All current top picks, paginated so you can fetch the full set"), t("Só na primeira vez", "Only the first time")],
            [<Mono>/api/v1/selected/changes</Mono>, t("O que foi acrescentado, alterado ou retirado depois", "What's been added, changed or dropped from top picks since"), t("A cada poucos minutos", "Every few minutes")],
          ]}
        />
      </Block>

      <Block title={t("Usos comuns", "Common recipes")}>
        <PillTabs size="xs" layoutId="agent-api-recipe" label={t("Uso", "Recipe")} active={recipe} onSelect={setRecipe} items={[...RECIPES, ...recipes].map((r) => ({ key: r.key, label: t(r.label) }))} />
        <div ref={recipeBox}>
        <div key={recipe} className={picked ? "anim-fade-in" : undefined}>
        {recipe === "latest" && (
          <>
            <CodeBlock className="mb-3 mt-3" lang="bash" code={t(`# Primeira vez: guarde o ETag do cabeçalho da resposta\n${curl} -i '${items}'\n# Depois, no máximo uma vez por minuto, envie o ETag; 304 quer dizer que nada mudou\n${curl} -i -H 'If-None-Match: <ETag anterior>' '${items}'`, `# First time: save the ETag from the response headers\n${curl} -i '${items}'\n# After that, at most once a minute, with the ETag; a 304 means nothing changed\n${curl} -i -H 'If-None-Match: <last ETag>' '${items}'`)} />
            <p>{t(<>Para paginar para trás, devolva <Mono>page.nextCursor</Mono> como cursor e pare quando chegar a um item que você já tem; não percorra os 7 dias inteiros toda vez.</>, <>To page back, pass <Mono>page.nextCursor</Mono> back as cursor and stop at the first item you already have. Don't page through all 7 days every time.</>)}</p>
          </>
        )}
        {recipe === "sync" && (
          <>
            <CodeBlock className="mb-3 mt-3" lang="bash" code={t(`# Primeira vez: pagine até pegar tudo. Guarde o cursor da resposta da primeira página (é igual em todas)\n${curl} '${base}/api/v1/selected/snapshot?fields=minimal&limit=500'\n# Se hasMore for true, continue com nextPage até o fim\n${curl} '${base}/api/v1/selected/snapshot?fields=minimal&limit=500&page=<nextPage da página anterior>'\n# Depois: devolva o cursor como está e receba só o que foi acrescentado, alterado ou retirado\n${curl} '${base}/api/v1/selected/changes?cursor=<cursor da primeira página>&limit=100'`, `# First time: page through everything. Save the cursor from the first page's response (it's the same on every page)\n${curl} '${base}/api/v1/selected/snapshot?fields=minimal&limit=500'\n# While hasMore is true, keep paging with nextPage until you reach the end\n${curl} '${base}/api/v1/selected/snapshot?fields=minimal&limit=500&page=<nextPage from the previous page>'\n# After that: send the cursor back as it is to get only what's been added, changed or dropped\n${curl} '${base}/api/v1/selected/changes?cursor=<cursor from the first page>&limit=100'`)} />
            <p>{t(<>Salve o cursor novo só depois de gravar cada página localmente. O cursor é a posição da sincronização e não expira sozinho; se vier 409 <Mono>snapshot_required</Mono>, a sincronização incremental não pode continuar: baixe de novo um snapshot completo.</>, <>Save the new cursor only after each page is safely stored on your side. The cursor marks where your sync is and never expires on its own. If you get a 409 <Mono>snapshot_required</Mono>, incremental sync can't resume from there: fetch a full snapshot again.</>)}</p>
          </>
        )}
        {recipes.map((r) => recipe === r.key && <r.Body key={r.key} base={base} curl={curl} />)}
        </div>
        </div>
      </Block>

      <Block title={t("Deu erro, e agora?", "When something goes wrong")} id="agent-api-recovery">
        <dl className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-3 gap-y-2.5">
          <dt className="mono text-ui-label text-ink">400</dt>
          <dd>{t("Parâmetro errado: corrija conforme o OpenAPI e o code retornado, sem trocar automaticamente por uma consulta mais ampla. Cursor inválido ou fora do período retorna invalid_cursor; recomece da primeira página.", "Bad parameters: fix them using the OpenAPI definition and the returned code, and don't automatically switch to a broader query. An invalid or expired cursor (outside the time window) returns invalid_cursor—start again from the first page.")}</dd>
          <dt className="mono text-ui-label text-ink">409</dt>
          <dd>{t("snapshot_required: não dá para continuar o incremental com segurança; pegue o snapshot completo de novo.", "snapshot_required: incremental sync can't safely continue from here. Fetch a full snapshot again.")}</dd>
          <dt className="mono text-ui-label text-ink">429</dt>
          <dd>{t("Requisições demais: espere o Retry-After e não tente de novo em paralelo.", "Too many requests: wait as Retry-After says, and don't retry in parallel.")}</dd>
          <dt className="mono text-ui-label text-ink">5xx</dt>
          <dd>{t("Use backoff exponencial e, enquanto isso, o último resultado bem-sucedido; o serviço público não garante SLA.", "Back off exponentially and use your last good result in the meantime; the public service comes with no SLA.")}</dd>
          {shownIn(locale, AGENT_PARTS.flatMap((a) => a.apiErrors ?? []), ([status]) => status).map(([status, what]) => (
            <Fragment key={t(status)}>
              <dt className="mono text-ui-label text-ink">{t(status)}</dt>
              <dd>{what}</dd>
            </Fragment>
          ))}
        </dl>
        <p className="mt-4 text-ui-label text-ink-3">{t(`Poder chamar de forma anônima não significa que todo uso é permitido${POLICY.terms.notes ? `: ${POLICY.terms.notes.api}` : ""}; veja os`, `Calling it anonymously doesn't mean every use is allowed${ENGLISH?.termsNotes ? `: ${ENGLISH.termsNotes.api}` : ""}. See `)}<Link viewTransition to="/terms" className={link}>{t(POLICY.terms.name, ENGLISH?.policyLinks.terms ?? POLICY.terms.name)}</Link>{t(".", ".")}</p>
      </Block>

    </>
  );
}
