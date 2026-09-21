import { labels, totals } from "../shared/model.js";
export function compare(d, reference) {
  if (!reference) return [];
  const rows = [];
  const norm = (x) =>
    String(x ?? "")
      .normalize("NFC")
      .trim()
      .replace(/\s+/g, " ")
      .toUpperCase();
  function row(key, label, actual, expected, tolerance = 0.01) {
    if (expected === null || expected === undefined || expected === "") return;
    const missing = actual === null || actual === undefined || actual === "";
    const match =
      !missing &&
      (typeof expected === "number"
        ? Math.abs(Number(actual) - expected) <= tolerance
        : norm(actual) === norm(expected));
    rows.push({
      key,
      label,
      actual: actual ?? "",
      expected,
      status: missing ? "missing" : match ? "match" : "different",
    });
  }
  for (const [key, expected] of Object.entries(reference.header))
    row(
      key,
      labels[key] || key,
      d.header[key],
      expected,
      ["packages", "grossWeight"].includes(key) ? 0 : 0.01,
    );
  const t = totals(d);
  row(
    "customs",
    "Trị giá tham khảo sau điều chỉnh",
    t.customs,
    reference.customs,
  );
  row("customsVnd", "Trị giá quy đổi VND", t.customsVnd, reference.customsVnd);
  row(
    "container",
    "Số container",
    d.containers[0]?.number,
    reference.container,
  );
  const item = d.items.find(
    (i) => norm(i.model) === norm(reference.item.model),
  );
  for (const [k, label] of [
    ["model", "Model"],
    ["hsCode", "Mã HS"],
    ["quantity", "Số lượng"],
    ["unit", "Đơn vị"],
    ["unitPrice", "Đơn giá"],
    ["amount", "Trị giá dòng hàng"],
  ])
    row(
      `item.${k}`,
      `Dòng hàng: ${label}`,
      item?.[k],
      reference.item[k],
      k === "unitPrice" ? 0.00001 : k === "quantity" ? 0 : 0.01,
    );
  row("itemCount", "Số dòng hàng", d.items.length, 1, 0);
  return rows;
}
