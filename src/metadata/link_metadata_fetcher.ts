import { requestUrl } from "obsidian";

import { LinkMetadata } from "src/interfaces";
import { LinkMetadataParser } from "src/link_metadata_parser";
import { JsonFetcher, MetadataProvider } from "src/metadata/metadata_provider";
import { MovieMetadataService } from "src/metadata/movie_metadata_service";
import { ImdbMetadataProvider } from "src/metadata/providers/imdb_metadata_provider";
import { KinopoiskMetadataProvider } from "src/metadata/providers/kinopoisk_metadata_provider";

export class LinkMetadataFetcher {
  private readonly providers: MetadataProvider[];

  constructor(providers?: MetadataProvider[]) {
    if (providers) {
      this.providers = providers;
      return;
    }

    const movieMetadataService = new MovieMetadataService();
    this.providers = [
      new ImdbMetadataProvider(movieMetadataService),
      new KinopoiskMetadataProvider(movieMetadataService),
    ];
  }

  async fetch(url: string): Promise<LinkMetadata | undefined> {
    const provider = this.providers.find((candidate) => candidate.matches(url));
    if (provider) {
      try {
        return await provider.fetch(url, this.fetchJson);
      } catch (error) {
        console.log(
          `${provider.name} metadata provider failed for ${url}`,
          error
        );
        return;
      }
    }

    return this.fetchHtmlMetadata(url);
  }

  private async fetchHtmlMetadata(
    url: string
  ): Promise<LinkMetadata | undefined> {
    try {
      const res = await requestUrl({ url });
      if (res.status !== 200 || !res.text) {
        console.log(`bad response. response status code was ${res.status}`);
        return;
      }

      const parser = new LinkMetadataParser(url, res.text);
      return parser.parse();
    } catch (error) {
      console.log(`failed to fetch link metadata for ${url}`, error);
      return;
    }
  }

  private fetchJson: JsonFetcher = async (url, headers) => {
    try {
      const res = await requestUrl({ url, headers });
      if (res.status !== 200 || !res.text) {
        console.log(
          `bad metadata provider response from ${url}: status ${res.status}`
        );
        return;
      }
      return JSON.parse(res.text) as unknown;
    } catch (error) {
      console.log(
        `failed to fetch metadata provider response from ${url}`,
        error
      );
      return;
    }
  };
}
