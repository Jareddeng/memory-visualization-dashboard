import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { splitCommentaryLead } from "../src/commentary-format.mjs";

test("an introductory colon ends the bold lead before the explanation", () => {
  assert.deepEqual(splitCommentaryLead("中性判断：截至12月4日市场仍充分定价12月加息25bp，并预计2027年进一步加息约两次。"), {
    lead: "中性判断", rest: "：截至12月4日市场仍充分定价12月加息25bp，并预计2027年进一步加息约两次。",
  });
  assert.deepEqual(splitCommentaryLead("Conclusion: the detail continues."), { lead: "Conclusion", rest: ": the detail continues." });
});

test("without a leading colon the first complete sentence remains bold", () => {
  assert.deepEqual(splitCommentaryLead("经济仍有边际回升可能。后续需观察。"), { lead: "经济仍有边际回升可能。", rest: "后续需观察。" });
  assert.deepEqual(splitCommentaryLead("已有总起句。成立条件：油价回落。"), { lead: "已有总起句。", rest: "成立条件：油价回落。" });
});

test("decimal points and numeric times do not truncate the lead", () => {
  assert.deepEqual(splitCommentaryLead("3.25%的增速仍有韧性。后续解释。"), { lead: "3.25%的增速仍有韧性。", rest: "后续解释。" });
  assert.deepEqual(splitCommentaryLead("21:30发布数据。具体内容。"), { lead: "21:30发布数据。", rest: "具体内容。" });
  assert.deepEqual(splitCommentaryLead("补充观点"), { lead: "补充观点", rest: "" });
  assert.deepEqual(splitCommentaryLead(""), { lead: "", rest: "" });
});

test("current nonfarm colon-led views stop before the evidence and all source text is preserved", () => {
  const dir = new URL("../content/macro-commentary/", import.meta.url);
  for (const file of readdirSync(dir).filter((file) => file.endsWith(".json"))) {
    const entry = JSON.parse(readFileSync(new URL(file, dir)));
    const lines = [entry.consensus, ...entry.topics.flatMap((topic) => topic.views.map(({ text }) => text))].filter(Boolean);
    for (const line of lines) {
      const { lead, rest } = splitCommentaryLead(line);
      assert.equal(lead + rest, line);
      if (file === "us-jobs_2026-12-04.json" && line.includes("：") && line.indexOf("：") < line.indexOf("。")) {
        assert.equal(lead, line.slice(0, line.indexOf("：")));
        assert.ok(rest.length > 0);
      }
    }
  }
});
