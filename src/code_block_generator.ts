import { Editor, Notice, requestUrl } from "obsidian";

import { LinkMetadata } from "src/interfaces";
import { EditorExtensions } from "src/editor_enhancements";
import { LinkMetadataParser } from "src/link_metadata_parser";

export class CodeBlockGenerator {
  editor: Editor;

  constructor(editor: Editor) {
    this.editor = editor;
  }

  async convertUrlToCodeBlock(url: string): Promise<void> {
    const selectedText = this.editor.getSelection();

    // Generate a unique id for find/replace operations.
    const pasteId = this.createBlockHash();
    const fetchingText = `[Fetching Data#${pasteId}](${url})`;

    // Instantly paste so you don't wonder if paste is broken
    this.editor.replaceSelection(fetchingText);

    const linkMetadata = await this.fetchLinkMetadata(url);

    const text = this.editor.getValue();
    const start = text.indexOf(fetchingText);

    if (start < 0) {
      console.log(
        `Unable to find text "${fetchingText}" in current editor, bailing out; link ${url}`
      );
      return;
    }

    const end = start + fetchingText.length;
    const startPos = EditorExtensions.getEditorPositionFromIndex(text, start);
    const endPos = EditorExtensions.getEditorPositionFromIndex(text, end);

    // if failed to link metadata, show notification and revert
    if (!linkMetadata) {
      new Notice("Couldn't fetch link metadata");
      this.editor.replaceRange(selectedText || url, startPos, endPos);
      return;
    }
    this.editor.replaceRange(this.genCodeBlock(linkMetadata), startPos, endPos);
  }

  genCodeBlock(linkMetadata: LinkMetadata): string {
    const codeBlockTexts = ["\n```cardlink"];
    codeBlockTexts.push(`url: ${linkMetadata.url}`);
    codeBlockTexts.push(`title: "${linkMetadata.title}"`);
    if (linkMetadata.description)
      codeBlockTexts.push(`description: "${linkMetadata.description}"`);
    if (linkMetadata.host) codeBlockTexts.push(`host: ${linkMetadata.host}`);
    if (linkMetadata.favicon)
      codeBlockTexts.push(`favicon: ${linkMetadata.favicon}`);
    if (linkMetadata.image) codeBlockTexts.push(`image: ${linkMetadata.image}`);
    codeBlockTexts.push("```\n");
    return codeBlockTexts.join("\n");
  }

  private async fetchLinkMetadata(
    url: string
  ): Promise<LinkMetadata | undefined> {
    const res = await (async () => {
      try {
        return requestUrl({ url });
      } catch (e) {
        console.log(e);
        return;
      }
    })();
    if (!res || res.status != 200) {
      console.log(`bad response. response status code was ${res?.status}`);
      return;
    }

    // Handle character encoding properly
    const decodedText = await this.decodeHtmlContent(res.arrayBuffer, res.text);
    const parser = new LinkMetadataParser(url, decodedText);
    return parser.parse();
  }

  private async decodeHtmlContent(
    arrayBuffer: ArrayBuffer,
    fallbackText: string
  ): Promise<string> {
    try {
      // First, try to detect charset from the raw bytes
      const uint8Array = new Uint8Array(arrayBuffer);
      const sampleText = new TextDecoder("utf-8", { fatal: false }).decode(
        uint8Array.slice(0, 2048)
      );

      // Look for charset declaration in meta tags
      const charsetMatch = sampleText.match(
        /<meta[^>]+(?:charset=["']?([^"'>\s]+)["']?|content=["'][^"']*charset=([^"'>\s;]+))/i
      );

      let detectedCharset = null;
      if (charsetMatch) {
        detectedCharset = (charsetMatch[1] || charsetMatch[2])?.toLowerCase();
      }

      // Handle common Japanese and Korean encodings
      if (detectedCharset) {
        const normalizedCharset = this.normalizeCharset(detectedCharset);
        if (normalizedCharset !== "utf-8") {
          try {
            const decoder = new TextDecoder(normalizedCharset, { fatal: true });
            return decoder.decode(uint8Array);
          } catch (e) {
            console.log(
              `Failed to decode with ${normalizedCharset}, falling back to UTF-8`
            );
          }
        }
      }

      // If no charset detected or UTF-8, try common encodings for garbled text
      if (this.isGarbledText(fallbackText)) {
        const encodingsToTry = ["shift_jis", "euc-kr", "euc-jp", "iso-2022-jp"];

        for (const encoding of encodingsToTry) {
          try {
            const decoder = new TextDecoder(encoding, { fatal: true });
            const decoded = decoder.decode(uint8Array);
            if (!this.isGarbledText(decoded)) {
              console.log(`Successfully decoded with ${encoding}`);
              return decoded;
            }
          } catch (e) {
            // Continue to next encoding
          }
        }
      }

      return fallbackText;
    } catch (e) {
      console.log("Error in charset detection/decoding:", e);
      return fallbackText;
    }
  }

  private normalizeCharset(charset: string): string {
    const normalized = charset.toLowerCase().replace(/[-_]/g, "");

    // Map common charset aliases
    const charsetMap: { [key: string]: string } = {
      shiftjis: "shift_jis",
      sjis: "shift_jis",
      xsjis: "shift_jis",
      euckr: "euc-kr",
      ksc56011987: "euc-kr",
      eucjp: "euc-jp",
      iso2022jp: "iso-2022-jp",
      utf8: "utf-8",
      iso88591: "iso-8859-1",
      latin1: "iso-8859-1",
    };

    return charsetMap[normalized] || charset;
  }

  private isGarbledText(text: string): boolean {
    // Check for common garbled text patterns
    const garbledPatterns = [
      /[\u{FFFD}]/gu, // Unicode replacement character
      /[\u{25A0}\u{25A1}\u{25B2}\u{25B3}\u{25BC}\u{25BD}\u{25C6}\u{25C7}]/gu, // Common replacement symbols
      /\?{3,}/g, // Multiple question marks
    ];

    // High ratio of non-ASCII characters that look like encoding artifacts
    const suspiciousChars = text.match(
      /[\u00C0-\u00FF\u0100-\u017F\u0180-\u024F]/g
    );
    const totalChars = text.length;

    return (
      garbledPatterns.some((pattern) => pattern.test(text)) ||
      (suspiciousChars !== null && suspiciousChars.length / totalChars > 0.1)
    );
  }

  private createBlockHash(): string {
    let result = "";
    const characters = "abcdefghijklmnopqrstuvwxyz0123456789";
    const charactersLength = characters.length;
    for (let i = 0; i < 4; i++) {
      result += characters.charAt(Math.floor(Math.random() * charactersLength));
    }
    return result;
  }
}
