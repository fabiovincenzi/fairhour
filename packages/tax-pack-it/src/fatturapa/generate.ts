/**
 * FatturaPA FPR12 XML generator (docs/tax-packs/it.md, section 13). A pure function of the
 * `InvoiceComputation` and the supplier/customer data: no clock, no I/O, no randomness.
 *
 * The computation's `exportCodes` carry every tax code, so this module makes no tax decision:
 * it only arranges the amounts the engine computed in the FatturaPA structure. Its output is
 * validated against the official schemas in `./xsd` (FPA-003).
 */
import {
  add,
  decimalToString,
  normalizeDecimal,
  rescaleDecimal,
  subtract,
  toDecimalString,
  type Decimal,
  type Money,
} from "@fairhour/money";
import {
  coreMessages,
  formatMessage,
  mergeCatalogs,
  type Component,
  type ComputedLine,
  type InvoiceComputation,
  type MessageRef,
  type TaxSummaryEntry,
} from "@fairhour/tax-core";
import { itMessages } from "../messages/index";
import { FatturaPaError } from "./errors";
import type {
  FatturaPaAddress,
  FatturaPaInput,
  FatturaPaParty,
  FatturaPaSupplier,
  FatturaPaTransmission,
} from "./types";
import { element, serializeXml, type XmlChild, type XmlElement } from "./xml";

const FATTURAPA_NAMESPACE = "http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2";
const NO_RECIPIENT_CODE = "0000000";
const CAUSALE_MAX_LENGTH = 200;
const RIFERIMENTO_MAX_LENGTH = 100;

const CATALOGS = mergeCatalogs(coreMessages, itMessages);

/** Formats a message of the computation in Italian, the document locale of the pack. */
function italian(ref: MessageRef): string {
  return formatMessage(ref, CATALOGS, "it");
}

/** Amounts are exact decimal strings with the currency exponent (`toDecimalString`). */
function amountText(value: Money): string {
  return toDecimalString(value);
}

/** Rates in FatturaPA carry two decimals (`22.00`, `4.00`, `20.00`). */
function rateText(rate: Decimal): string {
  return decimalToString(rescaleDecimal(normalizeDecimal(rate), 2, "halfUp"));
}

/**
 * `Quantita` and `PrezzoUnitario` keep their significant decimals, with the two to eight the
 * schema requires (`20.00`, `0.125`): its patterns refuse `20`.
 */
function decimalText(value: Decimal): string {
  const normalized = normalizeDecimal(value);
  return decimalToString(
    normalized.scale < 2 ? rescaleDecimal(normalized, 2, "halfUp") : normalized,
  );
}

/** FatturaPA `UnitaMisura` codes; a lump sum has no unit. */
const UNIT_CODES: Readonly<Partial<Record<ComputedLine["unit"], string>>> = {
  hour: "ORE",
  day: "GG",
  km: "KM",
  item: "PZ",
};

interface DocumentContext {
  readonly computation: InvoiceComputation;
  readonly groups: ReadonlyMap<string, TaxSummaryEntry>;
  /** Stamp duty allocated to each group: it is not part of `DatiRiepilogo` (it is in `DatiBollo`). */
  readonly stampDuty: ReadonlyMap<string, Money>;
  readonly esigibilita: string | undefined;
}

function groupOf(context: DocumentContext, groupId: string): TaxSummaryEntry {
  const group = context.groups.get(groupId);
  if (group === undefined) {
    throw new FatturaPaError(
      "missing-group",
      `The computation has no summary row for group "${groupId}"`,
    );
  }
  return group;
}

function naturaOf(group: TaxSummaryEntry): string | undefined {
  return group.exportCodes?.["fatturapa.Natura"];
}

function aliquotaOf(group: TaxSummaryEntry): string {
  return group.rate === undefined ? "0.00" : rateText(group.rate);
}

function requiredRate(component: Component): string {
  if (component.rate === undefined) {
    throw new FatturaPaError("missing-rate", `Component "${component.id}" has no rate`);
  }
  return rateText(component.rate);
}

function requiredCode(component: Component, key: string): string {
  const code = component.exportCodes?.[key];
  if (code === undefined) {
    throw new FatturaPaError(
      "missing-export-code",
      `Component "${component.id}" has no FatturaPA code "${key}"`,
    );
  }
  return code;
}

