import { AUDIT_DISCLAIMER, PRODUCT_NAME } from "@site-compliance/shared";
import { Button, Field } from "@site-compliance/ui";

const inputClass = "w-full rounded border border-slate-300 bg-white px-3 py-2 text-base";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <p className="mb-3 text-sm text-slate-600">Base di sviluppo · applicazione attiva</p>
      <h1 className="break-words text-3xl font-semibold">{PRODUCT_NAME}</h1>
      <p className="mt-4 leading-relaxed text-slate-700">
        Audit tecnico di siti web pubblicamente accessibili: fatti osservati, prove, regole
        applicate e possibili rischi di non conformità, con indicazione degli elementi che
        richiedono una verifica umana.
      </p>
      <section
        aria-labelledby="request-title"
        className="mt-8 space-y-5 rounded border border-slate-200 bg-white p-6"
      >
        <h2 id="request-title" className="text-lg font-medium">
          Prepara un audit
        </h2>
        <Field id="website-url" label="URL del sito">
          <input
            id="website-url"
            name="url"
            type="url"
            placeholder="https://example.com"
            autoComplete="url"
            className={inputClass}
            aria-describedby="scan-status"
          />
        </Field>
        <Field id="legal-country" label="Paese della sede legale">
          <select id="legal-country" className={inputClass} disabled defaultValue="">
            <option value="">Selettore disponibile in una fase successiva</option>
          </select>
        </Field>
        <Field id="target-market" label="Paesi o mercati di destinazione">
          <select id="target-market" className={inputClass} disabled defaultValue="">
            <option value="">Selettore disponibile in una fase successiva</option>
          </select>
        </Field>
        <Button disabled aria-describedby="scan-status">
          Scansione non ancora disponibile
        </Button>
        <p id="scan-status" className="text-sm text-slate-600">
          Interfaccia dimostrativa. L’URL inserito non viene inviato e non avvia richieste al sito.
        </p>
      </section>
      <p className="mt-6 text-sm leading-relaxed text-slate-600">{AUDIT_DISCLAIMER}</p>
    </main>
  );
}
