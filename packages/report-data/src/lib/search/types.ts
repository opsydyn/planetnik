/**
 * The search index's shape, as Schemas.
 *
 * The types keep the names the builder and both sites' search components use.
 * The Schemas let a component hold documents in its Model and decode the index
 * it fetches, rather than casting the response.
 */

import { Schema } from "effect"

export const SearchDocumentKind = Schema.Literals([
  "page",
  "file",
  "unit",
  "contributor",
  "metric",
  "extension",
  "repository",
  "team",
])
export type SearchDocumentKind = typeof SearchDocumentKind.Type

export const SearchDocument = Schema.Struct({
  id: Schema.String,
  kind: SearchDocumentKind,
  title: Schema.String,
  subtitle: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  keywords: Schema.Array(Schema.String),
  route: Schema.String,
  section: Schema.String,
  rank: Schema.Number,
})
export type SearchDocument = typeof SearchDocument.Type

export const SearchIndexPayload = Schema.Struct({
  version: Schema.Literal(1),
  generatedAt: Schema.String,
  documents: Schema.Array(SearchDocument),
})
export type SearchIndexPayload = typeof SearchIndexPayload.Type
