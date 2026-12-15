/**
 * Language names for file extensions, for labels a reader sees.
 *
 * The analyzer records extensions in Sokrates' own forms: landscape data keeps
 * the matching pattern (`*.js`) and repository data the bare extension (`js`).
 * Neither is a label. Extensions that share a language keep their own names, so
 * a chart never shows two bars with the same label.
 */

const NAMES: ReadonlyMap<string, string> = new Map([
  ["js", "JavaScript"],
  ["mjs", "JavaScript (ESM)"],
  ["cjs", "JavaScript (CommonJS)"],
  ["jsx", "JavaScript JSX"],
  ["ts", "TypeScript"],
  ["mts", "TypeScript (ESM)"],
  ["cts", "TypeScript (CommonJS)"],
  ["tsx", "TypeScript JSX"],
  ["d.ts", "TypeScript declarations"],
  ["json", "JSON"],
  ["jsonc", "JSON with comments"],
  ["yaml", "YAML"],
  ["yml", "YAML (.yml)"],
  ["toml", "TOML"],
  ["xml", "XML"],
  ["html", "HTML"],
  ["htm", "HTML (.htm)"],
  ["css", "CSS"],
  ["scss", "Sass"],
  ["sass", "Sass (indented)"],
  ["less", "Less"],
  ["vue", "Vue"],
  ["svelte", "Svelte"],
  ["astro", "Astro"],
  ["md", "Markdown"],
  ["mdx", "MDX"],
  ["java", "Java"],
  ["kt", "Kotlin"],
  ["kts", "Kotlin script"],
  ["scala", "Scala"],
  ["groovy", "Groovy"],
  ["gradle", "Gradle"],
  ["cs", "C#"],
  ["fs", "F#"],
  ["c", "C"],
  ["h", "C header"],
  ["cpp", "C++"],
  ["cc", "C++ (.cc)"],
  ["cxx", "C++ (.cxx)"],
  ["hpp", "C++ header"],
  ["go", "Go"],
  ["rs", "Rust"],
  ["py", "Python"],
  ["rb", "Ruby"],
  ["erb", "Ruby templates"],
  ["php", "PHP"],
  ["swift", "Swift"],
  ["dart", "Dart"],
  ["ex", "Elixir"],
  ["exs", "Elixir script"],
  ["erl", "Erlang"],
  ["hs", "Haskell"],
  ["clj", "Clojure"],
  ["lua", "Lua"],
  ["r", "R"],
  ["sql", "SQL"],
  ["sh", "Shell"],
  ["bash", "Bash"],
  ["ps1", "PowerShell"],
  ["tf", "Terraform"],
  ["hcl", "HCL"],
  ["dockerfile", "Dockerfile"],
  ["graphql", "GraphQL"],
  ["proto", "Protocol Buffers"],
])

/** The bare, lower-case extension: `*.js`, `.js` and `js` are all `js`. */
export const extensionOf = (raw: string): string => raw.trim().replace(/^\*/, "").replace(/^\./, "").toLowerCase()

/** The language a reader knows the extension by, or `.ext` when it has no name here. */
export const languageName = (raw: string): string => {
  const extension = extensionOf(raw)
  return NAMES.get(extension) ?? `.${extension}`
}
