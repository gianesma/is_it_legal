"use client";

import { useState } from "react";
import { SUPPORTED_COUNTRIES } from "./countries";

/**
 * Destination-market selector of the production form: same semantic values as the submitted
 * payload (the supported country codes and the worldwide flag), progressively expandable and
 * searchable, keyboard-operable native controls with touch targets of at least 44px.
 * The submitted payload is untouched — this is purely the presentation of the same state,
 * restyled to the approved Neo-Brutalist direction.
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
      <label className="nb-check">
        <input
          type="checkbox"
          checked={worldwide}
          onChange={(event) => {
            onWorldwideChange(event.target.checked);
            if (event.target.checked) onMarketsChange([]);
          }}
        />
        <span>
          <strong>Mercato mondiale (worldwide)</strong>
          <small className="nb-fine">
            Ambito esteso soggetto a revisione: non significa copertura mondiale.
          </small>
        </span>
      </label>

      <div>
        <button
          type="button"
          aria-expanded={open}
          disabled={worldwide}
          onClick={() => setOpen((value) => !value)}
          className="nb-button"
        >
          {worldwide
            ? "Mercati: worldwide"
            : markets.length > 0
              ? `Mercati selezionati: ${markets.length}`
              : "Scegli i mercati di destinazione"}
          <span aria-hidden="true">{open ? "▲" : "▼"}</span>
        </button>
        {!worldwide && markets.length > 0 && (
          <button
            type="button"
            onClick={() => onMarketsChange([])}
            className="nb-text-button nb-clear-markets"
          >
            svuota
          </button>
        )}

        {open && !worldwide && (
          <div className={`nb-market nb-country-list ${panelClassName}`}>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cerca un paese…"
              aria-label="Cerca un paese"
              className="nb-input"
            />
            <ul className="nb-country-options">
              {visible.map((country) => (
                <li key={country.code}>
                  <label className="nb-check">
                    <input
                      type="checkbox"
                      checked={markets.includes(country.code)}
                      onChange={(event) =>
                        onMarketsChange(
                          toggleMarketCode(markets, country.code, event.target.checked),
                        )
                      }
                    />
                    {country.name} ({country.code})
                  </label>
                </li>
              ))}
              {visible.length === 0 && (
                <li className="nb-fine">Nessun paese corrisponde alla ricerca.</li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
