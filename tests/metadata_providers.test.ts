import { strict as assert } from "assert";

import { JsonFetcher } from "src/metadata/metadata_provider";
import {
  getCinemetaUrl,
  getImdbSuggestionUrl,
  MovieMetadataService,
} from "src/metadata/movie_metadata_service";
import {
  getImdbTitleId,
  ImdbMetadataProvider,
} from "src/metadata/providers/imdb_metadata_provider";
import {
  getKinopoiskTitleId,
  getWikidataEntityUrl,
  getWikidataSearchUrl,
  KinopoiskMetadataProvider,
} from "src/metadata/providers/kinopoisk_metadata_provider";

const imdbId = "tt0309047";
const kinopoiskId = "41431";

function claim(value: unknown): unknown {
  return { mainsnak: { datavalue: { value } } };
}

function createFetcher(responses: Map<string, unknown>): JsonFetcher {
  return async (url) => responses.get(url);
}

async function testImdbProvider(): Promise<void> {
  const localizedUrl = `https://www.imdb.com/de/title/${imdbId}`;
  assert.equal(getImdbTitleId(localizedUrl), imdbId);
  assert.equal(
    getImdbTitleId(`https://imdb.com.evil.test/title/${imdbId}`),
    undefined
  );

  const responses = new Map<string, unknown>([
    [
      getImdbSuggestionUrl(imdbId),
      {
        d: [
          {
            id: imdbId,
            l: "War",
            y: 2002,
            s: "Aleksey Chadov, Ian Kelly",
            qid: "movie",
            i: { imageUrl: "https://m.media-amazon.com/war.jpg" },
          },
        ],
      },
    ],
    [
      getCinemetaUrl(imdbId, "movie"),
      {
        meta: {
          name: "War",
          releaseInfo: "2002",
          imdbRating: 7.5,
          genres: ["Action", "Drama", "War"],
          runtime: "120 min",
          description: "Two former hostages return to Chechnya.",
        },
      },
    ],
  ]);
  const provider = new ImdbMetadataProvider(new MovieMetadataService());
  const metadata = await provider.fetch(localizedUrl, createFetcher(responses));

  assert.equal(metadata?.title, "War (2002) ⭐ 7.5 | Action, Drama, War");
  assert.equal(
    metadata?.description,
    "2h | Two former hostages return to Chechnya."
  );
  assert.equal(metadata?.image, "https://m.media-amazon.com/war.jpg");
}

async function testKinopoiskProvider(): Promise<void> {
  const url = `https://www.kinopoisk.ru/film/${kinopoiskId}/?socialAlias=test`;
  assert.equal(getKinopoiskTitleId(url), kinopoiskId);
  assert.equal(
    getKinopoiskTitleId(`https://kinopoisk.ru.evil.test/film/${kinopoiskId}/`),
    undefined
  );

  const entityId = "Q866673";
  const responses = new Map<string, unknown>([
    [
      getWikidataSearchUrl(kinopoiskId),
      { query: { search: [{ title: entityId }] } },
    ],
    [
      getWikidataEntityUrl(entityId),
      {
        entities: {
          [entityId]: {
            labels: { ru: { value: "Война" }, en: { value: "War" } },
            descriptions: { ru: { value: "российский фильм 2002 года" } },
            claims: {
              P2603: [claim(kinopoiskId)],
              P345: [claim(imdbId)],
              P18: [claim("War poster.jpg")],
              P577: [claim({ time: "+2002-03-14T00:00:00Z" })],
            },
          },
        },
      },
    ],
    [
      getImdbSuggestionUrl(imdbId),
      {
        d: [
          {
            id: imdbId,
            l: "War",
            y: 2002,
            qid: "movie",
            i: { imageUrl: "https://m.media-amazon.com/war.jpg" },
          },
        ],
      },
    ],
    [
      getCinemetaUrl(imdbId, "movie"),
      {
        meta: {
          name: "War",
          releaseInfo: "2002",
          imdbRating: 7.5,
          genres: ["Action", "Drama", "War"],
          runtime: "120 min",
        },
      },
    ],
  ]);
  const provider = new KinopoiskMetadataProvider(new MovieMetadataService());
  const metadata = await provider.fetch(url, createFetcher(responses));

  assert.equal(metadata?.title, "Война (2002) ⭐ 7.5 | Action, Drama, War");
  assert.equal(metadata?.host, "www.kinopoisk.ru");
  assert.equal(metadata?.image, "https://m.media-amazon.com/war.jpg");
  assert.equal(
    metadata?.favicon,
    "https://st.kp.yandex.net/images/favicon.ico"
  );
}

async function testKinopoiskFallbackWithoutImdbId(): Promise<void> {
  const fallbackId = "999999";
  const entityId = "Q1";
  const url = `https://www.kinopoisk.ru/series/${fallbackId}/`;
  const responses = new Map<string, unknown>([
    [
      getWikidataSearchUrl(fallbackId),
      { query: { search: [{ title: entityId }] } },
    ],
    [
      getWikidataEntityUrl(entityId),
      {
        entities: {
          [entityId]: {
            labels: { en: { value: "Example series" } },
            descriptions: { en: { value: "example description" } },
            claims: {
              P2603: [claim(fallbackId)],
              P577: [claim({ time: "+2020-01-01T00:00:00Z" })],
            },
          },
        },
      },
    ],
  ]);
  const provider = new KinopoiskMetadataProvider(new MovieMetadataService());
  const metadata = await provider.fetch(url, createFetcher(responses));

  assert.equal(metadata?.title, "Example series (2020)");
  assert.equal(metadata?.description, "example description");
}

async function run(): Promise<void> {
  await testImdbProvider();
  await testKinopoiskProvider();
  await testKinopoiskFallbackWithoutImdbId();
  console.log("Metadata provider tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