/** A plain line of `DettaglioLinee`. */
function lineElement(context: DocumentContext, line: ComputedLine, number: number): XmlElement {
  const group = groupOf(context, line.groupId);
  const children: XmlChild[] = [
    element("NumeroLinea", [String(number)]),
    element("Descrizione", [line.description]),
    element("Quantita", [decimalText(line.quantity)]),
  ];
  const unit = UNIT_CODES[line.unit];
  if (unit !== undefined) children.push(element("UnitaMisura", [unit]));
  children.push(
    element("PrezzoUnitario", [decimalText(line.unitPrice.amount)]),
    element("PrezzoTotale", [amountText(line.net)]),
    element("AliquotaIVA", [aliquotaOf(group)]),
  );
  const natura = naturaOf(group);
  if (natura !== undefined) children.push(element("Natura", [natura]));
  return element("DettaglioLinee", children);
}

/**
 * A surcharge (the lawyers' general expenses) as its own `DettaglioLinee` row, once per tax group,
 * so that `DatiRiepilogo` reconciles with the lines and the cassa contributions.
 */
function surchargeLines(context: DocumentContext, firstNumber: number): XmlElement[] {
  const elements: XmlElement[] = [];
  let number = firstNumber;
  for (const component of context.computation.components) {
    if (component.kind !== "surcharge") continue;
    for (const allocation of component.allocations) {
      const group = groupOf(context, allocation.groupId);
      number += 1;
      const children: XmlChild[] = [
        element("NumeroLinea", [String(number)]),
        element("Descrizione", [italian(component.label)]),
        element("Quantita", ["1.00"]),
        element("PrezzoUnitario", [amountText(allocation.amount)]),
        element("PrezzoTotale", [amountText(allocation.amount)]),
        element("AliquotaIVA", [aliquotaOf(group)]),
      ];
      const natura = naturaOf(group);
      if (natura !== undefined) children.push(element("Natura", [natura]));
      elements.push(element("DettaglioLinee", children));
    }
  }
  return elements;
}

/** `DatiRitenuta` of every withholding component. */
function ritenutaElements(components: readonly Component[]): XmlElement[] {
  return components
    .filter((component) => component.kind === "withholding")
    .map((component) => {
      const children: XmlChild[] = [
        element("TipoRitenuta", [requiredCode(component, "fatturapa.TipoRitenuta")]),
        element("ImportoRitenuta", [amountText(component.amount)]),
        element("AliquotaRitenuta", [requiredRate(component)]),
      ];
      const causale = component.exportCodes?.["fatturapa.CausalePagamento"];
      if (causale !== undefined) children.push(element("CausalePagamento", [causale]));
      return element("DatiRitenuta", children);
    });
}

/** `DatiBollo` of the stamp-duty component, charged to the client or absorbed. */
function bolloElements(components: readonly Component[]): XmlElement[] {
  return components
    .filter((component) => component.kind === "stamp-duty")
    .map((component) => {
      const virtual = component.exportCodes?.["fatturapa.BolloVirtuale"] ?? "SI";
      const amount =
        component.exportCodes?.["fatturapa.ImportoBollo"] ?? amountText(component.amount);
      return element("DatiBollo", [
        element("BolloVirtuale", [virtual]),
        element("ImportoBollo", [amount]),
      ]);
    });
}

/** `DatiCassaPrevidenziale` of every contribution, once per tax group it is allocated to. */
function cassaElements(context: DocumentContext, components: readonly Component[]): XmlElement[] {
  const elements: XmlElement[] = [];
  for (const component of components) {
    if (component.kind !== "contribution") continue;
    const tipoCassa = requiredCode(component, "fatturapa.TipoCassa");
    const ritenuta = component.exportCodes?.["fatturapa.Ritenuta"];
    const alCassa = requiredRate(component);
    for (const allocation of component.allocations) {
      const group = groupOf(context, allocation.groupId);
      const children: XmlChild[] = [
        element("TipoCassa", [tipoCassa]),
        element("AlCassa", [alCassa]),
        element("ImportoContributoCassa", [amountText(allocation.amount)]),
        element("ImponibileCassa", [amountText(allocation.base)]),
        element("AliquotaIVA", [aliquotaOf(group)]),
      ];
      // The schema knows only `SI`: a contribution without withholding omits the element.
      if (ritenuta === "SI") children.push(element("Ritenuta", ["SI"]));
      const natura = naturaOf(group);
      if (natura !== undefined) children.push(element("Natura", [natura]));
      elements.push(element("DatiCassaPrevidenziale", children));
    }
  }
  return elements;
}

