"use client";

import { useState } from "react";
import { SUPPORTED_COUNTRIES } from "./countries";

/**
 * Destination-market selector of the production form: same semantic values as the submitted
 * payload (the supported country codes and the worldwide flag), progressively expandable and
 * searchable, keyboard-operable native controls with touch targets of at least 44px.
 * The submitted payload is untouched — this is purely the presentation of the same state.
 */

/** Pure search over the supported countries (case-insensitive name and code). */
export function filterMarketCountries(query: string): readonly {
  code: string;
  name: string;
}[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return SUPPORTED_COUNTRIES;
  return SUPPORTED_COUNTRIES.filter((country) =>
    `${country.name} ${country.code}`.toLowerCase().includes(needle),
  );
}

/** Pure selection toggle with the same semantics as the production checkbox grid. */
export function toggleMarketCode(
  markets: readonly string[],
  code: string,
  checked: boolean,
): string[] {
  if (checked) return markets.includes(code) ? [...markets] : [...markets, code];
  return markets.filter((item) => item !== code);
}

export interface MarketSelectorProps {
  worldwide: boolean;
  onWorldwideChange(value: boolean): void;
  markets: string[];
  onMarketsChange(markets: string[]): void;
  className?: string;
  panelClassName?: string;
}

export function MarketSelector({
  worldwide,
  onWorldwideChange,
  markets,
  onMarketsChange,
  className = "",
  panelClassName = "",
}: MarketSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const visible = filterMarketCountries(query);

  return (
    <div className={className}>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 shadow-sm transition-colors has-checked:border-indigo-300 has-checked:bg-indigo-50/50">
        <input
          type="checkbox"
          checked={worldwide}
          onChange={(event) => {
            onWorldwideChange(event.target.checked);
            if (event.target.checked) onMarketsChange([]);
          }}
          className="mt-1 h-5 w-5 shrink-0 accent-indigo-600"
        />
        <span className="text-sm text-zinc-800">
          <span className="font-medium">Mercato mondiale (worldwide)</span>
          <span className="block text-xs leading-relaxed text-zinc-500">
            Ambito esteso soggetto a revisione: non significa copertura mondiale.
          </span>
        </span>
      </label>

      <div className="mt-2">
        <button
          type="button"
          aria-expanded={open}
          disabled={worldwide}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 shadow-sm hover:border-zinc-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {worldwide
            ? "Mercati: worldwide"
            : markets.length > 0
              ? `Mercati selezionati: ${markets.length}`
              : "Scegli i mercati di destinazione"}
          <span aria-hidden="true" className="ml-1 text-xs text-zinc-400">
            {open ? "▲" : "▼"}
          </span>
        </button>
        {!worldwide && markets.length > 0 && (
          <button
            type="button"
            onClick={() => onMarketsChange([])}
            className="ml-2 min-h-11 rounded-lg px-2 text-xs text-zinc-500 underline underline-offset-2 hover:text-zinc-800"
          >
            svuota
          </button>
        )}

        {open && !worldwide && (
          <div
            className={`mt-2 max-h-72 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-3 shadow-sm ${panelClassName}`}
          >
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cerca un paese…"
              aria-label="Cerca un paese"
              className="mb-2 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            />
            <ul className="space-y-0.5">
              {visible.map((country) => (
                <li key={country.code}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-sm text-zinc-800">
                    <input
                      type="checkbox"
                      checked={markets.includes(country.code)}
                      onChange={(event) =>
                        onMarketsChange(
                          toggleMarketCode(markets, country.code, event.target.checked),
                        )
                      }
                      className="h-4 w-4 shrink-0 accent-indigo-600"
                    />
                    {country.name} ({country.code})
                  </label>
                </li>
              ))}
              {visible.length === 0 && (
                <li className="px-1 py-2 text-xs text-zinc-500">
                  Nessun paese corrisponde alla ricerca.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
