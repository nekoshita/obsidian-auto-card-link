import { LinkMetadata } from "src/interfaces";

export type JsonFetcher = (
  url: string,
  headers?: Record<string, string>
) => Promise<unknown | undefined>;

export interface MetadataProvider {
  readonly name: string;

  matches(url: string): boolean;

  fetch(url: string, fetchJson: JsonFetcher): Promise<LinkMetadata | undefined>;
}
