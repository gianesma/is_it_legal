import { describe, expect, it } from "vitest";
import { candidateFor } from "./policy.js";
import { candidateForLink } from "./candidates.js";
import type { CandidateLabel } from "./candidates.js";

const link = (labels: CandidateLabel[], href = "https://example.com/") =>
  candidateForLink(labels, href);

describe("source-aware document candidates", () => {
  it("keeps the locked priority and vocabulary, and reports the matching source", () => {
    expect(
      link([{ source: "text", value: "Cookie Policy" }], "https://example.com/policy"),
    ).toEqual({
      candidate: "cookie",
      terms: ["cookie", "cookie policy"],
      matchedSources: ["text"],
    });
    expect(link([], "https://example.com/privacy")).toEqual({
      candidate: "privacy",
      terms: ["privacy"],
      matchedSources: ["href_path"],
    });
  });
  it("reads an accessible name, a title or an image alt when no visible text matches", () => {
    const href = "https://example.com/cookies";
    // The locked matcher cannot see this link: the plural path holds no whole-word indicator.
    expect(candidateFor("", href).candidate).toBeNull();
    expect(link([{ source: "aria_label", value: "Informativa cookie" }], href)).toMatchObject({
      candidate: "cookie",
      matchedSources: ["aria_label"],
    });
    expect(link([{ source: "title", value: "Cookie notice" }], href)).toMatchObject({
      candidate: "cookie",
      matchedSources: ["title"],
    });
    expect(link([{ source: "image_alt", value: "Cookie" }], href)).toMatchObject({
      candidate: "cookie",
      matchedSources: ["image_alt"],
      terms: ["cookie"],
    });
  });
  it("sorts terms and sources and ignores empty labels", () => {
    expect(
      link(
        [
          { source: "text", value: "  " },
          { source: "image_alt", value: "Cookie Policy" },
        ],
        "https://example.com/cookie",
      ),
    ).toEqual({
      candidate: "cookie",
      terms: ["cookie", "cookie policy"],
      matchedSources: ["href_path", "image_alt"],
    });
  });
  it("never turns a settings control into a document candidate", () => {
    for (const value of ["Preferenze cookie", "Cookie settings", "Gestisci il consenso"]) {
      expect(link([{ source: "text", value }], "https://example.com/")).toEqual({
        candidate: null,
        terms: [],
        matchedSources: [],
      });
    }
    // The same words are still a candidate when they name a document, not a control.
    expect(
      link([{ source: "text", value: "Cookie Policy" }], "https://example.com/").candidate,
    ).toBe("cookie");
  });
  it("reports nothing for unrelated or malformed references", () => {
    expect(
      link([{ source: "text", value: "Biscotti della casa" }], "https://example.com/"),
    ).toEqual({
      candidate: null,
      terms: [],
      matchedSources: [],
    });
    expect(candidateForLink([{ source: "text", value: "Cookie" }], "not a url")).toMatchObject({
      candidate: "cookie",
      matchedSources: ["text"],
    });
  });
});
