/**
 * Read access to the report content collections, without `astro:content`.
 *
 * `getCollection` and `getEntry` come from Astro's virtual `astro:content`
 * module, which only an app can import (see `collections.ts`). Code here that
 * reads collections takes a `ContentReader` instead, and each app passes its
 * own `getCollection` — the entries are typed from the same schemas the app
 * registers, so the two agree. Astro's `getEntry` is not taken: its return
 * type is conditional on the entry id and does not resolve for a generic
 * collection name, so `getEntry` here finds the entry in its collection.
 */

import type { z } from "astro/zod"

import type { reportCollectionDefinitions } from "./collections.js"

type Definitions = typeof reportCollectionDefinitions

export type CollectionName = keyof Definitions

export type CollectionData<K extends CollectionName> = z.output<Definitions[K]["schema"]>

export type CollectionEntry<K extends CollectionName> = Readonly<{ id: string; data: CollectionData<K> }>

export interface ContentReader {
  readonly getCollection: <K extends CollectionName>(name: K) => Promise<ReadonlyArray<CollectionEntry<K>>>
}

/** The entry of a collection with the given id, as Astro's `getEntry` returns it. */
export const getEntry = async <K extends CollectionName>(
  reader: ContentReader,
  name: K,
  id: string,
): Promise<CollectionEntry<K> | undefined> => (await reader.getCollection(name)).find((entry) => entry.id === id)
