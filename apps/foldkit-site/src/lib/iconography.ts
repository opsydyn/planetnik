const fallbackTechnologyIconName = "devicon:devicon"

const technologyIconNamesByExtension = {
  astro: "devicon:astro",
  bash: "devicon:bash",
  c: "devicon:c",
  cjs: "devicon:javascript",
  cpp: "devicon:cplusplus",
  cs: "devicon:csharp",
  css: "devicon:css3",
  dockerfile: "devicon:docker",
  go: "devicon:go",
  htm: "devicon:html5",
  html: "devicon:html5",
  java: "devicon:java",
  js: "devicon:javascript",
  json: "devicon:json",
  jsx: "devicon:javascript",
  kt: "devicon:kotlin",
  kts: "devicon:kotlin",
  md: "devicon:markdown",
  mjs: "devicon:javascript",
  mts: "devicon:typescript",
  php: "devicon:php",
  py: "devicon:python",
  rb: "devicon:ruby",
  rs: "devicon:rust",
  scala: "devicon:scala",
  sh: "devicon:bash",
  swift: "devicon:swift",
  toml: "devicon:devicon",
  ts: "devicon:typescript",
  tsx: "devicon:typescript",
  vue: "devicon:vuejs",
  xml: "devicon:xml",
  yaml: "devicon:yaml",
  yml: "devicon:yaml",
} as const

function normalizeFileExtension(extension: string): string {
  return extension.trim().replace(/^\./, "").toLowerCase()
}

export function getTechnologyIconName(extension: string): string {
  const normalizedExtension = normalizeFileExtension(extension)
  return (
    technologyIconNamesByExtension[normalizedExtension as keyof typeof technologyIconNamesByExtension] ??
    fallbackTechnologyIconName
  )
}