/** `DatiRiepilogo`: one row per tax group, with `Natura` when the group carries no VAT. */
function riepilogoElement(context: DocumentContext, group: TaxSummaryEntry): XmlElement {
  const duty = context.stampDuty.get(group.groupId);
  const imponibile = duty === undefined ? group.base : subtract(group.base, duty);
  const children: XmlChild[] = [element("AliquotaIVA", [aliquotaOf(group)])];
  const natura = naturaOf(group);
  if (natura !== undefined) children.push(element("Natura", [natura]));
  children.push(
    element("ImponibileImporto", [amountText(imponibile)]),
    element("Imposta", [amountText(group.tax)]),
  );
  if (group.treatment === "taxable" && context.esigibilita !== undefined) {
    children.push(element("EsigibilitaIVA", [context.esigibilita]));
  }
  const reference = group.reference;
  if (reference !== undefined) {
    const text = italian(reference);
    if (text.length <= RIFERIMENTO_MAX_LENGTH) {
      children.push(element("RiferimentoNormativo", [text]));
    }
  }
  return element("DatiRiepilogo", children);
}

/** One `Causale` per chunk of at most 200 characters, split at a word boundary when possible. */
function causaleChunks(text: string): string[] {
  if (text.length <= CAUSALE_MAX_LENGTH) return [text];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > CAUSALE_MAX_LENGTH) {
    const window = rest.slice(0, CAUSALE_MAX_LENGTH);
    const boundary = window.lastIndexOf(" ");
    const cut = boundary > 0 ? boundary : CAUSALE_MAX_LENGTH;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trimStart();
  }
  if (rest.length > 0) chunks.push(rest);
  return chunks;
}

function causaleLines(input: FatturaPaInput): string[] {
  const override = input.causale;
  const lines =
    override !== undefined
      ? override.flatMap(causaleChunks)
      : input.computation.legalNotes.flatMap((note) => causaleChunks(italian(note.message)));
  return lines.filter((text) => text.length > 0);
}

function anagraficaElement(party: FatturaPaParty): XmlElement {
  const children: XmlChild[] =
    party.surname === undefined
      ? [element("Denominazione", [party.name])]
      : [element("Nome", [party.name]), element("Cognome", [party.surname])];
  return element("Anagrafica", children);
}

function idFiscaleElement(party: FatturaPaParty): XmlElement | undefined {
  if (party.vatId === undefined) return undefined;
  return element("IdFiscaleIVA", [
    element("IdPaese", [party.vatCountry ?? party.address.country]),
    element("IdCodice", [party.vatId]),
  ]);
}

function sedeElement(address: FatturaPaAddress): XmlElement {
  const children: XmlChild[] = [
    element("Indirizzo", [address.street]),
    element("CAP", [address.postalCode]),
    element("Comune", [address.city]),
  ];
  if (address.province !== undefined) children.push(element("Provincia", [address.province]));
  children.push(element("Nazione", [address.country]));
  return element("Sede", children);
}

function cedenteElement(supplier: FatturaPaSupplier): XmlElement {
  const vat = idFiscaleElement(supplier);
  if (vat === undefined) {
    throw new FatturaPaError("invalid-party", "The supplier needs a VAT id");
  }
  const dati: XmlChild[] = [vat];
  if (supplier.taxCode !== undefined) dati.push(element("CodiceFiscale", [supplier.taxCode]));
  dati.push(anagraficaElement(supplier), element("RegimeFiscale", [supplier.regimeFiscale]));
  return element("CedentePrestatore", [
    element("DatiAnagrafici", dati),
    sedeElement(supplier.address),
  ]);
}

function cessionarioElement(customer: FatturaPaParty): XmlElement {
  const vat = idFiscaleElement(customer);
  if (vat === undefined && customer.taxCode === undefined) {
    throw new FatturaPaError("invalid-party", "The customer needs a VAT id or a tax code");
  }
  const dati: XmlChild[] = [];
  if (vat !== undefined) dati.push(vat);
  if (customer.taxCode !== undefined) {
    dati.push(element("CodiceFiscale", [customer.taxCode]));
  }
  dati.push(anagraficaElement(customer));
  return element("CessionarioCommittente", [
    element("DatiAnagrafici", dati),
    sedeElement(customer.address),
  ]);
}

