import { LinkMetadata } from "src/interfaces";
import { JsonFetcher } from "src/metadata/metadata_provider";
import {
  escapeYamlDoubleQuoted,
  isRecord,
  stringValue,
} from "src/metadata/value_utils";

const IMDB_FAVICON_URL = "https://www.imdb.com/favicon.ico";

export interface ImdbSuggestionMetadata {
  id: string;
  title: string;
  year?: string;
  cast?: string;
  image?: string;
  mediaType: "movie" | "series";
}

export interface CinemetaMetadata {
  title: string;
  year?: string;
  rating?: string;
  genres: string[];
  runtime?: string;
  description?: string;
  image?: string;
}

export interface MovieMetadataOverrides {
  title?: string;
  year?: string;
  description?: string;
  favicon?: string;
  image?: string;
}

export class MovieMetadataService {
  async fetchByImdbId(
    url: string,
    imdbId: string,
    fetchJson: JsonFetcher,
    overrides?: MovieMetadataOverrides
  ): Promise<LinkMetadata | undefined> {
    const suggestion = parseImdbSuggestion(
      await fetchJson(getImdbSuggestionUrl(imdbId)),
      imdbId
    );
    const mediaTypes: ("movie" | "series")[] = suggestion
      ? [suggestion.mediaType]
      : ["movie", "series"];

    let cinemeta: CinemetaMetadata | undefined;
    for (const mediaType of mediaTypes) {
      cinemeta = parseCinemetaMetadata(
        await fetchJson(getCinemetaUrl(imdbId, mediaType))
      );
      if (cinemeta) break;
    }

    return buildMovieLinkMetadata(url, suggestion, cinemeta, overrides);
  }
}

export function getImdbSuggestionUrl(imdbId: string): string {
  return `https://v2.sg.media-imdb.com/suggestion/x/${imdbId}.json`;
}

export function getCinemetaUrl(
  imdbId: string,
  mediaType: "movie" | "series"
): string {
  return `https://v3-cinemeta.strem.io/meta/${mediaType}/${imdbId}.json`;
}

export function parseImdbSuggestion(
  value: unknown,
  imdbId: string
): ImdbSuggestionMetadata | undefined {
  if (!isRecord(value) || !Array.isArray(value.d)) return;

  const result = value.d.find(
    (candidate) =>
      isRecord(candidate) &&
      typeof candidate.id === "string" &&
      candidate.id.toLowerCase() === imdbId.toLowerCase()
  );
  if (!isRecord(result) || typeof result.l !== "string") return;

  const qid = typeof result.qid === "string" ? result.qid : "";
  const category = typeof result.q === "string" ? result.q : "";
  const image = isRecord(result.i) ? stringValue(result.i.imageUrl) : undefined;

  return {
    id: imdbId,
    title: result.l,
    year: stringValue(result.y),
    cast: stringValue(result.s),
    image,
    mediaType: isSeries(qid, category) ? "series" : "movie",
  };
}

export function parseCinemetaMetadata(
  value: unknown
): CinemetaMetadata | undefined {
  if (!isRecord(value) || !isRecord(value.meta)) return;

  const meta = value.meta;
  const title = stringValue(meta.name);
  if (!title) return;

  const genres = Array.isArray(meta.genres)
    ? meta.genres.filter((genre): genre is string => typeof genre === "string")
    : [];

  return {
    title,
    year: stringValue(meta.releaseInfo) ?? stringValue(meta.year),
    rating: stringValue(meta.imdbRating),
    genres,
    runtime: formatRuntime(stringValue(meta.runtime)),
    description: stringValue(meta.description),
    image: stringValue(meta.poster),
  };
}

export function buildMovieLinkMetadata(
  url: string,
  suggestion?: ImdbSuggestionMetadata,
  cinemeta?: CinemetaMetadata,
  overrides?: MovieMetadataOverrides
): LinkMetadata | undefined {
  if (!suggestion && !cinemeta && !overrides?.title) return;

  const title = overrides?.title ?? cinemeta?.title ?? suggestion?.title;
  if (!title) return;

  const year = cinemeta?.year ?? suggestion?.year ?? overrides?.year;
  const rating = cinemeta?.rating;
  const genres = cinemeta?.genres.slice(0, 3).join(", ");
  let formattedTitle = `${title}${year ? ` (${year})` : ""}`;
  if (rating) formattedTitle += ` ⭐ ${rating}`;
  if (genres) formattedTitle += ` | ${genres}`;

  const descriptionParts = [cinemeta?.runtime, cinemeta?.description].filter(
    (part): part is string => Boolean(part)
  );
  const description =
    descriptionParts.join(" | ") ||
    suggestion?.cast ||
    overrides?.description ||
    undefined;

  return {
    url,
    title: escapeYamlDoubleQuoted(formattedTitle),
    description: description ? escapeYamlDoubleQuoted(description) : undefined,
    host: new URL(url).hostname,
    favicon: overrides?.favicon ?? IMDB_FAVICON_URL,
    image: suggestion?.image ?? cinemeta?.image ?? overrides?.image,
    indent: 0,
  };
}

function isSeries(qid: string, category: string): boolean {
  const value = `${qid} ${category}`.toLowerCase();
  return value.includes("series") || value.includes("mini-series");
}

function formatRuntime(value: string | undefined): string | undefined {
  const minutes = value?.match(/^(\d+)\s*min(?:utes?)?$/i)?.[1];
  if (!minutes) return value;

  const totalMinutes = Number(minutes);
  const hours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  if (!hours) return `${remainingMinutes}m`;
  return `${hours}h${remainingMinutes ? ` ${remainingMinutes}m` : ""}`;
}
