/**
 * Helper that compiles the vendored FatturaPA XSD and validates XML documents against it. The
 * official schema imports the W3C XML Signature schema from an absolute URL; the loader resolves
 * that import to the vendored copy, so validation never touches the network. The schemas are
 * passed in by the caller because the pack itself stays free of I/O.
 */
import { XsdValidator } from "@zugferd/xsd-validator";

const SIGNATURE_SCHEMA_LOCATION =
  "http://www.w3.org/TR/2002/REC-xmldsig-core-20020212/xmldsig-core-schema.xsd";

export interface FatturaPaXsdValidator {
  /** True when the document is well-formed and valid against the FatturaPA FPR12 schema. */
  validate(xml: string): boolean;
  /** Like {@link validate}, but throws with the libxml2 diagnostics instead of returning false. */
  validateOrThrow(xml: string): boolean;
}

/** Compiles `rootSchema`; `signatureSchema` is the W3C XML Signature schema the XSD imports. */
export async function createFatturaPaValidator(
  rootSchema: string,
  signatureSchema: string,
): Promise<FatturaPaXsdValidator> {
  const validator = await XsdValidator.create(rootSchema, (location) => {
    if (location === SIGNATURE_SCHEMA_LOCATION) return signatureSchema;
    throw new Error(`Unexpected FatturaPA schema import: ${location}`);
  });
  return {
    validate: (xml) => validator.validate(xml),
    validateOrThrow: (xml) => validator.validateOrThrow(xml),
  };
}