function datiTrasmissioneElement(
  supplier: FatturaPaSupplier,
  transmission: FatturaPaTransmission,
): XmlElement {
  if (supplier.vatId === undefined) {
    throw new FatturaPaError("invalid-party", "The supplier needs a VAT id");
  }
  if (transmission.progressive.length === 0) {
    throw new FatturaPaError("invalid-transmission", "ProgressivoInvio is required");
  }
  const idCountry = transmission.idCountry ?? supplier.vatCountry ?? supplier.address.country;
  const idCode = transmission.idCode ?? supplier.vatId;
  const children: XmlChild[] = [
    element("IdTrasmittente", [element("IdPaese", [idCountry]), element("IdCodice", [idCode])]),
    element("ProgressivoInvio", [transmission.progressive]),
    element("FormatoTrasmissione", ["FPR12"]),
    element("CodiceDestinatario", [transmission.recipientCode ?? NO_RECIPIENT_CODE]),
  ];
  if (transmission.pec !== undefined) children.push(element("PECDestinatario", [transmission.pec]));
  return element("DatiTrasmissione", children);
}

function contextOf(computation: InvoiceComputation): DocumentContext {
  const groups = new Map<string, TaxSummaryEntry>();
  for (const group of computation.vatSummary) groups.set(group.groupId, group);
  const stampDuty = new Map<string, Money>();
  for (const component of computation.components) {
    if (component.kind !== "stamp-duty") continue;
    for (const allocation of component.allocations) {
      const known = stampDuty.get(allocation.groupId);
      stampDuty.set(
        allocation.groupId,
        known === undefined ? allocation.amount : add(known, allocation.amount),
      );
    }
  }
  const splitPayment = computation.components.find(
    (component) => component.exportCodes?.["fatturapa.EsigibilitaIVA"] !== undefined,
  );
  return {
    computation,
    groups,
    stampDuty,
    esigibilita: splitPayment?.exportCodes?.["fatturapa.EsigibilitaIVA"],
  };
}

/**
 * Maps the computation and the parties to FatturaPA 1.2.x FPR12 XML. Deterministic: the same
 * input produces byte-identical output.
 *
 * @throws FatturaPaError when the computation or the parties cannot be expressed (non-EUR
 *         currency, missing group/rate/export code, party without a tax identifier).
 */
export function generateFatturaPaXml(input: FatturaPaInput): string {
  const { computation: c } = input;
  if (c.currency !== "EUR") {
    throw new FatturaPaError(
      "unsupported-currency",
      `FatturaPA documents from the Italian pack are in EUR, not ${c.currency}`,
    );
  }
  const context = contextOf(c);
  const tipoDocumento = c.documentKind === "credit-note" ? "TD04" : "TD01";
  const document: XmlChild[] = [
    element("TipoDocumento", [tipoDocumento]),
    element("Divisa", [c.currency]),
    element("Data", [c.issueDate]),
    element("Numero", [input.number]),
    ...ritenutaElements(c.components),
    ...bolloElements(c.components),
    ...cassaElements(context, c.components),
    element("ImportoTotaleDocumento", [amountText(c.total)]),
    ...causaleLines(input).map((text) => element("Causale", [text])),
  ];
  const lines: XmlElement[] = c.lines.map((line, index) => lineElement(context, line, index + 1));
  lines.push(...surchargeLines(context, c.lines.length));

  const root = element(
    "p:FatturaElettronica",
    [
      element("FatturaElettronicaHeader", [
        datiTrasmissioneElement(input.supplier, input.transmission),
        cedenteElement(input.supplier),
        cessionarioElement(input.customer),
      ]),
      element("FatturaElettronicaBody", [
        element("DatiGenerali", [element("DatiGeneraliDocumento", document)]),
        element("DatiBeniServizi", [
          ...lines,
          ...c.vatSummary.map((group) => riepilogoElement(context, group)),
        ]),
      ]),
    ],
    { versione: "FPR12", "xmlns:p": FATTURAPA_NAMESPACE },
  );
  return serializeXml(root);
}
