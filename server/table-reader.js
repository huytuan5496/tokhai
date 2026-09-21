import XLSX from "xlsx";
import { emptyItem } from "../shared/model.js";

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const norm = (v) => clean(v).toLowerCase().replace(/[^a-z0-9]/g, "");
const cells = (s) => Object.entries(s).filter(([a]) => !a.startsWith("!"));
export function tableMetadata(s) {
  const entries = cells(s);
  const title = entries.find(([, c]) => /^(commercial )?invoice$|^packing list$/i.test(clean(c.v)));
  if (!title) return null;
  const beside = (pattern) => {
    const hit = entries.find(([, c]) => pattern.test(clean(c.v)));
    if (!hit) return null;
    const p = XLSX.utils.decode_cell(hit[0]);
    for (let col = p.c + 1; col <= p.c + 4; col++) {
      const address = XLSX.utils.encode_cell({ r: p.r, c: col });
      if (s[address]?.v !== undefined && clean(s[address].v)) return { address, value: s[address].v };
    }
    return null;
  };
  const invoice = beside(/^invoice\s*(no\.?|number)\s*[:：]?$/i);
  const issued = beside(/^invoice date\.?\s*[:：]?$/i);
  const dt = typeof issued?.value === "number" ? XLSX.SSF.parse_date_code(issued.value) : null;
  return {
    kind: /packing/i.test(title[1].v) ? "packing" : "invoice",
    invoice: clean(invoice?.value), invoiceCell: invoice?.address,
    date: dt ? `${dt.y}-${String(dt.m).padStart(2, "0")}-${String(dt.d).padStart(2, "0")}` : "",
    dateCell: issued?.address,
  };
}

export function readMaterialTable(s, meta, src, d, set) {
  const entries = cells(s);
  const anchor = entries.find(([, c]) => /grwmaterialno/.test(norm(c.v)));
  if (!anchor) return false;
  const row = XLSX.utils.decode_cell(anchor[0]).r;
  const headers = entries.filter(([a]) => XLSX.utils.decode_cell(a).r === row);
  const col = (pattern) => {
    const hit = headers.find(([, c]) => pattern.test(norm(c.v)));
    return hit ? XLSX.utils.decode_cell(hit[0]).c : null;
  };
  const columns = { code: col(/grwmaterialno/), quantity: col(/^quantity$/), unit: col(/^unit$/), unitPrice: col(/^unitpriceusd$/), amount: col(/^amountusd$/), description: col(/english|description|goodsname|productname/), origin: col(/country.*origin|origin/) };
  if (Object.values(columns).some((v) => v === null)) return false;
  const at = (r, key) => XLSX.utils.encode_cell({ r, c: columns[key] });
  const num = (value) => clean(value) !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
  const items = [];
  for (let r = row + 1; r <= Math.min(XLSX.utils.decode_range(s["!ref"]).e.r, 10000); r++) {
    const code = clean(s[at(r, "code")]?.v);
    if (!code) continue;
    const item = { ...emptyItem(), source: src(at(r, "code")) };
    for (const key of Object.keys(columns)) item[key] = ["quantity", "unitPrice", "amount"].includes(key) ? num(s[at(r, key)]?.v) : clean(s[at(r, key)]?.v);
    if (item.quantity === null || item.unitPrice === null || item.amount === null) continue;
    item.unit = item.unit === "PCS" ? "PCE" : item.unit;
    item.origin = /^made in china$/i.test(item.origin) ? "CN" : "";
    items.push(item);
  }
  if (!items.length) return false;
  d.items.push(...items);
  set("invoiceNo", meta.invoice, src(meta.invoiceCell));
  set("invoiceDate", meta.date, src(meta.dateCell));
  set("exporterName", clean(s.A2?.v), src("A2"));
  set("exporterAddress", clean(s.A3?.v), src("A3"));
  const consignee = entries.find(([, c]) => /ship to\s*[:：]/i.test(String(c.v)) && /company/i.test(String(c.v)));
  if (consignee) {
    const lines = String(consignee[1].v).split(/\r?\n/).map(clean).filter(Boolean);
    const start = lines.findIndex((l) => /company/i.test(l));
    set("importerName", lines[start]?.replace(/^ship to\s*[:：]/i, "").trim(), src(consignee[0]));
    set("importerAddress", lines.slice(start + 1).filter((l) => !/tel|contact|email|tax id|@/i.test(l)).join(" ").replace(/^address:/i, ""), src(consignee[0]));
  }
  for (const [a, c] of entries) {
    if (/incoterm\s*:/i.test(clean(c.v))) set("incoterm", clean(c.v).match(/incoterm\s*:\s*([A-Z]{3})/i)?.[1]?.toUpperCase(), src(a));
    if (/^total\s*:?$/i.test(clean(c.v))) {
      const r = XLSX.utils.decode_cell(a).r;
      const total = num(s[at(r, "amount")]?.v);
      set("invoiceTotal", total === null ? null : Number(total.toFixed(2)), src(at(r, "amount")));
    }
  }
  set("currency", "USD", src(XLSX.utils.encode_cell({ r: row, c: columns.amount })));
  d.warnings.push("Bảng vật tư được đọc theo tiêu đề cột; mã HS và mã nghiệp vụ cần xác nhận.");
  return true;
}
