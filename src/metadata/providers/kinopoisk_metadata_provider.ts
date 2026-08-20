import { LinkMetadata } from "src/interfaces";
import { JsonFetcher, MetadataProvider } from "src/metadata/metadata_provider";
import {
  buildMovieLinkMetadata,
  MovieMetadataOverrides,
  MovieMetadataService,
} from "src/metadata/movie_metadata_service";
import { isRecord } from "src/metadata/value_utils";

const KINOPOISK_FAVICON_URL = "https://st.kp.yandex.net/images/favicon.ico";
const WIKIDATA_HEADERS = {
  "Api-User-Agent":
    "Obsidian Auto Card Link (https://github.com/nekoshita/obsidian-auto-card-link)",
};

export interface KinopoiskReferenceMetadata {
  entityId: string;
  kinopoiskId: string;
  imdbId?: string;
  title: string;
  year?: string;
  description?: string;
  image?: string;
}

export class KinopoiskMetadataProvider implements MetadataProvider {
  readonly name = "Kinopoisk";

  constructor(
    private readonly movieMetadataService: MovieMetadataService = new MovieMetadataService()
  ) {}

  matches(url: string): boolean {
    return getKinopoiskTitleId(url) !== undefined;
  }

  async fetch(
    url: string,
    fetchJson: JsonFetcher
  ): Promise<LinkMetadata | undefined> {
    const kinopoiskId = getKinopoiskTitleId(url);
    if (!kinopoiskId) return;

    const search = await fetchJson(
      getWikidataSearchUrl(kinopoiskId),
      WIKIDATA_HEADERS
    );
    const entityId = parseWikidataSearch(search);
    if (!entityId) return;

    const entityValue = await fetchJson(
      getWikidataEntityUrl(entityId),
      WIKIDATA_HEADERS
    );
    const reference = parseWikidataEntity(entityValue, entityId, kinopoiskId);
    if (!reference) return;

    const overrides: MovieMetadataOverrides = {
      title: reference.title,
      year: reference.year,
      description: reference.description,
      favicon: KINOPOISK_FAVICON_URL,
      image: reference.image,
    };

    if (!reference.imdbId) {
      return buildMovieLinkMetadata(url, undefined, undefined, overrides);
    }

    return this.movieMetadataService.fetchByImdbId(
      url,
      reference.imdbId,
      fetchJson,
      overrides
    );
  }
}

export function getKinopoiskTitleId(url: string): string | undefined {
  try {
    const parsedUrl = new URL(url);
    const hostname = parsedUrl.hostname.toLowerCase();

    if (hostname !== "kinopoisk.ru" && !hostname.endsWith(".kinopoisk.ru")) {
      return;
    }

    return parsedUrl.pathname.match(/^\/(?:film|series)\/(\d+)(?:\/|$)/i)?.[1];
  } catch {
    return;
  }
}

export function getWikidataSearchUrl(kinopoiskId: string): string {
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: `haswbstatement:P2603=${kinopoiskId}`,
    srnamespace: "0",
    srlimit: "5",
    format: "json",
    formatversion: "2",
    origin: "*",
  });
  return `https://www.wikidata.org/w/api.php?${params.toString()}`;
}

export function parseWikidataSearch(value: unknown): string | undefined {
  if (!isRecord(value) || !isRecord(value.query)) return;

  const results = value.query.search;
  if (!Array.isArray(results)) return;

  for (const result of results) {
    if (!isRecord(result) || typeof result.title !== "string") continue;
    if (/^Q\d+$/.test(result.title)) return result.title;
  }
}

export function getWikidataEntityUrl(entityId: string): string {
  const params = new URLSearchParams({
    action: "wbgetentities",
    ids: entityId,
    props: "labels|descriptions|claims",
    languages: "ru|en",
    languagefallback: "1",
    format: "json",
    formatversion: "2",
    origin: "*",
  });
  return `https://www.wikidata.org/w/api.php?${params.toString()}`;
}

export function parseWikidataEntity(
  value: unknown,
  entityId: string,
  kinopoiskId: string
): KinopoiskReferenceMetadata | undefined {
  if (!isRecord(value) || !isRecord(value.entities)) return;

  const entity = value.entities[entityId];
  if (!isRecord(entity) || !isRecord(entity.claims)) return;
  if (!claimValues(entity.claims.P2603).includes(kinopoiskId)) return;

  const title =
    localizedValue(entity.labels, "ru") ?? localizedValue(entity.labels, "en");
  if (!title) return;

  const imdbId = claimValues(entity.claims.P345).find((id) =>
    /^tt\d+$/i.test(id)
  );
  const imageName = claimValues(entity.claims.P18)[0];
  const releaseYears = claimValues(entity.claims.P577)
    .map((date) => date.match(/[+-](\d{4})-/)?.[1])
    .filter((year): year is string => Boolean(year))
    .sort();

  return {
    entityId,
    kinopoiskId,
    imdbId: imdbId?.toLowerCase(),
    title,
    year: releaseYears[0],
    description:
      localizedValue(entity.descriptions, "ru") ??
      localizedValue(entity.descriptions, "en"),
    image: imageName
      ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(
          imageName
        )}`
      : undefined,
  };
}

function localizedValue(
  value: unknown,
  language: "ru" | "en"
): string | undefined {
  if (!isRecord(value)) return;
  const languageValue = value[language];
  if (!isRecord(languageValue)) return;
  const localized = languageValue.value;
  return typeof localized === "string"
    ? localized.trim() || undefined
    : undefined;
}

function claimValues(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((claim) => {
      if (!isRecord(claim) || !isRecord(claim.mainsnak)) return;
      const dataValue = claim.mainsnak.datavalue;
      if (!isRecord(dataValue)) return;

      const claimValue = dataValue.value;
      if (typeof claimValue === "string") return claimValue;
      if (isRecord(claimValue) && typeof claimValue.time === "string") {
        return claimValue.time;
      }
    })
    .filter((claim): claim is string => Boolean(claim));
}
