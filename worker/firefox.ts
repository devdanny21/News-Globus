// Übersetzt Titel ins Englische, lokal und ohne Schlüssel: mit den Modellen aus Firefox Translations (Mozilla, MPL-2.0).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { compileFunction } from "node:vm";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import type { Raw } from "../lib/types.ts";
import { cleanTitle } from "./parse.ts";

const REGISTRY = "https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/db/models.json";
const BATCH = 20;
const QUALITY = ["base", "base-memory", "tiny"];

const Path = z.string().regex(/^models\/[\w./-]+\.gz$/).refine((p) => !p.includes(".."));
const File = z.object({ path: Path, uncompressedHash: z.string().optional() });
const Registry = z.object({
  baseUrl: z.url({ protocol: /^https$/ }),
  models: z.record(z.string(), z.array(z.object({ architecture: z.string(), files: z.object({ model: File, lexicalShortlist: File, vocab: File.optional(), srcVocab: File.optional(), trgVocab: File.optional() }) }))),
});
type File = z.infer<typeof File>;

/** Nur was wir vom WASM-Modul benutzen. Alles Übergebene muss von Hand freigegeben werden. */
type Freeable = { delete: () => void };
type Memory = Freeable & { getByteArrayView: () => Int8Array };
type List<T> = Freeable & { push_back: (value: T) => void };
type Model = Freeable;
type Engine = {
  asm: Record<string, (...args: unknown[]) => unknown>;
  AlignedMemory: new (size: number, alignment: number) => Memory;
  AlignedMemoryList: new () => List<Memory>;
  VectorString: new () => List<string>;
  VectorResponseOptions: new () => List<object>;
  TranslationModel: new (config: string, model: Memory, shortlist: Memory, vocabs: List<Memory>, quality: null) => Model;
  BlockingService: new (options: { cacheSize: number }) => { translate: (model: Model, texts: List<string>, options: List<object>) => Freeable & { get: (i: number) => { getTranslatedText: () => string } } };
};

const GEMM = {
  int8_prepare_a: "int8PrepareAFallback", int8_prepare_b: "int8PrepareBFallback", int8_prepare_b_from_transposed: "int8PrepareBFromTransposedFallback",
  int8_prepare_b_from_quantized_transposed: "int8PrepareBFromQuantizedTransposedFallback", int8_prepare_bias: "int8PrepareBiasFallback",
  int8_multiply_and_add_bias: "int8MultiplyAndAddBiasFallback", int8_select_columns_of_b: "int8SelectColumnsOfBFallback",
};
// Werte aus dem Paket selbst.
const CONFIG = `beam-size: 1
normalize: 1.0
word-penalty: 0
cpu-threads: 0
gemm-precision: int8shiftAlphaAll
skip-cost: true
alignment: soft
quiet: true
quiet-translation: true
max-length-break: 128
mini-batch-words: 1024
workspace: 128
max-length-factor: 2.0
`;

/** Lädt das WASM-Modul direkt, weil die Node-Hülle des Pakets in heutigem Node nicht startet. */
function startEngine(): Promise<Engine> {
  const require = createRequire(import.meta.url);
  const dir = join(dirname(require.resolve("@browsermt/bergamot-translator/package.json")), "worker");
  return new Promise((resolve, reject) => {
    const engine: Record<string, unknown> & Pick<Engine, "asm"> = {
      asm: {},
      print() {},
      onAbort: (reason: unknown) => reject(new Error(`WASM: ${reason}`)),
      instantiateWasm(imports: WebAssembly.Imports, accept: (instance: WebAssembly.Instance) => void) {
        const gemm = Object.fromEntries(Object.entries(GEMM).map(([name, fallback]) => [name, (...args: unknown[]) => engine.asm[fallback]!(...args)]));
        WebAssembly.instantiate(readFileSync(join(dir, "bergamot-translator-worker.wasm")), { ...imports, wasm_gemm: gemm as WebAssembly.ModuleImports })
          .then(({ instance }) => accept(instance)).catch(reject);
        return {};
      },
      onRuntimeInitialized: () => resolve(engine as unknown as Engine),
    };
    const code = readFileSync(join(dir, "bergamot-translator-worker.js"), "utf8");
    compileFunction(code, ["Module", "require", "__dirname", "__filename"])(engine, require, dir, join(dir, "bergamot-translator-worker.js"));
  });
}

