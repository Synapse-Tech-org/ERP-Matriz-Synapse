import { describe, expect, it } from "vitest";

import { linkDoGoogleSheetsValido } from "./google-sheets";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";

describe("linkDoGoogleSheetsValido", () => {
  it("aceita o link de compartilhamento", () => {
    expect(linkDoGoogleSheetsValido(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`)).toBe(true);
    expect(linkDoGoogleSheetsValido(`  https://docs.google.com/spreadsheets/d/${ID}  `)).toBe(true);
  });

  it.each([
    `http://docs.google.com/spreadsheets/d/${ID}`,
    `https://docs.google.com.evil.com/spreadsheets/d/${ID}`,
    `https://user@docs.google.com/spreadsheets/d/${ID}`,
    `https://docs.google.com:8443/spreadsheets/d/${ID}`,
    "https://docs.google.com/spreadsheets/d/curto",
    `https://docs.google.com/document/d/${ID}`,
    "não é link",
  ])("recusa %s", (link) => {
    expect(linkDoGoogleSheetsValido(link)).toBe(false);
  });
});
