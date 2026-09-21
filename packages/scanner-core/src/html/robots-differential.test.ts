import { describe, expect, it } from "vitest";
import { matchLength, robotsAllows } from "./robots.js";
import type { RobotsRule } from "./robots.js";

/**
 * Differential test: the production matcher is compared against a complete
 * reference oracle on exhaustive small inputs. The oracle implements the RFC 9309
 * semantics by construction — the pattern (segments joined by arbitrary strings,
 * `*` matching any characters, slash included) must match the path starting at
 * the FIRST octet, consuming the WHOLE path when `$` is present — with the
 * matched length defined as the maximal end position over all valid
 * instantiations. It is a memoized existential search, complete by construction.
 */
function oracleMatch(segments: readonly string[], anchored: boolean, path: string): number {
  const length = path.length;
  const count = segments.length;
  const memo = new Map<number, number>();
  const visit = (index: number, position: number): number => {
    const memoKey = index * (length + 1) + position;
    const hit = memo.get(memoKey);
    if (hit !== undefined) return hit;
    let result: number;
    if (index === count) {
      result = anchored ? (position === length ? length : -1) : position;
    } else {
      const segment = segments[index];
      if (segment === undefined || segment === "") {
        result = Math.max(
          visit(index + 1, position),
          position < length ? visit(index, position + 1) : -1,
        );
      } else {
        // The implicit wildcard before this segment may consume [position, q):
        // try every occurrence. The first literal of the pattern must sit at
        // the first octet of the path (RFC 9309 §2.2.2), so q is fixed to 0 there.
        const min = index === 0 ? 0 : position;
        const max = index === 0 ? 0 : length - segment.length;
        result = -1;
        for (let q = min; q <= max; q++) {
          if (path.startsWith(segment, q)) {
            const rest = visit(index + 1, q + segment.length);
            if (rest > result) result = rest;
          }
        }
      }
    }
    memo.set(memoKey, result);
    return result;
  };
  return visit(0, 0);
}

const PATTERN_ALPHABET = ["a", "b", "*"];
const PATH_ALPHABET = ["a", "b"];

function patternStrings(maxLength: number): string[] {
  const out: string[] = [""];
  for (let length = 1; length <= maxLength; length++) {
    const next: string[] = [];
    for (const prefix of out) for (const char of PATTERN_ALPHABET) next.push(prefix + char);
    out.push(...next);
  }
  return out;
}

function pathStrings(maxLength: number): string[] {
  const out: string[] = [""];
  for (let length = 1; length <= maxLength; length++) {
    const next: string[] = [];
    for (const prefix of out) for (const char of PATH_ALPHABET) next.push(prefix + char);
    out.push(...next);
  }
  return out;
}

interface PatternCase {
  label: string;
  segments: string[];
  anchored: boolean;
}

function patternCases(maxLength: number): PatternCase[] {
  const cases: PatternCase[] = [];
  for (const source of patternStrings(maxLength)) {
    if (source === "") continue;
    cases.push({ label: source, segments: source.split("*"), anchored: false });
    cases.push({ label: `${source}$`, segments: source.split("*"), anchored: true });
  }
  return cases;
}

const ruleFor = (caseItem: PatternCase, allow = false): RobotsRule => ({
  pattern: caseItem.label,
  allow,
  segments: caseItem.segments,
  anchored: caseItem.anchored,
});

describe("robots matcher differential against a complete oracle", () => {
  it("matches exhaustively over small alphabets with zero false allow/deny and zero span mismatches", () => {
    const cases = patternCases(4);
    const paths = pathStrings(6);
    const falseAllow: string[] = [];
    const falseDeny: string[] = [];
    const spanMismatch: string[] = [];
    for (const caseItem of cases) {
      const rule = ruleFor(caseItem);
      for (const path of paths) {
        const expected = oracleMatch(caseItem.segments, caseItem.anchored, path);
        const actual = matchLength(path, rule);
        if (expected === -1 && actual !== null)
          falseAllow.push(`${caseItem.label} vs "${path}" (expected no match, got ${actual})`);
        else if (expected !== -1 && actual === null)
          falseDeny.push(`${caseItem.label} vs "${path}" (expected ${expected}, got no match)`);
        else if (expected !== -1 && actual !== expected)
          spanMismatch.push(
            `${caseItem.label} vs "${path}" (oracle ${expected}, matcher ${actual})`,
          );
      }
    }
    expect({
      patterns: cases.length,
      paths: paths.length,
      comparisons: cases.length * paths.length,
      falseAllow: falseAllow.length,
      falseDeny: falseDeny.length,
      spanMismatch: spanMismatch.length,
      examples: [...falseAllow, ...falseDeny, ...spanMismatch].slice(0, 6),
    }).toEqual({
      patterns: cases.length,
      paths: paths.length,
      comparisons: cases.length * paths.length,
      falseAllow: 0,
      falseDeny: 0,
      spanMismatch: 0,
      examples: [],
    });
  });

  it("agrees with the oracle on longest-match decisions for every rule pair", () => {
    const cases = patternCases(2);
    const paths = pathStrings(5);
    const decisionMismatch: string[] = [];
    for (const first of cases) {
      for (const second of cases) {
        for (const allowFirst of [false, true]) {
          for (const allowSecond of [false, true]) {
            const one = ruleFor(first, allowFirst);
            const two = ruleFor(second, allowSecond);
            for (const path of paths) {
              const span1 = oracleMatch(one.segments, one.anchored, path);
              const span2 = oracleMatch(two.segments, two.anchored, path);
              let bestAllow: boolean | null = null;
              if (span1 !== -1 && (span2 === -1 || span1 > span2 || (span1 === span2 && one.allow)))
                bestAllow = one.allow;
              else if (span2 !== -1) bestAllow = two.allow;
              const expected = bestAllow !== false;
              const actual = robotsAllows(path, [one, two]);
              if (actual !== expected)
                decisionMismatch.push(
                  `${one.pattern}${one.allow ? " (allow)" : ""} + ${two.pattern}${two.allow ? " (allow)" : ""} vs "${path}"`,
                );
            }
          }
        }
      }
    }
    expect({
      comparisons: 0,
      mismatches: decisionMismatch.length,
      examples: decisionMismatch.slice(0, 5),
    }).toEqual({ comparisons: 0, mismatches: 0, examples: [] });
  });
});