async function download(base: string, file: File, dir: string): Promise<Int8Array> {
  const path = join(dir, createHash("sha256").update(file.path).digest("hex"));
  if (!existsSync(path)) {
    const res = await fetch(`${base}/${file.path}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    writeFileSync(`${path}.tmp`, Buffer.from(await res.arrayBuffer()));
    renameSync(`${path}.tmp`, path);
  }
  const data = gunzipSync(readFileSync(path));
  if (file.uncompressedHash && createHash("sha256").update(data).digest("hex") !== file.uncompressedHash) throw new Error("Prüfsumme falsch");
  return new Int8Array(data);
}

/** Traditionelles Chinesisch (Taiwan, Hongkong) hat ein eigenes Modell. */
const modelKey = (a: Raw) => (a.lang === "zh" && /[國灣這為來們對時會說後開關與長東萬員電經濟積實發動業產學機場車門問題選舉黨軍總統議區報導聞點線紅綠億個從當將還過運達邊進應無華萊韓歐聯價資損險風飛馬魚鳥龍]/.test(a.title) ? "zh_hant" : a.lang);
export const needsEnglish = (a: Raw) => a.lang !== "en" && a.lang !== "de" && !a.en;

/** Ergänzt `en`. Fehlt ein Modell oder ist die Zeit um, bleibt der Titel im Original und kommt im nächsten Lauf wieder dran. */
export async function toEnglish(articles: Raw[], dir: string, deadline: number): Promise<number> {
  const open = articles.filter(needsEnglish);
  if (open.length === 0) return 0;
  mkdirSync(dir, { recursive: true });
  const res = await fetch(REGISTRY, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Modellliste HTTP ${res.status}`);
  const registry = Registry.parse(await res.json());
  const wasm = await startEngine();
  const service = new wasm.BlockingService({ cacheSize: 0 });
  const memory = (data: Int8Array, alignment: number) => {
    const m = new wasm.AlignedMemory(data.byteLength, alignment);
    m.getByteArrayView().set(data);
    return m;
  };

  let done = 0;
  for (const [lang, list] of Map.groupBy(open, modelKey)) {
    if (Date.now() > deadline) break;
    const files = (registry.models[`${lang}-en`] ?? []).filter((m) => QUALITY.includes(m.architecture))
      .toSorted((a, b) => QUALITY.indexOf(a.architecture) - QUALITY.indexOf(b.architecture))[0]?.files;
    if (!files) continue;
    // Manche Modelle haben je eine Wortliste für Quelle und Ziel.
    const lists = [files.vocab ?? files.srcVocab, files.vocab ? undefined : files.trgVocab].filter((f) => f !== undefined);
    try {
      const [weights, shortlist, ...words] = await Promise.all([files.model, files.lexicalShortlist, ...lists].map((f) => download(registry.baseUrl, f, dir)));
      const vocabs = new wasm.AlignedMemoryList();
      for (const w of words) vocabs.push_back(memory(w, 64));
      const model = new wasm.TranslationModel(CONFIG, memory(weights!, 256), memory(shortlist!, 64), vocabs, null);
      for (let i = 0; i < list.length && Date.now() < deadline; i += BATCH) {
        const batch = list.slice(i, i + BATCH);
        const texts = new wasm.VectorString();
        const options = new wasm.VectorResponseOptions();
        for (const a of batch) {
          texts.push_back(a.title);
          options.push_back({ alignment: false, html: false, qualityScores: false });
        }
        const reply = service.translate(model, texts, options);
        batch.forEach((a, n) => {
          const en = cleanTitle(reply.get(n).getTranslatedText());
          // Bleibt fremde Schrift übrig, ist die Übersetzung misslungen.
          if (en && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(en)) { a.en = en; done++; }
        });
        for (const used of [texts, options, reply]) used.delete();
      }
      model.delete();
    } catch (error) {
      console.error(`Übersetzung ${lang}: ${error instanceof Error ? error.message : error}`);
    }
  }
  return done;
}
