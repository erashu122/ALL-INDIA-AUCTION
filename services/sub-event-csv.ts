import { AuctionDraftError } from "./auction-drafts.ts";

const columns = {
  lot_number: "lotNumber", name: "name", quantity: "quantity", unit: "unit", starting_price: "startingPrice",
  bid_step: "bidStepAmount", gst_rate: "gstRate", description: "description",
} as const;
const required = ["lot_number", "name", "quantity", "unit"] as const;

export const subEventCsvTemplate = "lot_number,name,quantity,unit,starting_price,bid_step,gst_rate,description\r\n01,Sample material,10,kg,1000,50,18,Optional description\r\n";

export function parseSubEventCsv(csv: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let quoteClosed = false;
  const source = csv.replace(/^\uFEFF/, "");

  function addField() {
    row.push(field.trim());
    field = "";
    quoteClosed = false;
  }
  function addRow() {
    addField();
    if (row.some(Boolean)) rows.push(row);
    row = [];
    if (rows.length > 1001) throw new AuctionDraftError("Upload up to 1,000 lots in a single CSV.");
  }
  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') { field += '"'; index++; }
      else if (character === '"') { quoted = false; quoteClosed = true; }
      else field += character;
    } else if (character === ",") {
      addField();
    } else if (character === "\r" || character === "\n") {
      addRow();
      if (character === "\r" && source[index + 1] === "\n") index++;
    } else if (character === '"' && !field && !quoteClosed) {
      quoted = true;
    } else if (character === '"' || quoteClosed) {
      throw new AuctionDraftError(`Invalid quotes on CSV row ${rows.length + 1}.`);
    } else field += character;
  }
  if (quoted) throw new AuctionDraftError("A quoted CSV field is missing its closing quote.");
  addRow();
  const [header, ...values] = rows;
  if (!header || !values.length) throw new AuctionDraftError("Add at least one data row beneath the CSV header.");
  const keys = header.map((column) => column.toLowerCase());
  if (new Set(keys).size !== keys.length || required.some((column) => !keys.includes(column)) || keys.some((column) => !Object.hasOwn(columns, column))) {
    throw new AuctionDraftError("Use the template headers. Lot number, name, quantity and unit are required.");
  }
  return values.map((valuesRow, index) => {
    if (valuesRow.length !== keys.length) throw new AuctionDraftError(`CSV row ${index + 2} has the wrong number of columns.`);
    const item: Partial<Record<(typeof columns)[keyof typeof columns], string>> = Object.fromEntries(
      keys.map((key, column) => [columns[key as keyof typeof columns], valuesRow[column]]),
    );
    return { ...item, gstApplicable: Number(item.gstRate) > 0 };
  });
}
