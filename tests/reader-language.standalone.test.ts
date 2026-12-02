// Failure case: reader copy in Chinese (Qwen drifts into it) passing as Portuguese, or Portuguese rejected as Chinese.
import assert from "node:assert/strict";
import { test } from "node:test";
import { noCjk } from "../packages/backend/src/editorial/wording.ts";
import { parseTranslateOutput } from "../packages/backend/src/editorial/writing.ts";

test("reader copy in Portuguese passes; Chinese, Japanese or Korean is refused", () => {
  for (const pt of ["Samsung anuncia Galaxy A57 por R$ 2.499", "Ação, coração, pinguim, São Paulo, ñ", "iOS 27.3 beta causa problemas"]) assert.ok(noCjk(pt), pt);
  for (const other of ["三星发布新手机", "新しいスマートフォン", "삼성 새 휴대폰", "Samsung 发布 Galaxy A57"]) assert.ok(!noCjk(other), other);
});

test("summaries parse with the Portuguese labels and the original _zh ones", () => {
  const pt = parseTranslateOutput("titulo: Samsung anuncia Galaxy A57\nresumo: Chega em dezembro.\nCusta R$ 2.499.");
  assert.deepEqual(pt, { titleZh: "Samsung anuncia Galaxy A57", summaryZh: "Chega em dezembro.\nCusta R$ 2.499.", bodyZh: "" });
  assert.deepEqual(parseTranslateOutput("title_zh: A\nsummary_zh: B"), { titleZh: "A", summaryZh: "B", bodyZh: "" });
  assert.equal(parseTranslateOutput("Título: A\ncorpo: linha 1\nlinha 2").bodyZh, "linha 1\nlinha 2");
});
