import { LinkMetadata } from "src/interfaces";
import { JsonFetcher, MetadataProvider } from "src/metadata/metadata_provider";
import { MovieMetadataService } from "src/metadata/movie_metadata_service";

export class ImdbMetadataProvider implements MetadataProvider {
  readonly name = "IMDb";

  constructor(
    private readonly movieMetadataService: MovieMetadataService = new MovieMetadataService()
  ) {}

  matches(url: string): boolean {
    return getImdbTitleId(url) !== undefined;
  }

  async fetch(
    url: string,
    fetchJson: JsonFetcher
  ): Promise<LinkMetadata | undefined> {
    const imdbId = getImdbTitleId(url);
    if (!imdbId) return;

    return this.movieMetadataService.fetchByImdbId(url, imdbId, fetchJson);
  }
}

export function getImdbTitleId(url: string): string | undefined {
  try {
    const parsedUrl = new URL(url);
    const hostname = parsedUrl.hostname.toLowerCase();

    if (hostname !== "imdb.com" && !hostname.endsWith(".imdb.com")) {
      return;
    }

    return parsedUrl.pathname
      .match(/\/title\/(tt\d+)(?:\/|$)/i)?.[1]
      .toLowerCase();
  } catch {
    return;
  }
}
